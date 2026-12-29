import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseReleases,parseMilestones,officialDownload} from "../release-feed.mjs";
const snapshot=JSON.parse(readFileSync(new URL("../updates.json",import.meta.url),"utf8"));
test("snapshot lists actual published release and verified PR records",()=>{
 const result=parseReleases(snapshot.releases);assert.ok(result.length);assert.equal(officialDownload(result).version,"0.0.4");assert.ok(result.some(r=>r.version==="0.0.1"));assert.equal(parseMilestones(snapshot.milestones).length,snapshot.milestones.length);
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

test("only official releases can become the primary download",()=>{
 const releases=[{version:"0.0.11",prerelease:true},{version:"0.0.4",prerelease:false},{version:"0.0.10",prerelease:false}];
 assert.equal(officialDownload(releases).version,"0.0.10");
 assert.equal(officialDownload(releases.slice(0,1)),undefined);
});
test("the kernel report links to the tested revision and stays outside the ISO feed",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const report=html.match(/<article id="kernel"[^>]*>([\s\S]*?)<\/article>/)?.[1];
 assert.ok(report);
 assert.equal((report.match(/scope="row"/g)||[]).length,7);
 assert.match(report,/GCC and Clang/);
 assert.match(report,/virtual machines only/);
 assert.doesNotMatch(report,/\.iso|releases\/download/);
 for(const document of [report,...["README.md","README.ar.md"].map(name=>readFileSync(new URL("../../"+name,import.meta.url),"utf8"))]){
   assert.ok(document.includes("https://github.com/hiihiinnnn-ux/E-OS/actions/runs/52596465224"));
   assert.ok(document.includes("https://github.com/hiihiinnnn-ux/E-OS/tree/732b8c38bc3b3492f425e31202cf880c8e71d8a3/research/el-kernel"));
 }
});
test("offline download links and release metadata match",()=>{
 const r=officialDownload(parseReleases(snapshot.releases));
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 for(const [id,href] of [["download-iso",r.iso],["download-checksum",r.checksum],["release-details",r.url]]){
   assert.ok(html.includes('id="'+id+'" href="'+href+'"'));
 }
 assert.ok(html.includes((r.size/1e9).toFixed(2)+" GB"));
 assert.match(r.digest,/^[0-9a-f]{64}$/);
 assert.ok(html.includes(r.digest));
 assert.ok(!/__SHA__|__SIZE__|__DATE__|DEVELOPER PREVIEW|PRE-ALPHA/.test(html));
});


test("ELYN mention is a separate ecosystem project, not an EL-OS edition",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const callout=html.match(/<aside id="elyn"[^>]*>([\s\S]*?)<\/aside>/)?.[1];
 assert.ok(callout);
 assert.ok(callout.includes('href="https://github.com/hiihiinnnn-ux/ELYN"'));
 assert.ok(callout.includes("Genesis continues to ship with the Linux kernel"));
 assert.ok(html.indexOf('id="editions"')<html.indexOf('id="elyn"')&&html.indexOf('id="elyn"')<html.indexOf('id="download"'));
});
