/* SPDX-License-Identifier: Apache-2.0 */
import { createServer } from "node:net";
import { chmodSync } from "node:fs";
import { MAX_FRAME, parseRequest } from "../../packages/el-protocol/src/index.ts";
import type { Request, Response } from "../../packages/el-protocol/src/index.ts";
import type { createNativeAdapter } from "./native.ts";
import { applications } from "../../desktop/src/catalog.ts";
type Native = ReturnType<typeof createNativeAdapter>;
export async function startServer(path: string, native: Native) {
  const server = createServer(socket => {
    let bytes = Buffer.alloc(0);
    let handled = false;
    const deadline = setTimeout(() => socket.destroy(), 3000);
    socket.once("close", () => clearTimeout(deadline));
    socket.on("error", () => socket.destroy());
    function respond(response: Response) {
      if (!socket.destroyed) socket.end(JSON.stringify(response) + "\n");
    }
    socket.on("data", async (chunk: Buffer) => {
      if (handled) { socket.destroy(); return; }
      if (bytes.length + chunk.length > MAX_FRAME) {
        handled = true; respond({version: 1, id: null, ok: false, error: "frame_too_large"}); return;
      }
      bytes = Buffer.concat([bytes, chunk]);
      const end = bytes.indexOf(10);
      if (end < 0) return;
      handled = true;
      let request: Request;
      try {
        if (end !== bytes.length - 1) throw new Error("extra_data");
        request = parseRequest(new TextDecoder("utf-8", {fatal: true}).decode(bytes.subarray(0, end)));
      } catch {
        respond({version: 1, id: null, ok: false, error: "invalid_request"}); return;
      }
      try {
        const result = request.method === "system.snapshot" ? await native.snapshot()
          : request.method === "system.version" ? await native.version()
          : request.method === "system.processes" ? await native.processes()
          : request.method === "system.processMetrics" ? await native.processMetrics() : applications;
        respond({version: 1, id: request.id, ok: true, result});
      } catch {
        respond({version: 1, id: request.id, ok: false, error: "service_unavailable"});
      }
    });
  });
  server.maxConnections = 16;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(path, () => { server.removeListener("error", reject); resolve(); });
  });
  try { chmodSync(path, 0o600); } catch (err) { server.close(); throw err; }
  return server;
}
