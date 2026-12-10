/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Soup from "gi://Soup?version=3.0";
import {parseEndpoint} from "./client-endpoints.js";
import type {IntelligenceProvider} from "./client-endpoints.js";
import {
  chatBody, decode, IntelligenceError, invalid, maxFrameBytes, maxReplyChars, maxSessionBytes,
  maxStreamBytes, parseFrame, parseSession, testPath,
} from "./intelligence-protocol.js";
import type {Frame, ServiceInfo, Turn} from "./intelligence-protocol.js";
import {
  maxModelListBytes, ollamaChatBody, ollamaChatPath, ollamaModelsPath, parseOllamaFrame, parseOllamaModels,
} from "./ollama-protocol.js";

type SessionInfo = ({provider: "test"} & ServiceInfo) |
  {provider: "ollama"; models: ReturnType<typeof parseOllamaModels>};

type State =
  | {kind: "Offline" | "Connecting"}
  | {kind: "Connected"; service: SessionInfo; writing: boolean}
  | {kind: "Error"; message: string};
type Operation = {cancel: any; timedOut: boolean};
type Connection = {session: any; base: string; token: string | null; info: SessionInfo};
type SendResult = "complete" | "stopped" | "failed";

function loopbackEndpoint(value: string, provider: IntelligenceProvider): string {
  let url: string;
  try {
    url = parseEndpoint(value);
  } catch {
    throw new IntelligenceError("Enter a valid service URL without credentials, a query, or a fragment.");
  }
  if (!url) throw new IntelligenceError("Enter a service endpoint.");
  const uri = GLib.Uri.parse(url, GLib.UriFlags.ENCODED);
  const address = Gio.InetAddress.new_from_string(uri.get_host());
  const path = uri.get_path();
  if (provider === "ollama" && (!address?.get_is_loopback() || (path !== "" && path !== "/"))) {
    throw new IntelligenceError("Use an Ollama URL with a loopback IP and no path.");
  }
  if (provider === "test" && (!address?.get_is_loopback() || ![testPath, testPath + "/"].includes(path))) {
    throw new IntelligenceError("Use a loopback IP and the documented test service path. Production sign-in is unavailable.");
  }
  // Rebuild from the parsed IP so the transport receives a literal loopback address.
  const ip = address.to_string();
  const host = ip.includes(":") ? "[" + ip + "]" : ip;
  const port = uri.get_port();
  return uri.get_scheme() + "://" + host + (port < 0 ? "" : ":" + port) + (provider === "test" ? testPath : "");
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
  session: any, url: string, token: string | null, body: string | null, operation: Operation,
  deadlineMs: number, media: string, limit: number, readBody: (stream: any) => Promise<T>,
): Promise<T> {
  const message = Soup.Message.new(body === null ? "GET" : "POST", url);
  message.add_flags(Soup.MessageFlags.NO_REDIRECT | Soup.MessageFlags.DO_NOT_USE_AUTH_CACHE);
  const headers = message.get_request_headers();
  if (token !== null) headers.replace("Authorization", "Bearer " + token);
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
    if (status === 401 || status === 403) throw new IntelligenceError("The service rejected authorization.");
    if (token === null && status === 404) throw new IntelligenceError("Ollama could not find the API route or selected model.");
    if (token === null && status === 429) throw new IntelligenceError("Ollama is busy. Try again when it is available.");
    if (token === null && status === 400) throw new IntelligenceError("Ollama rejected the request or the selected model does not support chat.");
    if (status !== 200) throw new IntelligenceError("The service could not complete the request (HTTP " + status + ").");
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

async function readJson(stream: any, operation: Operation, limit: number) {
  const bytes = new Uint8Array(limit);
  let length = 0;
  for (;;) {
    const chunk = await readChunk(stream, operation);
    if (!chunk.length) return decode(bytes.subarray(0, length));
    if (length + chunk.length > limit) throw new IntelligenceError("The response exceeded the size limit.");
    bytes.set(chunk, length);
    length += chunk.length;
  }
}

async function listModels(session: any, base: string, operation: Operation, deadline: number) {
  const text = await request(session, base + ollamaModelsPath, null, null, operation, deadline,
    "application/json", maxModelListBytes, stream => readJson(stream, operation, maxModelListBytes));
  return parseOllamaModels(text);
}

async function readChat(
  stream: any, operation: Operation, onDelta: (text: string) => void, parse: (bytes: Uint8Array) => Frame,
) {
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
      const frame = parse(line.subarray(0, length));
      length = 0;
      if (frame.text) {
        replyLength += frame.text.length;
        if (replyLength > maxReplyChars) throw new IntelligenceError("The reply exceeded the size limit.");
        onDelta(frame.text);
      }
      done = frame.type === "done";
    }
  }
}

export class IntelligenceClient {
  private state: State = {kind: "Offline"};
  private connection: Connection | null = null;
  private operation: Operation | null = null;
  private changed: (state: State) => void;
  private connectDeadline: number;
  private chatDeadline?: number;

  constructor(changed: (state: State) => void, connectDeadline = 15000, chatDeadline?: number) {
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

  async connect(endpoint: string, token: string, provider: IntelligenceProvider = "test") {
    this.disconnect(false);
    let base: string;
    try {
      base = loopbackEndpoint(endpoint, provider);
      if (provider === "test" && !/^[A-Za-z0-9._~-]{1,256}$/.test(token)) {
        throw new IntelligenceError("Enter a valid test access token.");
      }
    } catch (error) {
      this.fail(error);
      return;
    }
    const credential = provider === "test" ? token : null;
    const session = new Soup.Session({timeout: provider === "ollama" ? 60 : 10, idle_timeout: 10});
    session.set_proxy_resolver(null);
    const operation = {cancel: new Gio.Cancellable(), timedOut: false};
    this.operation = operation;
    this.publish({kind: "Connecting"});
    try {
      let info: SessionInfo;
      if (provider === "ollama") {
        info = {provider, models: await listModels(session, base, operation, this.connectDeadline)};
      } else {
        const text = await request(session, base + "/session", credential, null, operation, this.connectDeadline,
          "application/json", maxSessionBytes, stream => readJson(stream, operation, maxSessionBytes));
        info = {provider, ...parseSession(text)};
      }
      if (this.operation !== operation) return;
      if (operation.cancel.is_cancelled()) throw new Error("Cancelled");
      this.operation = null;
      this.connection = {session, base, token: credential, info};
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

  async send(messages: Turn[], onDelta: (text: string) => void, modelId?: string): Promise<SendResult> {
    const connection = this.connection;
    if (!connection || this.operation) return "failed";
    const models = connection.info.provider === "ollama" ? connection.info.models : null;
    const selected = models?.find(model => model.id === modelId);
    if (connection.info.provider === "test" ? !connection.info.chat : !selected) return "failed";
    const operation = {cancel: new Gio.Cancellable(), timedOut: false};
    this.operation = operation;
    this.publish({kind: "Connected", service: connection.info, writing: true});
    try {
      let body: string;
      let path = "/chat";
      let parse = parseFrame;
      if (selected) {
        const live = await listModels(connection.session, connection.base, operation, this.connectDeadline);
        if (this.operation !== operation || operation.cancel.is_cancelled()) throw new Error("Cancelled");
        if (!live.some(model => model.id === selected.id && model.digest === selected.digest)) {
          throw new IntelligenceError("The selected model changed or is no longer installed. Reconnect and select a model.");
        }
        body = ollamaChatBody(selected, messages);
        path = ollamaChatPath;
        parse = bytes => parseOllamaFrame(bytes, selected);
      } else {
        body = chatBody(messages);
      }
      await request(connection.session, connection.base + path, connection.token, body,
        operation, this.chatDeadline ?? (selected ? 180000 : 60000), "application/x-ndjson", maxStreamBytes,
        stream => readChat(stream, operation, onDelta, parse));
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
