/* SPDX-License-Identifier: Apache-2.0 */
import type {DesktopWindow} from "./window-state.js";
export type Application = {id: string; name: string; category: string; aliases: string[]};
export type LaunchApplication = Application & {launch: () => void; icon?: any; builtin?: string; nativePid?: number; windowTitle?: string};
export type ApplicationGroup = {id: string; name: string; application?: LaunchApplication; windows: DesktopWindow[]; pinned: boolean};

export function searchApplications<T extends {name:string;category?:string}>(apps:T[],query:string):T[] {
  const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return apps.filter(app=>words.every(word=>(app.name+" "+(app.category??"")).toLocaleLowerCase().includes(word)));
}
export function applicationForWindow(window:DesktopWindow, apps:LaunchApplication[]): LaunchApplication|undefined {
  const native=apps.find(app=>app.nativePid===window.pid && app.windowTitle===window.title);
  if(native)return native;
  const identifiers=[window.appId,window.wmClass].filter(Boolean).map(id=>id.toLowerCase().replace(/\.desktop$/,""));
  const matches=apps.filter(app=>app.aliases.some(alias=>identifiers.includes(alias.toLowerCase().replace(/\.desktop$/,""))));
  return matches.length===1?matches[0]:undefined;
}
export function groupWindows(windows:DesktopWindow[],apps:LaunchApplication[],pins:string[]):ApplicationGroup[] {
  const groups=new Map<string,ApplicationGroup>();
  for(const id of pins){
    const application=apps.find(app=>app.id===id);
    if(application)groups.set(id,{id,name:application.name,application,windows:[],pinned:true});
  }
  for(const window of windows){
    const application=applicationForWindow(window,apps);
    const fallback=window.appId||window.wmClass;
    const id=application?.id??(fallback?"window:"+fallback.toLowerCase():"window-id:"+window.id);
    let group=groups.get(id);
    if(!group){
      group={id,name:application?.name||fallback||window.title,application,windows:[],pinned:false};
      groups.set(id,group);
    }
    group.windows.push(window);
  }
  return [...groups.values()];
}
