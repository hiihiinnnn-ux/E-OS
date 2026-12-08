/* SPDX-License-Identifier: Apache-2.0 */
import { createConnection } from "node:net";
import { randomUUID } from "node:crypto";
import { MAX_FRAME, parseResponse } from "../../packages/el-protocol/src/index.ts";
import type { Method } from "../../packages/el-protocol/src/index.ts";
export async function request(path: string, method: Method): Promise<unknown> {
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    const timer = setTimeout(() => socket.destroy(new Error("request_timeout")), 3500);
    socket.once("close", () => clearTimeout(timer));
    let bytes = Buffer.alloc(0);
    socket.once("connect", () => socket.write(JSON.stringify({version: 1, id, method}) + "\n"));
    socket.on("error", reject);
    socket.on("data", (chunk: Buffer) => {
      if (bytes.length + chunk.length > MAX_FRAME) { socket.destroy(new Error("frame_too_large")); return; }
      bytes = Buffer.concat([bytes, chunk]);
      if (bytes.indexOf(10) < 0) return;
      try {
        if (bytes.indexOf(10) !== bytes.length - 1) throw new Error("extra_data");
        const result = parseResponse(bytes.toString("utf8").trimEnd(), id);
        if (!result.ok) throw new Error(result.error);
        resolve(result.result); socket.end();
      } catch (err) { reject(err); socket.destroy(); }
    });
    socket.once("end", () => reject(new Error("incomplete_response")));
    socket.once("close", () => reject(new Error("connection_closed")));
  });
}
