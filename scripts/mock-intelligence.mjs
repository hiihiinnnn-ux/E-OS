/* SPDX-License-Identifier: Apache-2.0 */
import {randomBytes} from "node:crypto";
import {chmod, mkdir, writeFile} from "node:fs/promises";
import {createServer} from "node:http";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {chatBody, testPath} from "../desktop/src/intelligence-protocol.ts";

export async function listenLoopback(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server.address().port;
}

export function replyJson(response, status, value) {
  response.writeHead(status, {"Content-Type": "application/json", "Cache-Control": "no-store"});
  response.end(JSON.stringify(value));
}

export async function createMock({
  token = randomBytes(24).toString("base64url"), subject = "fixture-user", chat = true,
  onRequest = () => {}, intercept = () => false,
} = {}) {
  const server = createServer((request, response) => {
    const authorized = request.headers.authorization === "Bearer " + token;
    onRequest(request.method, request.url, authorized);
    if (!authorized) {
      replyJson(response, 401, {error: "Authentication required"});
      return;
    }
    if (intercept(request, response)) return;
    if (request.method === "GET" && request.url === testPath + "/session") {
      replyJson(response, 200, {version: 1, subject, service: "EL-OS Test Fixture", chat});
      return;
    }
    if (!chat || request.method !== "POST" || request.url !== testPath + "/chat" ||
        request.headers["content-type"] !== "application/json") {
      replyJson(response, 404, {error: "Unknown request"});
      return;
    }
    void chatResponse(request, response).catch(() => {
      if (!response.headersSent && !response.destroyed) replyJson(response, 400, {error: "Invalid request"});
    });
  });
  server.requestTimeout = 10000;
  const port = await listenLoopback(server);
  return {server, endpoint: "http://127.0.0.1:" + port + testPath, token};
}

async function chatResponse(request, response) {
  const chunks = [];
  let size = 0;
  for await (const bytes of request) {
    size += bytes.length;
    if (size > 256 * 1024) throw new Error("Body too large");
    chunks.push(bytes);
  }
  const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (value.version !== 1) throw new Error("Unsupported protocol");
  chatBody(value.messages);
  const text = value.messages.at(-1).content;
  const line = Buffer.from(JSON.stringify({type: "delta", text: "Fixture response ✓ "}) + "\n");
  // Split the UTF-8 check mark across two writes, then emit another frame.
  const split = line.indexOf(Buffer.from("✓")) + 1;
  response.writeHead(200, {"Content-Type": "application/x-ndjson", "Cache-Control": "no-store"});
  response.write(line.subarray(0, split));
  const timer = setTimeout(() => {
    response.write(line.subarray(split));
    response.write(JSON.stringify({type: "delta", text}) + "\n");
    response.end('{"type":"done"}\n');
  }, 30);
  response.once("close", () => clearTimeout(timer));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) throw new Error("Usage: node scripts/mock-intelligence.mjs NEW_PRIVATE_DIRECTORY");
  const directory = resolve(process.argv[2]);
  await mkdir(directory, {mode: 0o700});
  await chmod(directory, 0o700);
  const mock = await createMock();
  try {
    await writeFile(join(directory, "access-token"), mock.token + "\n", {flag: "wx", mode: 0o600});
    console.log("Local test endpoint " + mock.endpoint);
  } catch (error) {
    mock.server.close();
    throw error;
  }
}
