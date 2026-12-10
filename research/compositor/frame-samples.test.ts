import test from "node:test";
import assert from "node:assert/strict";
import {createFrameSamples} from "./frame-samples.ts";
test("duplicate timestamp does not count as a frame; collect 90 valid intervals",()=>{
  const frames=createFrameSamples();
  for(let i=0;i<=100;i++){frames.observe(i*16667);if(i===44)frames.observe(i*16667);}
  assert.equal(frames.duplicates,1);assert.equal(frames.complete,true);assert.equal(frames.samples().length,90);
  assert.ok(frames.samples().every(x=>x===16.667));
});
test("reject backwards and invalid clock values",()=>{
 const f=createFrameSamples();f.observe(10);assert.throws(()=>f.observe(9));assert.throws(()=>f.observe(NaN));
});
