/* SPDX-License-Identifier: Apache-2.0 */
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {listenLoopback, replyJson} from "../scripts/mock-intelligence.mjs";

const modelA = {
  name: "fixture-a:latest", model: "fixture-a:latest", size: 1234567890, digest: "a".repeat(64),
  details: {format: "gguf", family: "llama", parameter_size: "1B", quantization_level: "Q4_K_M"},
};
const modelB = {name: "fixture-b:latest", model: "fixture-b:latest"};
const catalog = [
  modelA, modelB,
  {name: "fixture-hidden:latest", remote_host: "https://example.invalid", remote_model: "upstream"},
  {name: "fixture:cloud"},
  {name: "fixture-cloud:latest"},
  {name: "fixture:8b-cloud"},
  {name: "fixture-ambiguous:latest"},
  {name: "fixture-ambiguous:latest", remote_model: "upstream"},
];

export async function setupOllamaFixtures({servers, map}) {
  const calls = {};
  let stopped = false;
  async function fixture(name, handler) {
    calls[name] = [];
    const server = createServer((request, response) => {
      const {method, url, headers} = request;
      calls[name].push([method, url, "authorization" in headers, "cookie" in headers]);
      if (headers.authorization || headers.cookie) {
        replyJson(response, 403, {error: "The fixture only supports the local API"});
        return;
      }
      void handler(request, response).catch(() => {
        if (!response.headersSent && !response.destroyed) replyJson(response, 400, {error: "Invalid request"});
      });
    });
    const port = await listenLoopback(server);
    servers.push(server);
    map[name] = {endpoint: "http://127.0.0.1:" + port};
  }

  await fixture("ollama", async (request, response) => {
    if (request.method === "GET" && request.url === "/api/tags") {
      replyJson(response, 200, {models: catalog});
      return;
    }
    if (request.method !== "POST" || request.url !== "/api/chat") {
      replyJson(response, 404, {error: "Unexpected endpoint"});
      return;
    }
    const chunks = [];
    for await (const bytes of request) chunks.push(bytes);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    assert.deepEqual(Object.keys(body).sort(), ["messages", "model", "stream"]);
    assert.equal(body.stream, true);
    assert.equal(body.messages.at(-1).role, "user");
    const prompt = body.messages.at(-1).content;
    assert.equal(body.model, prompt === "Stop local reply" ? modelB.model : modelA.model);
    assert.equal(body.messages.length, prompt === "Local follow-up" ? 3 : 1);
    if (prompt === "Local follow-up") {
      assert.deepEqual(body.messages.slice(0, 2), [
        {role: "user", content: "Local keyboard send"},
        {role: "assistant", content: "Local fixture ✓ Local keyboard send"},
      ]);
    }
    const frame = (content, done, thinking) => JSON.stringify({
      model: body.model, message: {role: "assistant", content, thinking}, done,
    }) + "\n";
    response.writeHead(200, {"Content-Type": "application/x-ndjson"});
    if (prompt === "Stop local reply") {
      response.write(frame("Partial local reply", false));
      response.once("close", () => { stopped = !response.writableEnded; });
      return;
    }
    if (prompt === "Stream error") {
      response.write(frame("Partial error reply", false));
      response.end(JSON.stringify({error: "private fixture error string"}) + "\n");
      return;
    }
    response.write(frame("", false, "hidden thinking from fixture"));
    const first = Buffer.from(frame("Local fixture ✓ ", false));
    const split = first.indexOf(Buffer.from("✓")) + 1;
    response.write(first.subarray(0, split));
    const timer = setTimeout(() => {
      response.write(first.subarray(split));
      response.end(frame(prompt, true));
    }, 25);
    response.once("close", () => clearTimeout(timer));
  });

  await fixture("ollamaEngine", async (_request, response) => {
    replyJson(response, 200, {models: calls.ollamaEngine.length === 1 ? catalog : []});
  });
  await fixture("ollamaEmpty", async (_request, response) => replyJson(response, 200, {models: null}));
  await fixture("ollamaBad", async (_request, response) => replyJson(response, 200, {models: [{name: "a model\n"}]}));
  await fixture("ollamaStale", async (_request, response) => {
    replyJson(response, 200, {models: [calls.ollamaStale.length === 1 ? modelA : {...modelA, digest: "b".repeat(64)}]});
  });
  await fixture("ollamaSlow", async () => {});
  await fixture("ollamaLarge", async (_request, response) => {
    response.writeHead(200, {"Content-Type": "application/json"});
    response.write(" ".repeat(300000));
    response.end(" ".repeat(300000));
  });
  await fixture("ollamaRedirect", async (_request, response) => {
    response.writeHead(307, {Location: map.ollamaEngine.endpoint + "/api/tags"});
    response.end();
  });

  return async () => {
    const tags = ["GET", "/api/tags", false, false];
    const chat = ["POST", "/api/chat", false, false];
    assert.deepEqual(calls.ollama, [
      tags, tags, chat, tags, chat,
      tags, tags, chat, tags, chat, tags, chat,
    ]);
    assert.deepEqual(calls.ollamaEngine, [tags, tags]);
    assert.deepEqual(calls.ollamaStale, [tags, tags]);
    for (const name of ["ollamaEmpty", "ollamaBad", "ollamaSlow", "ollamaLarge", "ollamaRedirect"]) {
      assert.deepEqual(calls[name], [tags]);
    }
    // Allow the peer's close event to be delivered after GJS ends its request.
    for (let i = 0; i < 20 && !stopped; i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(stopped, true, "Stop must close the unfinished response");
    console.log("Mock Ollama request accounting passed: only tags and authorized chat, no credentials, no offline traffic, no stale or cloud sends");
  };
}
