/* SPDX-License-Identifier: Apache-2.0 */
const base="https://github.com/hiihiinnnn-ux/E-OS/releases/";
export const api="https://api.github.com/repos/hiihiinnnn-ux/E-OS/releases?per_page=20";
const versionPattern="(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})";
export function releaseVersion(record){
  const tag=typeof record?.tag_name==="string"?record.tag_name:"";
  const m=tag==="E-OS"?String(record.name??"").match(new RegExp("^E-OS Genesis v"+versionPattern+"$")):tag.match(new RegExp("^v"+versionPattern+"-genesis$"));
  return m?m.slice(1,4).map(Number).join("."):null;
}
export function parseReleases(records){
  if(!Array.isArray(records)||records.length>20)throw Error("Invalid release list");
  const valid=[];
  for(const x of records){
    const version=releaseVersion(x);
    if(!version||x.draft!==false||typeof x.prerelease!=="boolean"||x.html_url!==base+"tag/"+x.tag_name||typeof x.published_at!=="string"||!Number.isFinite(Date.parse(x.published_at))||!Array.isArray(x.assets)||x.assets.length>100)continue;
    const asset=name=>x.assets.find(a=>a?.name===name&&a.state==="uploaded"&&Number.isSafeInteger(a.size)&&a.size>0&&a.browser_download_url===base+"download/"+x.tag_name+"/"+name);
    const iso=asset("EL-OS-Genesis-amd64.iso"),sum=asset("SHA256SUMS");
    if(!iso||!sum||iso.size>2147483648||sum.size>65536)continue;
    valid.push({version,tag:x.tag_name,url:x.html_url,date:x.published_at,prerelease:x.prerelease,size:iso.size,digest:typeof iso.digest==="string"&&/^sha256:[a-f0-9]{64}$/.test(iso.digest)?iso.digest.slice(7):null,iso:iso.browser_download_url,checksum:sum.browser_download_url});
  }
  return valid.sort((a,b)=>{const x=a.version.split(".").map(Number),y=b.version.split(".").map(Number);return y[0]-x[0]||y[1]-x[1]||y[2]-x[2];});
}
export function parseMilestones(items){
  if(!Array.isArray(items)||items.length>100)throw Error("Invalid changelog");
  return items.filter(x=>Number.isSafeInteger(x?.number)&&x.number>0&&x.url==="https://github.com/hiihiinnnn-ux/E-OS/pull/"+x.number&&typeof x.title==="string"&&x.title.length<=120&&typeof x.summary==="string"&&x.summary.length<=600&&typeof x.mergedAt==="string"&&Number.isFinite(Date.parse(x.mergedAt))).sort((a,b)=>Date.parse(b.mergedAt)-Date.parse(a.mergedAt));
}

// A preview never displaces the official download. Re-validate only public
// release records and keep the verified snapshot if the feed is incomplete.
export function officialDownload(releases){
  return releases.filter(x=>!x.prerelease).sort((a,b)=>
    b.version.localeCompare(a.version,"en",{numeric:true}))[0];
}
