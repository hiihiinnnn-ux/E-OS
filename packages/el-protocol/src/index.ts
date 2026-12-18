/* SPDX-License-Identifier: Apache-2.0 */
export const VERSION = 1;
export const MAX_FRAME = 4096;
export const METHODS = ["system.snapshot", "system.version", "apps.list", "system.processes", "system.processMetrics"] as const;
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
  if (!record(v) || v.version !== VERSION || v.id !== id || Object.keys(v).length !== 4 || typeof v.ok !== "boolean")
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

export type ProcessMetric = {pid:number;name:string;startTicks:number;cpuTicks:number;rssBytes:number};
export type ProcessMetrics = {version:1;observed:number;truncated:boolean;sampleMs:number;ticksPerSecond:number;processes:ProcessMetric[]};
export function parseProcessMetrics(raw:string):ProcessMetrics {
  const v:unknown=JSON.parse(raw);
  if(!record(v)||Object.keys(v).length!==6||v.version!==VERSION||!integer(v.observed)||
     typeof v.truncated!=="boolean"||!integer(v.sampleMs,1)||!integer(v.ticksPerSecond,1)||
     v.ticksPerSecond>1_000_000||!Array.isArray(v.processes)||v.processes.length!==Math.min(v.observed,20)||
     v.truncated!==(v.observed>v.processes.length)) throw Error("invalid_process_metrics");
  let last=0;
  const processes=v.processes.map((p:unknown):ProcessMetric=>{
    if(!record(p)||Object.keys(p).length!==5||!integer(p.pid,1)||p.pid<=last||p.pid>2147483647||
       typeof p.name!=="string"||p.name.length>16||!/^[ -~]*$/.test(p.name)||/["\\]/.test(p.name)||
       !integer(p.startTicks)||!integer(p.cpuTicks)||!integer(p.rssBytes))throw Error("invalid_process_metric");
    last=p.pid;
    return {pid:p.pid,name:p.name,startTicks:p.startTicks,cpuTicks:p.cpuTicks,rssBytes:p.rssBytes};
  });
  return {version:1,observed:v.observed,truncated:v.truncated,sampleMs:v.sampleMs,ticksPerSecond:v.ticksPerSecond,processes};
}

/** Result schemas form the client-side trust boundary as well as the server's. */
export type AppManifest = {
  id: string; name: string; role: string; state: "planned"; permissions: ["network:consented"]
};
export type MethodResults = {
  "system.snapshot": Snapshot;
  "system.version": string;
  "system.processes": ProcessList;
  "system.processMetrics": ProcessMetrics;
  "apps.list": AppManifest[];
};
export function validateResult<M extends Method>(method: M, value: unknown): MethodResults[M] {
  let result: MethodResults[Method];
  switch (method) {
    case "system.snapshot": result = parseSnapshot(JSON.stringify(value)); break;
    case "system.processes": result = parseProcesses(JSON.stringify(value)); break;
    case "system.processMetrics": result = parseProcessMetrics(JSON.stringify(value)); break;
    case "system.version":
      if (typeof value !== "string" || !/^EL-OS [0-9]+\.[0-9]+\.[0-9]+(?:-dev)? \(Genesis\)$/.test(value)) throw new Error("invalid_version");
      result = value; break;
    case "apps.list": {
      if (!Array.isArray(value) || value.length > 16) throw new Error("invalid_app_list");
      const seen = new Set<string>();
      result = value.map((v: unknown): AppManifest => {
        if (!record(v) || Object.keys(v).length !== 5 ||
            typeof v.id !== "string" || !/^[a-z0-9-]{1,32}$/.test(v.id) || seen.has(v.id) ||
            typeof v.name !== "string" || !/^[ -~]{1,64}$/.test(v.name) ||
            typeof v.role !== "string" || !/^[a-z-]{1,32}$/.test(v.role) ||
            v.state !== "planned" || !Array.isArray(v.permissions) ||
            v.permissions.length !== 1 || v.permissions[0] !== "network:consented")
          throw new Error("invalid_app_manifest");
        seen.add(v.id);
        return {id:v.id,name:v.name,role:v.role,state:v.state,permissions:["network:consented"]};
      }); break;
    }
    default: throw new Error("invalid_method");
  }
  return result as MethodResults[M];
}
