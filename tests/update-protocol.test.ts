import test from "node:test";
import assert from "node:assert/strict";
import {compare,parseReleaseList,parseAptPlan} from "../desktop/src/update-protocol.ts";
const base="https://github.com/hiihiinnnn-ux/E-OS/releases/";
function release(tag:string){
  return {tag_name:tag,draft:false,prerelease:true,html_url:base+"tag/"+tag,published_at:"2026-12-10T00:00:00Z",assets:["EL-OS-Genesis-amd64.iso","SHA256SUMS"].map(name=>({name,state:"uploaded",size:100,browser_download_url:base+"download/"+tag+"/"+name}))};
}
test("real release records only, semantic order, exact asset paths",()=>{
  const a=release("v0.0.2-genesis"),b=release("v0.0.10-genesis");
  assert.equal(parseReleaseList(JSON.stringify([a,b,{...a,draft:true},{...a,html_url:"https://other.example"}]))[0].tag,b.tag_name);
  assert.equal(compare("0.0.2","v0.0.10-genesis"),-1);
  assert.equal(parseReleaseList(JSON.stringify([{...a,assets:[]}])).length,0);
  assert.throws(()=>parseReleaseList("{}"));
});
test("APT simulation rejects removals and malformed output",()=>{
  assert.deepEqual(parseAptPlan("3 upgraded, 0 newly installed, 0 to remove and 2 not upgraded."),{upgraded:3,newlyInstalled:0,held:2});
  assert.throws(()=>parseAptPlan("3 upgraded, 0 newly installed, 1 to remove and 2 not upgraded."));
  assert.throws(()=>parseAptPlan("unknown"));
});

test("E-OS tag has an explicit versioned title; canonical tag remains supported",()=>{
 const old=release("v0.0.1-genesis");
 const tagged={...release("E-OS"),name:"E-OS Genesis v0.0.2"};
 const result=parseReleaseList(JSON.stringify([old,tagged]));
 assert.equal(result[0].tag,"E-OS");assert.equal(result[0].version,"0.0.2");
 assert.equal(result[1].version,"0.0.1");
 assert.equal(parseReleaseList(JSON.stringify([{...tagged,name:"E-OS"},{...tagged,name:"E-OS Genesis v00.0.2"}])).length,0);
});
