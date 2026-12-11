import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseReleases,parseMilestones} from "../release-feed.mjs";
const snapshot=JSON.parse(readFileSync(new URL("../updates.json",import.meta.url),"utf8"));
test("snapshot lists actual published release and verified PR records",()=>{
 const result=parseReleases(snapshot.releases);assert.ok(result.length);assert.equal(result[0].version,"0.0.2");assert.ok(result.some(r=>r.version==="0.0.1"));assert.equal(parseMilestones(snapshot.milestones).length,snapshot.milestones.length);
});
test("reject draft, off-repository URLs, missing checksum; allow E-OS tag with versioned title",()=>{
 const old=snapshot.releases.find(r=>r.tag_name==="v0.0.1-genesis");assert.ok(old);
 const newer={...old,tag_name:"E-OS",name:"E-OS Genesis v0.0.2",html_url:old.html_url.replace(old.tag_name,"E-OS"),assets:old.assets.map(a=>({...a,browser_download_url:a.browser_download_url.replace(old.tag_name,"E-OS")}))};
 assert.equal(parseReleases([old,newer])[0].version,"0.0.2");
 assert.equal(parseReleases([{...newer,draft:true},{...newer,name:"E-OS"},{...newer,html_url:"https://example.org/"},{...newer,assets:[]}]).length,0);
});
test("all timeline DOM anchors exist",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 for(const id of ["updates","feed-status","update-card","update-kind","update-title","update-date","update-description","update-link","update-prev","update-next","update-play","update-count","update-timeline","download-version","download-meta","download-iso","download-checksum"])assert.ok(html.includes('id="'+id+'"'),id);
});
