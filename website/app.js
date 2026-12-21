"use strict";
const views={desktop:"Normal live desktop — original framebuffer, 19 Dec 2026.",settings:"Native Settings — corrected GTK development preview, 21 Dec 2026."};
const buttons=[...document.querySelectorAll("[data-view]")],steps=[...document.querySelectorAll("[data-step]")],caption=document.querySelector("#view-caption"),play=document.querySelector("#play"),motion=document.querySelector("#motion");
const preference=matchMedia("(prefers-reduced-motion: reduce)");
let active="desktop",timer=null,manual=false;
function select(name){if(!Object.hasOwn(views,name))return;active=name;for(const key of Object.keys(views)){const image=document.querySelector("#capture-"+key);image.classList.toggle("active",key===name);image.setAttribute("aria-hidden",String(key!==name));}buttons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===name)));caption.textContent=views[name];document.querySelector("#view-source").textContent=name==="settings"?"Native GTK · preview":"QEMU · 1280 × 800";}
function stop(){if(timer!==null)clearInterval(timer);timer=null;play.setAttribute("aria-pressed","false");play.textContent="Play views";}
buttons.forEach(b=>b.addEventListener("click",()=>{manual=true;stop();select(b.dataset.view);}));
play.addEventListener("click",()=>{if(timer!==null){stop();return;}manual=true;select(active==="desktop"?"settings":"desktop");timer=setInterval(()=>select(active==="desktop"?"settings":"desktop"),3500);play.setAttribute("aria-pressed","true");play.textContent="Pause views";});
function reduced(on){document.documentElement.classList.toggle("reduced",on);motion.setAttribute("aria-pressed",String(on));motion.textContent=on?"Enable motion":"Reduce motion";if(on)stop();}
reduced(preference.matches);preference.addEventListener("change",e=>reduced(e.matches));motion.addEventListener("click",()=>reduced(!document.documentElement.classList.contains("reduced")));
if("IntersectionObserver" in window){const observer=new IntersectionObserver(entries=>{if(manual||timer!==null)return;for(const entry of entries)if(entry.isIntersecting)select(entry.target.dataset.step);},{rootMargin:"-35% 0px -35% 0px",threshold:0});steps.forEach(s=>observer.observe(s));}
document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
