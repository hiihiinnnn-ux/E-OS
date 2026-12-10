/* SPDX-License-Identifier: Apache-2.0 */
import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import {once} from "node:events";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {createServer} from "node:https";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createMock, listenLoopback, replyJson} from "../scripts/mock-intelligence.mjs";
import {testPath} from "../desktop/src/intelligence-protocol.ts";
import {setupOllamaFixtures} from "./ollama-fixture.mjs";

const dir = await mkdtemp(join(tmpdir(), "el-intelligence-"));
const servers = [];
const map = {};
const requests = {};
async function fixture(id, options = {}) {
  requests[id] = [];
  const mock = await createMock({
    ...options,
    onRequest: (method, path, authorized) => requests[id].push([method, path, authorized]),
  });
  servers.push(mock.server);
  map[id] = {endpoint: mock.endpoint, token: mock.token};
}

try {
  await fixture("primary");
  await fixture("secondary", {subject: "engine-fixture", chat: false});
  await fixture("badSession", {
    intercept(_request, response) {
      replyJson(response, 200, {version: 1, chat: "yes"});
      return true;
    },
  });
  await fixture("slow", {intercept: () => true});
  await fixture("redirect", {
    intercept(_request, response) {
      response.writeHead(307, {Location: map.secondary.endpoint + "/session"});
      response.end();
      return true;
    },
  });
  await fixture("large", {
    intercept(_request, response) {
      // Chunked content exercises the cumulative limit without Content-Length.
      response.writeHead(200, {"Content-Type": "application/json"});
      response.write(" ".repeat(3000));
      response.end(" ".repeat(3000));
      return true;
    },
  });
  await fixture("partial", {
    intercept(request, response) {
      if (request.url !== testPath + "/chat") return false;
      response.writeHead(200, {"Content-Type": "application/x-ndjson"});
      response.end('{"type":"delta","text":"Partial"}\n');
      return true;
    },
  });
  await fixture("stop", {
    intercept(request, response) {
      if (request.url !== testPath + "/chat") return false;
      response.writeHead(200, {"Content-Type": "application/x-ndjson"});
      response.write('{"type":"delta","text":"First fragment"}\n');
      return true;
    },
  });
  // A valid IP SAN with an untrusted certificate must fail before any HTTP request.
  const key = join(dir, "tls-key.pem");
  const cert = join(dir, "tls-cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", key, "-out", cert], {stdio: "ignore"});
  let tlsRequests = 0;
  const tls = createServer({key: await readFile(key), cert: await readFile(cert)}, (_request, response) => {
    tlsRequests++;
    response.end();
  });
  servers.push(tls);
  const port = await listenLoopback(tls);
  map.untrusted = {endpoint: "https://127.0.0.1:" + port + testPath, token: map.primary.token};
  const verifyOllama = await setupOllamaFixtures({servers, map});

  const input = join(dir, "fixture.json");
  await writeFile(input, JSON.stringify(map), {mode: 0o600});
  const child = spawn("gjs", ["-m", "tests/intelligence-gjs.test.js", input], {
    stdio: "inherit", env: {...process.env, XDG_CONFIG_HOME: join(dir, "config")},
  });
  const [exit] = await once(child, "exit");
  assert.equal(exit, 0);
  assert.equal(tlsRequests, 0);
  const session = ["GET", testPath + "/session", true];
  const chat = ["POST", testPath + "/chat", true];
  assert.deepEqual(requests.primary, [
    ["GET", testPath + "/session", false], session, chat, session, chat,
  ]);
  assert.deepEqual(requests.secondary, [session]);
  for (const id of ["badSession", "slow", "redirect", "large"]) assert.deepEqual(requests[id], [session]);
  for (const id of ["partial", "stop"]) assert.deepEqual(requests[id], [session, chat]);
  console.log("Fixture request accounting passed: explicit connect, no offline traffic, no redirects, isolated credentials and TLS rejection");
  await verifyOllama();
} finally {
  await Promise.all(servers.map(server => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  })));
  await rm(dir, {recursive: true, force: true});
}
