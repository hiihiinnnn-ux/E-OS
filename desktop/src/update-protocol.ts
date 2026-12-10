/* SPDX-License-Identifier: Apache-2.0 */
export const RELEASES_API="https://api.github.com/repos/hiihiinnnn-ux/E-OS/releases?per_page=20";
const releaseBase="https://github.com/hiihiinnnn-ux/E-OS/releases/";
const isoName="EL-OS-Genesis-amd64.iso";
export function version(raw:string){
  const m=raw.match(/^v?(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})(?:-genesis|-dev)?$/);
  if(!m)throw Error("Invalid version");
  return [Number(m[1]),Number(m[2]),Number(m[3])];
}
export function compare(a:string,b:string){
  const x=version(a),y=version(b);
  for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);
  return 0;
}
export function parseReleaseList(raw:string){
  if(raw.length>262144)throw Error("Response too large");
  const list=JSON.parse(raw);
  if(!Array.isArray(list)||list.length>20)throw Error("Invalid release response");
  const releases=[];
  for(const item of list){
    if(!item||item.draft!==false||typeof item.prerelease!=="boolean"||typeof item.tag_name!=="string")continue;
    const tag=item.tag_name,link=releaseBase+"tag/"+tag;
    const releaseVersion=tag==="E-OS"&&typeof item.name==="string"
      ?item.name.match(/^E-OS Genesis v((?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5}))$/)?.[1]
      :/^v\d{1,6}\.\d{1,6}\.\d{1,6}-genesis$/.test(tag)?tag.slice(1,-8):null;
    if(!releaseVersion)continue;
    try{version(releaseVersion);}catch{continue;}
    if(item.html_url!==link||typeof item.published_at!=="string"||!Number.isFinite(Date.parse(item.published_at))||!Array.isArray(item.assets)||item.assets.length>100)continue;
    const asset=(name:string)=>item.assets.find((a:any)=>a&&a.name===name&&a.state==="uploaded"&&Number.isSafeInteger(a.size)&&a.size>0&&a.browser_download_url===releaseBase+"download/"+tag+"/"+name);
    const iso=asset(isoName),sum=asset("SHA256SUMS");
    if(!iso||!sum||iso.size>2147483648||sum.size>65536)continue;
    releases.push({tag,version:releaseVersion,link,iso:iso.browser_download_url,checksum:sum.browser_download_url,size:iso.size,date:item.published_at,prerelease:item.prerelease,notes:typeof item.body==="string"?item.body.slice(0,12000):""});
  }
  releases.sort((a,b)=>compare(b.version,a.version));
  return releases;
}
export function parseAptPlan(raw:string){
  const m=raw.match(/^(\d+) upgraded, (\d+) newly installed, (\d+) to remove and (\d+) not upgraded\.$/m);
  if(!m)throw Error("Unrecognized APT plan");
  const numbers=m.slice(1).map(Number);
  if(numbers.some(n=>!Number.isSafeInteger(n)||n>100000)||numbers[2]!==0)throw Error("Unsafe or invalid APT plan");
  return {upgraded:numbers[0],newlyInstalled:numbers[1],held:numbers[3]};
}
