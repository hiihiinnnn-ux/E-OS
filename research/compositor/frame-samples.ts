/* SPDX-License-Identifier: Apache-2.0 */
// GDK frame clock may return the same timestamp on multiple callbacks.
// Measure distinct positive intervals, not duplicated clock ticks.
export function createFrameSamples(warmup=10,count=90){
  let previous:number|null=null,duplicates=0;
  const intervals:number[]=[];
  return {
    observe(now:number){
      if(!Number.isSafeInteger(now)||now<0)throw Error("Invalid frame clock timestamp");
      if(previous!==null){
        if(now<previous)throw Error("Frame clock moved backwards");
        if(now===previous){duplicates++;return;}
        intervals.push((now-previous)/1000);
      }
      previous=now;
    },
    get ready(){return intervals.length>=warmup;},
    get complete(){return intervals.length>=warmup+count;},
    get duplicates(){return duplicates;},
    samples(){return intervals.slice(warmup,warmup+count);}
  };
}
