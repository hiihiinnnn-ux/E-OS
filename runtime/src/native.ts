/* SPDX-License-Identifier: Apache-2.0 */
import { execFile } from "node:child_process";
import { isAbsolute } from "node:path";
import { promisify } from "node:util";
import { parseSnapshot, parseProcesses, parseProcessMetrics } from "../../packages/el-protocol/src/index.ts";
const exec = promisify(execFile);
export function createNativeAdapter(binary: string) {
  if (!isAbsolute(binary)) throw new Error("native_binary_must_be_absolute");
  return {
    async snapshot() {
      const {stdout} = await exec(binary, ["--snapshot-json"], {timeout: 1500, maxBuffer: 8192, env: {LANG: "C", LC_ALL: "C"}});
      return parseSnapshot(stdout);
    },
    async processes() {
      const {stdout} = await exec(binary, ["--processes-json"], {timeout: 1500, maxBuffer: 8192, env: {LANG:"C", LC_ALL:"C"}});
      return parseProcesses(stdout);
    },
    async processMetrics() {
      const {stdout} = await exec(binary, ["--process-metrics-json"], {timeout:1500,maxBuffer:8192,env:{LANG:"C",LC_ALL:"C"}});
      return parseProcessMetrics(stdout);
    },
    async version() {
      const {stdout} = await exec(binary, ["--version"], {timeout: 1500, maxBuffer: 8192, env: {LANG: "C", LC_ALL: "C"}});
      const version = stdout.trim();
      if (!/^EL-OS [0-9]+\.[0-9]+\.[0-9]+(?:-dev)? \(Genesis\)$/.test(version)) throw new Error("invalid_native_version");
      return version;
    }
  };
}
