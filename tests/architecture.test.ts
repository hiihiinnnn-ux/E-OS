/* SPDX-License-Identifier: Apache-2.0 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createConnection } from "node:net";
import { parseRequest, parseSnapshot, parseProcesses } from "../packages/el-protocol/src/index.ts";
import { createNativeAdapter } from "../runtime/src/native.ts";
import { socketPath } from "../runtime/src/paths.ts";
import { startServer } from "../runtime/src/server.ts";
import { request } from "../runtime/src/client.ts";
test("protocol rejects unknown methods, versions and injected parameters", () => {
  for (const r of [
    {version: 1, id: "a", method: "shell.exec"},
    {version: 2, id: "a", method: "system.version"},
    {version: 1, id: "a", method: "system.version", args: ["; id"]},
    {version: 1, id: "bad id", method: "apps.list"}
  ]) assert.throws(() => parseRequest(JSON.stringify(r)));
  assert.equal(parseRequest('{"version":1,"id":"ok","method":"apps.list"}').method, "apps.list");
  assert.throws(() => parseSnapshot('{"version":1}'));
});
test("native probe emits valid system snapshot", async () => {
  const native = createNativeAdapter(resolve("build/el"));
  const v = await native.snapshot();
  assert.ok(v.cpuOnline >= 1 && v.memoryTotalBytes >= v.memoryFreeBytes);
  assert.match(await native.version(), /^EL-OS /);
  assert.throws(() => createNativeAdapter("relative"));
});
test("private socket, native IPC and method rejection", async t => {
  const dir = mkdtempSync(join(tmpdir(), "el-os-test-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  chmodSync(dir, 0o755); assert.throws(() => socketPath(dir)); chmodSync(dir, 0o700);
  const path = socketPath(dir);
  const server = await startServer(path, createNativeAdapter(resolve("build/el")));
  try {
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.match(String(await request(path, "system.version")), /^EL-OS /);
    assert.equal(parseSnapshot(JSON.stringify(await request(path, "system.snapshot"))).version, 1);
    assert.deepEqual((await request(path, "apps.list") as {id: string; state: string}[]).map(x => [x.id,x.state]), [["el-ai","planned"],["el-engine","planned"]]);
    const processes = parseProcesses(JSON.stringify(await request(path, "system.processes")));
    assert.ok(processes.observed >= 1);
    assert.ok(processes.processes.length >= 1);
    if (!processes.truncated) assert.ok(processes.processes.some(p => p.pid === process.pid));
    await assert.rejects(request(path, "shell.exec" as never));
    const response = await new Promise<string>((res, rej) => {
      const s = createConnection(path); let out = "";
      s.on("error", rej); s.on("data", c => out += c.toString()); s.on("end", () => res(out));
      s.on("connect", () => s.write("x".repeat(4097) + "\n"));
    });
    assert.equal(JSON.parse(response).error, "frame_too_large");
  } finally { await new Promise<void>((res, rej) => server.close(err => err ? rej(err) : res())); }
});

test("process schema rejects invalid counts, duplicate PIDs and unsafe names", () => {
  for (const value of [
    {version: 1, observed: 0, truncated: false, processes: [{pid: 1, name: "x"}]},
    {version: 1, observed: 2, truncated: false, processes: [{pid: 1, name: "x"},{pid: 1,name:"y"}]},
    {version: 1, observed: 1, truncated: false, processes: [{pid: 1,name:"bad\nname"}]},
    {version: 1, observed: 2, truncated: true, processes: [{pid: 1,name:"x"}]}
  ]) assert.throws(() => parseProcesses(JSON.stringify(value)));
});
