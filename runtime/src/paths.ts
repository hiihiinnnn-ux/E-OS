/* SPDX-License-Identifier: Apache-2.0 */
import { lstatSync, mkdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
function privateDirectory(path: string) {
  const s = lstatSync(path);
  if (!s.isDirectory() || s.uid !== process.getuid?.() || (s.mode & 0o077) !== 0)
    throw new Error("runtime_directory_not_private");
}
export function socketPath(root = process.env.XDG_RUNTIME_DIR): string {
  if (!root || !isAbsolute(root) || process.getuid?.() === undefined)
    throw new Error("private_XDG_RUNTIME_DIR_required");
  privateDirectory(root);
  const dir = join(root, "el-os");
  try { mkdirSync(dir, { mode: 0o700 }); }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err; }
  privateDirectory(dir);
  const path = join(dir, "runtime.sock");
  if (Buffer.byteLength(path) > 100) throw new Error("socket_path_too_long");
  return path;
}
