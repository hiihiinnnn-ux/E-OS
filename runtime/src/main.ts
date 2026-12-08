/* SPDX-License-Identifier: Apache-2.0 */
import { fileURLToPath } from "node:url";
import { socketPath } from "./paths.ts";
import { createNativeAdapter } from "./native.ts";
import { startServer } from "./server.ts";
if (process.getuid?.() === 0) throw new Error("EL Runtime must not run as root");
const path = socketPath();
const binary = fileURLToPath(new URL("../../build/el", import.meta.url));
const server = await startServer(path, createNativeAdapter(binary));
console.log("EL Runtime listening on", path);
server.on("error", err => { console.error("Runtime failure:", err.message); process.exitCode = 1; server.close(); });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => server.close());
