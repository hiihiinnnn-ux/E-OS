/* SPDX-License-Identifier: Apache-2.0 */
import test from "node:test";
import assert from "node:assert/strict";
import {parseCpuCounters,cpuUtilization,parseMemoryUsage} from "../desktop/src/performance.ts";

test("aggregate CPU calculates a delta and excludes overlapping guest counters",()=>{
  const p=parseCpuCounters("cpu 100 20 40 300 10 5 5 0 10 1");
  const n=parseCpuCounters("cpu 120 20 50 355 15 5 5 10 25 2");
  assert.equal(cpuUtilization(p,n),40);
});
test("CPU idle, fully busy, unchanged, and reset counters",()=>{
  const p=parseCpuCounters("cpu 10 0 0 20 0 0 0 0");
  assert.equal(cpuUtilization(p,parseCpuCounters("cpu 10 0 0 30 0 0 0 0")),0);
  assert.equal(cpuUtilization(p,parseCpuCounters("cpu 20 0 0 20 0 0 0 0")),100);
  assert.equal(cpuUtilization(p,p),null);
  assert.equal(cpuUtilization(p,parseCpuCounters("cpu 5 0 0 40 0 0 0 0")),null);
});
test("iowait is excluded; counter decrease triggers resampling",()=>{
  const p=parseCpuCounters("cpu 5 0 0 10 5 0 0 0");
  assert.equal(cpuUtilization(p,parseCpuCounters("cpu 10 0 0 10 10 0 0 0")),50);
  assert.equal(cpuUtilization(p,parseCpuCounters("cpu 10 0 0 10 4 0 0 0")),null);
});
test("malformed, per-core and unsafe aggregate values are rejected",()=>{
  for(const line of ["cpu0 1 2 3 4 5 6 7 8","cpu 1 2 3","cpu -1 2 3 4 5 6 7 8","cpu 1.5 2 3 4 5 6 7 8","cpu 9007199254740991 2 3 4 5 6 7 8"])
    assert.throws(()=>parseCpuCounters(line));
});
test("memory uses MemAvailable instead of treating cache as used",()=>{
  assert.deepEqual(parseMemoryUsage("MemTotal: 1000 kB\nMemFree: 100 kB\nMemAvailable: 600 kB\n"),{
    totalBytes:1024000,availableBytes:614400,usedBytes:409600,percent:40,
  });
  assert.equal(parseMemoryUsage("MemTotal: 1000 kB\nMemAvailable: 1000 kB").percent,0);
  assert.equal(parseMemoryUsage("MemTotal: 1000 kB\nMemAvailable: 0 kB").percent,100);
});
test("missing, duplicate, bad units, oversized and impossible memory reports fail",()=>{
  for(const raw of ["MemTotal: 1000 kB\nMemFree: 100 kB","MemTotal: 1000 kB\nMemAvailable: 1200 kB","MemTotal: 1000 kB\nMemAvailable: 1 MB","MemTotal: 1000 kB\nMemTotal: 1000 kB\nMemAvailable: 1 kB","MemTotal: 999999999999999999 kB\nMemAvailable: 1 kB","MemTotal: 0 kB\nMemAvailable: 0 kB"])
    assert.throws(()=>parseMemoryUsage(raw));
});
