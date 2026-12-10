/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Soup from "gi://Soup?version=3.0";
import {parseEndpoint} from "./client-endpoints.js";
import {
  chatBody, decode, IntelligenceError, invalid, maxFrameBytes, maxReplyChars, maxSessionBytes,
  maxStreamBytes, parseFrame, parseSession, testPath,
} from "./intelligence-protocol.js";
import type {ServiceInfo, Turn} from "./intelligence-protocol.js";

type State =
  | {kind: "Offline" | "Connecting"}
  | {kind: "Connected"; service: ServiceInfo; writing: boolean}
  | {kind: "Error"; message: string};
type Operation = {cancel: any; timedOut: boolean};
type Connection = {session: any; base: string; token: string; info: ServiceInfo};
type SendResult = "complete" | "stopped" | "failed";

function testEndpoint(value: string): string {
  const url = parseEndpoint(value);
  if (!url) throw new IntelligenceError("Enter a test service endpoint.");
  const uri = GLib.Uri.parse(url, GLib.UriFlags.ENCODED);
  const address = Gio.InetAddress.new_from_string(uri.get_host());
  if (!address?.get_is_loopback() || ![testPath, testPath + "/"].includes(uri.get_path())) {
    throw new IntelligenceError("Use a loopback IP and the documented test service path. Production sign-in is unavailable.");
  }
  // Rebuild from the parsed IP so the transport receives a literal loopback address.
  const ip = address.to_string();
  const host = ip.includes(":") ? "[" + ip + "]" : ip;
  const port = uri.get_port();
  return uri.get_scheme() + "://" + host + (port < 0 ? "" : ":" + port) + testPath;
}

function sendHeaders(session: any, message: any, cancel: any): Promise<any> {
  return new Promise((resolve, reject) => {
    session.send_async(message, GLib.PRIORITY_DEFAULT, cancel, (_session: unknown, result: unknown) => {
      try {
        resolve(session.send_finish(result));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function readChunk(stream: any, operation: Operation): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    stream.read_bytes_async(4096, GLib.PRIORITY_DEFAULT, operation.cancel, (_stream: unknown, result: unknown) => {
      try {
        resolve(stream.read_bytes_finish(result).get_data() ?? new Uint8Array());
      } catch (error) {
        reject(error);
      }
    });
  });
}

async function request<T>(
  session: any, url: string, token: string, body: string | null, operation: Operation,
  deadlineMs: number, media: string, limit: number, readBody: (stream: any) => Promise<T>,
): Promise<T> {
  const message = Soup.Message.new(body === null ? "GET" : "POST", url);
  message.add_flags(Soup.MessageFlags.NO_REDIRECT | Soup.MessageFlags.DO_NOT_USE_AUTH_CACHE);
  const headers = message.get_request_headers();
  headers.replace("Authorization", "Bearer " + token);
  headers.replace("Accept", media);
  if (body !== null) message.set_request_body_from_bytes("application/json", new GLib.Bytes(new TextEncoder().encode(body)));
  let timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, deadlineMs, () => {
    timer = 0;
    operation.timedOut = true;
    operation.cancel.cancel();
    return GLib.SOURCE_REMOVE;
  });
  let stream;
  try {
    stream = await sendHeaders(session, message, operation.cancel);
    const status = message.get_status();
    if (status >= 300 && status < 400) throw new IntelligenceError("The service tried to redirect the request.");
    if (status === 401 || status === 403) throw new IntelligenceError("The test service rejected authorization.");
    if (status !== 200) throw new IntelligenceError("The test service could not complete the request.");
    const response = message.get_response_headers();
    if (response.get_one("Content-Type")?.split(";")[0].trim().toLowerCase() !== media) throw invalid();
    if (response.get_content_length() > limit) throw new IntelligenceError("The response exceeded the size limit.");
    return await readBody(stream);
  } finally {
    if (timer) GLib.source_remove(timer);
    if (stream) {
      stream.close_async(GLib.PRIORITY_DEFAULT, null, (_stream: unknown, result: unknown) => {
        try {
          stream.close_finish(result);
        } catch {
          // The stream may already be closed or cancelled.
        }
      });
    }
  }
}

async function readSession(stream: any, operation: Operation) {
  const bytes = new Uint8Array(maxSessionBytes);
  let length = 0;
  for (;;) {
    const chunk = await readChunk(stream, operation);
    if (!chunk.length) return parseSession(decode(bytes.subarray(0, length)));
    if (length + chunk.length > maxSessionBytes) throw new IntelligenceError("The response exceeded the size limit.");
    bytes.set(chunk, length);
    length += chunk.length;
  }
}

async function readChat(stream: any, operation: Operation, onDelta: (text: string) => void) {
  const line = new Uint8Array(maxFrameBytes);
  let length = 0;
  let total = 0;
  let replyLength = 0;
  let done = false;
  for (;;) {
    const chunk = await readChunk(stream, operation);
    if (!chunk.length) {
      if (!done || length !== 0) throw invalid();
      return;
    }
    total += chunk.length;
    if (total > maxStreamBytes) throw new IntelligenceError("The response exceeded the size limit.");
    for (const byte of chunk) {
      if (operation.cancel.is_cancelled()) return;
      if (done) throw invalid();
      if (byte !== 10) {
        if (length === line.length) throw invalid();
        line[length++] = byte;
        continue;
      }
      const frame = parseFrame(line.subarray(0, length));
      length = 0;
      if (frame.type === "done") {
        done = true;
      } else {
        replyLength += frame.text.length;
        if (replyLength > maxReplyChars) throw new IntelligenceError("The reply exceeded the size limit.");
        onDelta(frame.text);
      }
    }
  }
}

export class IntelligenceClient {
  private state: State = {kind: "Offline"};
  private connection: Connection | null = null;
  private operation: Operation | null = null;
  private changed: (state: State) => void;
  private connectDeadline: number;
  private chatDeadline: number;

  constructor(changed: (state: State) => void, connectDeadline = 15000, chatDeadline = 60000) {
    this.changed = changed;
    this.connectDeadline = connectDeadline;
    this.chatDeadline = chatDeadline;
  }

  private publish(state: State) {
    this.state = state;
    this.changed(state);
  }

  private fail(error: unknown, operation?: Operation) {
    const message = operation?.timedOut ? "The request timed out." :
      error instanceof IntelligenceError ? error.message : "The service connection failed.";
    this.disconnect(false);
    this.publish({kind: "Error", message});
  }

  disconnect(notify = true) {
    if (this.operation) this.operation.cancel.cancel();
    this.operation = null;
    this.connection?.session.abort();
    this.connection = null;
    if (notify) this.publish({kind: "Offline"});
  }

  async connect(endpoint: string, token: string) {
    this.disconnect(false);
    let base: string;
    try {
      base = testEndpoint(endpoint);
      if (!/^[A-Za-z0-9._~-]{1,256}$/.test(token)) throw new IntelligenceError("Enter a valid test access token.");
    } catch (error) {
      this.fail(error);
      return;
    }
    const session = new Soup.Session({timeout: 10, idle_timeout: 10});
    session.set_proxy_resolver(null);
    const operation = {cancel: new Gio.Cancellable(), timedOut: false};
    this.operation = operation;
    this.publish({kind: "Connecting"});
    try {
      const info = await request(session, base + "/session", token, null, operation, this.connectDeadline,
        "application/json", maxSessionBytes, stream => readSession(stream, operation));
      if (this.operation !== operation) return;
      if (operation.cancel.is_cancelled()) throw new Error("Cancelled");
      this.operation = null;
      this.connection = {session, base, token, info};
      this.publish({kind: "Connected", service: info, writing: false});
    } catch (error) {
      if (this.operation === operation) this.fail(error, operation);
    } finally {
      if (this.connection?.session !== session) session.abort();
    }
  }

  stop() {
    if (this.state.kind === "Connected" && this.state.writing) this.operation?.cancel.cancel();
  }

  async send(messages: Turn[], onDelta: (text: string) => void): Promise<SendResult> {
    const connection = this.connection;
    if (!connection || this.operation || !connection.info.chat) return "failed";
    const operation = {cancel: new Gio.Cancellable(), timedOut: false};
    this.operation = operation;
    this.publish({kind: "Connected", service: connection.info, writing: true});
    try {
      await request(connection.session, connection.base + "/chat", connection.token, chatBody(messages),
        operation, this.chatDeadline, "application/x-ndjson", maxStreamBytes,
        stream => readChat(stream, operation, onDelta));
    } catch (error) {
      if (this.operation !== operation) return "stopped";
      if (!operation.cancel.is_cancelled() || operation.timedOut) {
        this.fail(error, operation);
        return "failed";
      }
    }
    if (this.operation !== operation) return "stopped";
    if (operation.timedOut) {
      this.fail(null, operation);
      return "failed";
    }
    this.operation = null;
    this.publish({kind: "Connected", service: connection.info, writing: false});
    return operation.cancel.is_cancelled() ? "stopped" : "complete";
  }
}
