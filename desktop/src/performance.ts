/* SPDX-License-Identifier: Apache-2.0 */
/* Linux aggregate counters. Guest counters overlap user/nice and are not added. */
export type CpuCounters = readonly number[];
export type MemoryUsage = {totalBytes:number; availableBytes:number; usedBytes:number; percent:number};

export function parseCpuCounters(line:string):CpuCounters {
  const fields=line.trim().split(/\s+/);
  if(fields[0]!=="cpu"||fields.length<9||fields.length>11||
     fields.slice(1).some(x=>!/^\d+$/.test(x))) throw Error("Invalid aggregate CPU counters");
  const values=fields.slice(1,9).map(Number);
  if(values.some(x=>!Number.isSafeInteger(x)||x<0)||
     !Number.isSafeInteger(values.reduce((a,b)=>a+b,0))) throw Error("Invalid CPU counters");
  return values;
}

export function cpuUtilization(previous:CpuCounters,current:CpuCounters):number|null {
  if(previous.length!==8||current.length!==8||
     [...previous,...current].some(x=>!Number.isSafeInteger(x)||x<0)) return null;
  const delta=current.map((x,i)=>x-previous[i]);
  // Counters may reset or iowait may decrease; restart the sampling baseline.
  if(delta.some(x=>x<0)) return null;
  const total=delta.reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(total)||total<=0) return null;
  return 100*(total-delta[3]-delta[4])/total;
}

export function parseMemoryUsage(raw:string):MemoryUsage {
  const values=new Map<string,number>();
  for(const line of raw.split("\n")){
    if(!/^(MemTotal|MemAvailable):/.test(line)) continue;
    const m=/^(MemTotal|MemAvailable):\s+(\d+)\s+kB\s*$/.exec(line);
    if(!m||values.has(m[1])) throw Error("Invalid memory counters");
    const bytes=Number(m[2])*1024;
    if(!Number.isSafeInteger(bytes)||bytes<0) throw Error("Invalid memory size");
    values.set(m[1],bytes);
  }
  const totalBytes=values.get("MemTotal"),availableBytes=values.get("MemAvailable");
  if(totalBytes===undefined||availableBytes===undefined||totalBytes<=0||availableBytes>totalBytes)
    throw Error("Memory availability not reported");
  const usedBytes=totalBytes-availableBytes;
  return {totalBytes,availableBytes,usedBytes,percent:100*usedBytes/totalBytes};
}
