/* SPDX-License-Identifier: Apache-2.0 */
export const VERSION = 1;
export const MAX_FRAME = 4096;
export const METHODS = ["system.snapshot", "system.version", "apps.list", "system.processes"] as const;
export type Method = typeof METHODS[number];
export type Request = { version: 1; id: string; method: Method };
export type Snapshot = { version: 1; cpuOnline: number; memoryTotalBytes: number; memoryFreeBytes: number; uptimeSeconds: number; load1Milli: number };
export type Response = { version: 1; id: string | null; ok: true; result: unknown } | { version: 1; id: string | null; ok: false; error: string };
function record(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function integer(v: unknown, min = 0): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= min;
}
export function parseRequest(raw: string): Request {
  const v: unknown = JSON.parse(raw);
  if (!record(v) || Object.keys(v).length !== 3 || v.version !== VERSION ||
      typeof v.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(v.id) ||
      typeof v.method !== "string" || !(METHODS as readonly string[]).includes(v.method))
    throw new Error("invalid_request");
  return { version: 1, id: v.id, method: v.method as Method };
}
export function parseSnapshot(raw: string): Snapshot {
  const v: unknown = JSON.parse(raw);
  if (!record(v) || Object.keys(v).length !== 6 || v.version !== VERSION ||
      !integer(v.cpuOnline, 1) || !integer(v.memoryTotalBytes, 1) ||
      !integer(v.memoryFreeBytes) || v.memoryFreeBytes > v.memoryTotalBytes ||
      !integer(v.uptimeSeconds) || !integer(v.load1Milli))
    throw new Error("invalid_native_response");
  return { version: 1, cpuOnline: v.cpuOnline, memoryTotalBytes: v.memoryTotalBytes,
    memoryFreeBytes: v.memoryFreeBytes, uptimeSeconds: v.uptimeSeconds, load1Milli: v.load1Milli };
}
export function parseResponse(raw: string, id: string): Response {
  const v: unknown = JSON.parse(raw);
  if (!record(v) || v.version !== VERSION || v.id !== id || typeof v.ok !== "boolean")
    throw new Error("invalid_response");
  if (v.ok && Object.hasOwn(v, "result")) return {version: 1, id, ok: true, result: v.result};
  if (!v.ok && typeof v.error === "string") return {version: 1, id, ok: false, error: v.error};
  throw new Error("invalid_response");
}

export type ProcessList = {version: 1; observed: number; truncated: boolean; processes: {pid: number; name: string}[]};
export function parseProcesses(raw: string): ProcessList {
  const v: unknown = JSON.parse(raw);
  if (!record(v) || Object.keys(v).length !== 4 || v.version !== VERSION || !integer(v.observed) ||
      typeof v.truncated !== "boolean" || !Array.isArray(v.processes) || v.processes.length > 32 ||
      v.observed < v.processes.length || v.truncated !== (v.observed > v.processes.length) ||
      v.processes.length !== Math.min(v.observed, 32)) throw new Error("invalid_process_response");
  let last = 0;
  const processes = v.processes.map((p: unknown) => {
    if (!record(p) || Object.keys(p).length !== 2 || !integer(p.pid, 1) || p.pid <= last || p.pid > 2147483647 ||
        typeof p.name !== "string" || p.name.length > 16 || !/^[ -~]*$/.test(p.name) || /["\\]/.test(p.name))
      throw new Error("invalid_process_response");
    last = p.pid;
    return {pid: p.pid, name: p.name};
  });
  return {version: 1, observed: v.observed, truncated: v.truncated, processes};
}
