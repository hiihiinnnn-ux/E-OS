/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {executable} from "./developer-paths.js";
import {parseTree,parseOutputs,windowCriterion,workspaceArgument,snapRect,fitRect} from "./window-state.js";
import type {DesktopState,DesktopWindow,Rect,DisplayOutput,DisplayMode} from "./window-state.js";

export function subprocessText(argv: string[]): Promise<string> {
  return new Promise((resolve,reject)=>{
    const child=Gio.Subprocess.new(argv,Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_SILENCE);
    child.communicate_utf8_async(null,null,(_child:any,result:any)=>{
      try {
        const [,out]=child.communicate_utf8_finish(result);
        if(!child.get_successful())throw Error(GLib.path_get_basename(argv[0])+" did not complete");
        if(out.length>8*1024*1024)throw Error("Compositor reply too large");
        resolve(out??"");
      } catch(error){reject(error);}
    });
  });
}
export async function swayMessage(...args:string[]){
  return JSON.parse(await subprocessText([executable("timeout"),"3",executable("swaymsg"),"-r",...args]));
}
export async function swayCommand(command:string){
  const reply=await swayMessage(command);
  if(!Array.isArray(reply)||!reply.length||!reply.every(result=>result?.success===true))throw Error("Sway rejected the operation");
}

export type WindowAction="focus"|"minimize"|"restore"|"close"|"maximize"|"left"|"right"|"top-left"|"top-right"|"bottom-left"|"bottom-right";
type Listener=(state:DesktopState|null)=>void;
export function createWindowManager(){
  let state:DesktopState|null=null, pending:Promise<DesktopState>|null=null, stopped=false,lastError="";
  let queue=Promise.resolve();
  const listeners=new Set<Listener>();
  const saved=new Map<number,{rect:Rect;floating:boolean}>();
  const minimizedFrom=new Map<number,{workspaceId:number;floating:boolean;rect:Rect}>();
  let desktopWorkspace:number|undefined,cycle:number[]=[],cycleTime=0,cycleFocus=0;

  function notify(next:DesktopState|null){
    const changed=JSON.stringify(next)!==JSON.stringify(state);
    state=next;
    if(changed&&!stopped)for(const listener of listeners)listener(state);
  }
  function refresh():Promise<DesktopState>{
    if(pending)return pending;
    pending=(async()=>{
      try{
        const [tree,outputs]=await Promise.all([swayMessage("-t","get_tree"),swayMessage("-t","get_outputs")]);
        const next={...parseTree(tree),outputs:parseOutputs(outputs)};
        for(const id of saved.keys())if(!next.windows.some(w=>w.id===id))saved.delete(id);
        for(const id of minimizedFrom.keys())if(!next.windows.some(w=>w.id===id&&w.minimized))minimizedFrom.delete(id);
        lastError="";
        notify(next);
        return next;
      }catch(error){lastError=String(error);notify(null);throw error;}
    })().finally(()=>{pending=null;});
    return pending;
  }
  function serial(fn:(state:DesktopState)=>Promise<void>){
    const task=queue.then(async()=>{
      if(stopped)throw Error("Desktop session ended");
      const snapshot=await refresh();
      try{await fn(snapshot);}finally{await refresh();}
    });
    queue=task.catch(()=>{});
    return task;
  }
  async function reveal(window:DesktopWindow,snapshot:DesktopState){
    const selector=windowCriterion(window.id);
    if(window.minimized){
      const savedState=minimizedFrom.get(window.id);
      const original=snapshot.workspaces.find(ws=>ws.id===savedState?.workspaceId);
      let target="current";
      if(original){try{target=workspaceArgument(original.name);}catch{/* current workspace fallback */}}
      await swayCommand(selector+" move container to workspace "+target);
      if(savedState&&!savedState.floating)await swayCommand(selector+" floating disable");
      else if(savedState&&original&&original.rect.width>0&&original.rect.height>0){
        const {x,y,width,height}=fitRect(savedState.rect,original.rect);
        await swayCommand(selector+" resize set "+width+" px "+height+" px, move absolute position "+x+" px "+y+" px");
      }
    }
    await swayCommand(selector+" focus");
  }
  function action(id:number,operation:WindowAction){
    return serial(async snapshot=>{
      const window=snapshot.windows.find(w=>w.id===id);
      if(!window)throw Error("Window has closed");
      const selector=windowCriterion(id);
      if(operation==="close"){await swayCommand(selector+" kill");return;}
      if(operation==="focus"){await reveal(window,snapshot);return;}
      if(operation==="minimize"){
        if(window.minimized)return;
        minimizedFrom.set(id,{workspaceId:window.workspaceId,floating:window.floating,rect:window.rect});
        await swayCommand(selector+" move scratchpad");
        return;
      }
      if(operation==="restore"){
        if(window.minimized){await reveal(window,snapshot);return;}
        if(window.fullscreen)await swayCommand(selector+" fullscreen disable");
        const original=saved.get(id);
        if(!original)return;
        if(original.floating){
          const workspace=snapshot.workspaces.find(ws=>ws.id===window.workspaceId);
          const {x,y,width,height}=workspace&&workspace.rect.width>0&&workspace.rect.height>0?
            fitRect(original.rect,workspace.rect):original.rect;
          await swayCommand(selector+" resize set "+width+" px "+height+" px, move absolute position "+x+" px "+y+" px");
        }else await swayCommand(selector+" floating disable");
        saved.delete(id);
        return;
      }
      if(window.minimized)throw Error("Restore the minimized window first");
      const ws=snapshot.workspaces.find(item=>item.id===window.workspaceId);
      if(!ws||ws.rect.width<2||ws.rect.height<2)throw Error("Workspace unavailable");
      if(!saved.has(id))saved.set(id,{rect:window.rect,floating:window.floating});
      const {x,y,width,height}=snapRect(ws.rect,operation);
      await swayCommand(selector+" fullscreen disable, floating enable, resize set "+width+" px "+height+" px, move absolute position "+x+" px "+y+" px");
    });
  }
  function workspace(name:string){
    const target=workspaceArgument(name);
    return serial(async()=>{await swayCommand("workspace --no-auto-back-and-forth "+target);});
  }
  function move(id:number,workspaceId:number){
    return serial(async snapshot=>{
      const window=snapshot.windows.find(w=>w.id===id);
      const target=snapshot.workspaces.find(w=>w.id===workspaceId);
      if(!window||!target)throw Error("Window or workspace no longer exists");
      await swayCommand(windowCriterion(id)+" move container to workspace "+workspaceArgument(target.name));
    });
  }
  function shortcut(operation:string){
    if(["left","right","maximize","restore","minimize"].includes(operation)){
      // Resolve the active window from a fresh compositor query.
      return refresh().then(snapshot=>{
        const active=snapshot.windows.find(w=>w.focused);
        if(active)return action(active.id,operation as WindowAction);
      });
    }
    return serial(async snapshot=>{
      const active=snapshot.windows.find(w=>w.focused);
      if(operation==="desktop"){
        const current=snapshot.workspaces.find(w=>w.focused);
        if(!current)return;
        if(current.name==="EL-Desktop"){
          const earlier=snapshot.workspaces.find(w=>w.id===desktopWorkspace);
          await swayCommand(earlier?"workspace --no-auto-back-and-forth "+workspaceArgument(earlier.name):"workspace back_and_forth");
          desktopWorkspace=undefined;
        }else if(snapshot.windows.some(w=>w.workspaceId===current.id)&&
          !snapshot.workspaces.some(w=>w.name==="EL-Desktop"&&snapshot.windows.some(win=>win.workspaceId===w.id))){
          desktopWorkspace=current.id;
          await swayCommand("workspace --no-auto-back-and-forth EL-Desktop");
        }
      }else if(operation==="next"||operation==="previous"){
        const now=GLib.get_monotonic_time();
        if(now-cycleTime>1600000||active?.id!==cycleFocus)cycle=snapshot.windows.map(w=>w.id);
        else cycle=cycle.filter(id=>snapshot.windows.some(w=>w.id===id));
        if(!cycle.length)return;
        const from=cycle.indexOf(active?.id??0),shift=operation==="next"?1:-1;
        const id=cycle[from<0?(shift>0?0:cycle.length-1):(from+shift+cycle.length)%cycle.length];
        const target=snapshot.windows.find(w=>w.id===id);
        if(target){await reveal(target,snapshot);cycleTime=now;cycleFocus=id;}
      }
    });
  }
  const timer=GLib.timeout_add(GLib.PRIORITY_DEFAULT,800,()=>{
    void refresh().catch(()=>{});
    return GLib.SOURCE_CONTINUE;
  });
  void refresh().catch(()=>{});
  return {refresh,action,workspace,move,shortcut,serial,get state(){return state;},get lastError(){return lastError;},
    subscribe(listener:Listener){listeners.add(listener);listener(state);return()=>listeners.delete(listener);},
    stop(){stopped=true;GLib.source_remove(timer);listeners.clear();}};
}

export function createSwayShortcuts(manager?:ReturnType<typeof createWindowManager>){
  // The shell supplies its shared manager. The standalone widget harness has no Sway socket.
  return (action:string)=>{
    if(manager)return manager.shortcut(action);
    if(!GLib.getenv("SWAYSOCK"))return Promise.reject(Error("Sway session unavailable"));
    const temporary=createWindowManager();
    return temporary.shortcut(action).finally(()=>temporary.stop());
  };
}

function sameMode(a:DisplayMode|null,b:DisplayMode|null){
  return a?.width===b?.width&&a?.height===b?.height&&a?.refresh===b?.refresh;
}
export async function configureOutput(before:DisplayOutput,after:DisplayOutput){
  if(!before.active||!after.active||before.name!==after.name||!/^[A-Za-z0-9_.:-]+$/.test(after.name))throw Error("Display unavailable");
  const {x,y}=after.rect;
  if(!Number.isInteger(x)||!Number.isInteger(y)||Math.abs(x)>32768||Math.abs(y)>32768||
    !Number.isFinite(after.scale)||after.scale<0.5||after.scale>4)throw Error("Invalid display arrangement");
  let command="output "+after.name;
  if(!sameMode(before.current,after.current)){
    const mode=after.current;
    if(!mode||!before.modes.some(item=>sameMode(item,mode)))throw Error("Unsupported display mode");
    command+=" mode "+mode.width+"x"+mode.height+(mode.refresh?"@"+(mode.refresh/1000).toFixed(3)+"Hz":"");
  }
  command+=" scale "+after.scale+" position "+x+" "+y;
  await swayCommand(command);
}
