/* SPDX-License-Identifier: Apache-2.0 */
import { request } from "./client.ts";
import { socketPath } from "./paths.ts";
import { METHODS } from "../../packages/el-protocol/src/index.ts";
import type { Method } from "../../packages/el-protocol/src/index.ts";
const method = process.argv[2];
if (!(METHODS as readonly string[]).includes(method) || process.argv.length !== 3) {
  console.error("Usage: npm run elctl -- system.snapshot | system.version | apps.list | system.processes | system.processMetrics");
  process.exitCode = 2;
} else {
  try { console.log(JSON.stringify(await request(socketPath(), method as Method), null, 2)); }
  catch (err) { console.error(err instanceof Error ? err.message : "request_failed"); process.exitCode = 1; }
}
