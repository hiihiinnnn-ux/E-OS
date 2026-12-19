import {api,parseReleases,parseMilestones,officialDownload} from "./release-feed.mjs";
const $=id=>document.getElementById(id);
const status=$("feed-status"),timeline=$("update-timeline"),play=$("update-play"),prev=$("update-prev"),next=$("update-next");
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
let milestones=[],releases=[],entries=[],current=0,timer=null,observer=null,manual=false;
function date(value){return new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value));}
function stop(){if(timer!==null)clearInterval(timer);timer=null;play.setAttribute("aria-pressed","false");play.textContent="Play updates";}
function show(index){
  if(!entries.length)return;
  current=(index+entries.length)%entries.length;
  const x=entries[current],card=$("update-card");
  $("update-kind").textContent=x.kind;$("update-title").textContent=x.title;$("update-date").textContent=date(x.date);
  $("update-description").textContent=x.description;$("update-link").href=x.url;$("update-link").textContent=x.kind==="Published release"?"Release details ↗":"View merged PR ↗";
  $("update-count").textContent=(current+1)+" / "+entries.length;
  card.classList.remove("update-enter");void card.offsetWidth;card.classList.add("update-enter");
  timeline.querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-current",i===current?"true":"false"));
}
function render(){
  stop();observer?.disconnect();timeline.replaceChildren();
  entries=[...releases.map(x=>({kind:"Published release",title:"Genesis v"+x.version,date:x.date,description:(x.size/1e9).toFixed(2)+" GB · "+(x.prerelease?"Historical prerelease":"Official release")+" · ISO and SHA-256 manifest available.",url:x.url})),...milestones.map(x=>({kind:"Merged change",title:x.title,date:x.mergedAt,description:x.summary,url:x.url}))].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  for(const [i,x] of entries.entries()){
    const step=document.createElement("article");step.dataset.update=String(i);
    const b=document.createElement("button");b.type="button";
    const kind=document.createElement("span");kind.textContent=x.kind+" · "+date(x.date);
    const title=document.createElement("strong");title.textContent=x.title;
    b.append(kind,title);b.addEventListener("click",()=>{manual=true;stop();show(i);});step.append(b);timeline.append(step);
  }
  prev.disabled=next.disabled=play.disabled=entries.length<2;
  if(entries.length)show(0);
  if("IntersectionObserver" in window){observer=new IntersectionObserver(items=>{if(manual||timer!==null)return;for(const e of items)if(e.isIntersecting)show(Number(e.target.dataset.update));},{rootMargin:"-30% 0px -40% 0px",threshold:0});for(const item of timeline.children)observer.observe(item);}
  const latest=officialDownload(releases);if(latest){$("release-details").href=latest.url;$("download-version").textContent="v"+latest.version+" · OFFICIAL RELEASE";$("download-meta").textContent=(latest.size/1e9).toFixed(2)+" GB · AMD64 · Live + graphical installer";$("iso-digest").textContent=latest.digest??"See SHA256SUMS for this release.";$("download-iso").href=latest.iso;$("download-checksum").href=latest.checksum;}
}
prev.addEventListener("click",()=>{manual=true;stop();show(current-1);});
next.addEventListener("click",()=>{manual=true;stop();show(current+1);});
play.addEventListener("click",()=>{if(timer!==null){stop();return;}manual=true;show(current+1);timer=setInterval(()=>show(current+1),3500);play.setAttribute("aria-pressed","true");play.textContent="Pause updates";});
reduced.addEventListener("change",e=>{if(e.matches)stop();});
$("motion")?.addEventListener("click",()=>{if(document.documentElement.classList.contains("reduced"))stop();});
document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
async function getJson(url,max=262144){
 const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),10000);
 try{const response=await fetch(url,{signal:controller.signal,cache:"no-store",credentials:"omit",redirect:"error",headers:{Accept:"application/json"}});
 if(!response.ok||!response.body)throw Error("Unavailable");
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let text="",size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error("Response too large");text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{await reader.cancel().catch(()=>{});}
 }finally{clearTimeout(deadline);}
}
async function load(){
  try{const snapshot=await getJson("./updates.json");if(snapshot.schema!==1)throw Error("Invalid snapshot");milestones=parseMilestones(snapshot.milestones);releases=parseReleases(snapshot.releases);render();status.textContent="Verified snapshot · checking GitHub";}
  catch{status.textContent="Snapshot unavailable";}
  try{const actual=parseReleases(await getJson(api));if(!actual.length)throw Error("No downloadable releases");releases=[...actual,...releases.filter(r=>!actual.some(x=>x.tag===r.tag))];render();status.textContent="GitHub releases · live";}
  catch{status.textContent="Offline / stale · last verified snapshot";}
}
void load();
