/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk?version=3.0";
import {createWindowManager,swayCommand} from "../build/desktop/sway-shortcuts.js";
import {installedApplications,loadDesktopPreferences,saveDesktopPreferences} from "../build/desktop/native-applications.js";
import {createWindowTaskbar} from "../build/desktop/window-ui.js";
import {createDisplayPage} from "../build/desktop/display-settings.js";
import {groupWindows,searchApplications} from "../build/desktop/application-registry.js";

Gtk.init(null);
const root=GLib.getenv("EL_WINDOW_TEST_ROOT");
if(!root||!GLib.getenv("SWAYSOCK"))throw Error("Use the isolated Wayland harness");
const manager=createWindowManager();
const children=[];
const assert=(value,message)=>{if(!value)throw Error(message);};
const sleep=ms=>new Promise(resolve=>GLib.timeout_add(GLib.PRIORITY_DEFAULT,ms,()=>{resolve();return GLib.SOURCE_REMOVE;}));
async function wait(predicate,message){
  for(let i=0;i<60;i++){
    const state=await manager.refresh();
    if(predicate(state))return state;
    await sleep(100);
  }
  throw Error(message);
}
function spawn(title){
  const child=Gio.Subprocess.new(["foot","--app-id=org.elos.Fixture","--title="+title,"/usr/bin/sleep","120"],Gio.SubprocessFlags.NONE);
  children.push(child);return child;
}
function descendants(widget){
  return [widget,...(typeof widget.get_children==="function"?widget.get_children().flatMap(descendants):[])];
}
let widgetWindow=null;
async function main(){
  let state=await manager.refresh();
  assert(state.outputs.filter(o=>o.active).length===2,"Two actual outputs required");
  assert(new Set(state.outputs.map(o=>o.rect.width)).size===2,"Different logical resolutions required");
  state=await wait(s=>{
    const primary=s.outputs.find(o=>o.name==="HEADLESS-2"),workspace=s.workspaces.find(w=>w.output===primary?.name);
    return primary&&workspace&&workspace.rect.height<primary.rect.height;
  },"Saved primary panel did not reserve space on the second output");
  const apps=installedApplications(),app=apps.find(a=>a.id==="desktop:org.elos.Fixture.desktop");
  assert(app&&searchApplications(apps,"development fixture").some(a=>a.id===app.id),"Desktop registry/category search failed");
  assert(!apps.some(a=>a.id==="desktop:org.elos.Hidden.desktop"),"Hidden application exposed");
  app.launch();
  for(let i=0;i<30&&!GLib.file_test(root+"/launch-proof",GLib.FileTest.EXISTS);i++)await sleep(100);
  assert(GLib.file_test(root+"/launch-proof",GLib.FileTest.EXISTS),"GIO did not launch registered application");
  saveDesktopPreferences({pins:[app.id],primary:state.outputs[1].name});
  assert(loadDesktopPreferences().pins[0]===app.id&&loadDesktopPreferences().primary===state.outputs[1].name,"Preferences did not persist");
  const first=spawn("EL fixture one"),second=spawn("EL fixture two");
  const fixtures=s=>s.windows.filter(w=>w.appId==="org.elos.Fixture");
  state=await wait(s=>fixtures(s).length===2,"External application windows not tracked");
  const [one,two]=fixtures(state);
  assert(groupWindows(state.windows,apps,[app.id]).find(g=>g.id===app.id)?.windows.length===2,"Window grouping failed");
  const dock=createWindowTaskbar({manager,apps:()=>apps,pins:()=>[app.id],togglePin:()=>{},root,error:e=>{throw e;}});
  widgetWindow=new Gtk.Window({title:"EL Window Management test",default_width:500,default_height:140});
  widgetWindow.add(dock.body);widgetWindow.show_all();
  assert(dock.buttonFor(app.id)?.get_style_context().has_class("el-running"),"Running indicator missing");
  await manager.action(one.id,"focus");
  await wait(s=>s.windows.some(w=>w.id===one.id&&w.focused),"Window focus failed");
  await manager.action(one.id,"minimize");
  await wait(s=>s.windows.some(w=>w.id===one.id&&w.minimized),"Scratchpad minimization missing");
  await manager.action(one.id,"restore");
  state=await wait(s=>s.windows.some(w=>w.id===one.id&&!w.minimized&&w.focused),"Restore failed");
  await manager.action(one.id,"left");
  state=await wait(s=>s.windows.some(w=>w.id===one.id&&w.floating),"Snap did not float window");
  const snapped=state.windows.find(w=>w.id===one.id),ws=state.workspaces.find(w=>w.id===snapped.workspaceId);
  assert(Math.abs(snapped.rect.width-ws.rect.width/2)<25,"Snap width incorrect");
  await manager.action(two.id,"right");
  state=await wait(s=>s.windows.some(w=>w.id===two.id&&w.floating),"Second snapped window not tracked");
  const right=state.windows.find(w=>w.id===two.id);
  assert(right.rect.x>=snapped.rect.x+snapped.rect.width-10,"Split windows overlap");
  await manager.action(two.id,"restore");
  await manager.action(one.id,"maximize");
  state=await wait(s=>s.windows.some(w=>w.id===one.id&&w.rect.width>=ws.rect.width-20),"Maximize did not use the workspace");
  await manager.action(one.id,"restore");
  await manager.workspace("EL test");
  state=await wait(s=>s.workspaces.some(w=>w.name==="EL test"),"Workspace creation failed");
  const destination=state.workspaces.find(w=>w.name==="EL test");
  await manager.move(one.id,destination.id);
  await wait(s=>s.windows.some(w=>w.id===one.id&&w.workspaceId===destination.id),"Workspace move failed");
  await manager.action(one.id,"focus");
  widgetWindow.destroy();widgetWindow=null;
  const overview=Gio.Subprocess.new(["gdbus","call","--session","--dest","space.elos.Desktop","--object-path","/space/elos/Desktop",
    "--method","space.elos.Desktop.Shortcut","overview"],Gio.SubprocessFlags.NONE);
  await new Promise(resolve=>overview.wait_async(null,()=>resolve()));
  state=await wait(s=>s.windows.some(w=>w.title==="EL Workspace Overview — EL-OS"),"Workspace overview did not map");
  const overviewWindow=state.windows.find(w=>w.title==="EL Workspace Overview — EL-OS");
  const overviewWorkspace=state.workspaces.find(w=>w.id===overviewWindow.workspaceId);
  await sleep(500);
  const capture=Gio.Subprocess.new(["grim","-o",overviewWorkspace.output,GLib.getenv("EL_WINDOW_TEST_PNG")],Gio.SubprocessFlags.NONE);
  await new Promise((resolve,reject)=>capture.wait_check_async(null,(_child,result)=>{try{capture.wait_check_finish(result);resolve();}catch(error){reject(error);}}));
  const combined=Gio.Subprocess.new(["grim",GLib.getenv("EL_WINDOW_TEST_PNG").replace("window-management-native.png","multimonitor-native.png")],Gio.SubprocessFlags.NONE);
  await new Promise((resolve,reject)=>combined.wait_check_async(null,(_child,result)=>{try{combined.wait_check_finish(result);resolve();}catch(error){reject(error);}}));
  await manager.action(overviewWindow.id,"close");

  const displayView=createDisplayPage(manager,()=>loadDesktopPreferences().primary,name=>saveDesktopPreferences({pins:[app.id],primary:name}));
  widgetWindow=new Gtk.Window({title:"EL display settings test",default_width:580,default_height:400});
  widgetWindow.add(displayView);widgetWindow.show_all();
  const widgets=descendants(displayView);
  const byName=(name,type)=>widgets.find(w=>w instanceof type&&w.get_accessible().accessible_name===name);
  const byLabel=name=>widgets.find(w=>w instanceof Gtk.Button&&w.get_label()===name);
  const before=manager.state.outputs.find(o=>o.name==="HEADLESS-2");
  assert(before?.active,"Second output unavailable");
  byName("Display",Gtk.ComboBoxText).set_active_id(before.name);
  byName("Scale",Gtk.SpinButton).set_value(1.5);
  byName("Horizontal position",Gtk.SpinButton).set_value(before.rect.x+100);
  byLabel("Apply display changes").clicked();
  await wait(s=>s.outputs.some(o=>o.name===before.name&&Math.abs(o.scale-1.5)<0.01&&o.rect.x===before.rect.x+100),"Display scale or arrangement failed");
  for(let i=0;i<35;i++){
    await sleep(500);
    const current=(await manager.refresh()).outputs.find(o=>o.name===before.name);
    if(current.rect.x===before.rect.x&&Math.abs(current.scale-before.scale)<0.01)break;
    if(i===34)throw Error("Timed rollback did not restore display");
  }
  widgetWindow.destroy();widgetWindow=null;
  await manager.action(one.id,"close");
  await wait(s=>!s.windows.some(w=>w.id===one.id),"Closed window remained tracked");
  // The remaining fixture is forcibly terminated to exercise compositor-driven cleanup.
  const remaining=(await manager.refresh()).windows.find(w=>w.id===two.id);
  assert(remaining,"Second fixture missing");
  for(const child of [first,second]){
    if(Number(child.get_identifier())===remaining.pid)child.force_exit();
  }
  await wait(s=>!s.windows.some(w=>w.id===two.id),"Crashed window remained tracked");
  let pins=[app.id];
  const idleDock=createWindowTaskbar({manager,apps:()=>apps,pins:()=>pins,
    togglePin:id=>{pins=pins.filter(pin=>pin!==id);saveDesktopPreferences({pins,primary:before.name});},
    root,error:e=>{throw e;}});
  widgetWindow=new Gtk.Window({title:"EL pinned application test",default_width:280,default_height:110});
  widgetWindow.add(idleDock.body);widgetWindow.show_all();
  assert(idleDock.buttonFor(app.id)&&!idleDock.buttonFor(app.id).get_style_context().has_class("el-running"),"Pinned closed application still appears running");
  pins=[];saveDesktopPreferences({pins,primary:before.name});idleDock.update();
  assert(!idleDock.buttonFor(app.id)&&loadDesktopPreferences().pins.length===0,"Unpin did not persist or remove the idle group");
  widgetWindow.destroy();widgetWindow=null;
  await swayCommand("exec xterm -class ELTestXTerm -title EL-XWayland -e /usr/bin/sleep 120");
  state=await wait(s=>s.windows.some(w=>w.wmClass==="ELTestXTerm"),"XWayland window was not tracked");
  const legacy=state.windows.find(w=>w.wmClass==="ELTestXTerm");
  await manager.action(legacy.id,"focus");
  await wait(s=>s.windows.some(w=>w.id===legacy.id&&w.focused),"XWayland focus failed");
  await manager.action(legacy.id,"close");
  await wait(s=>!s.windows.some(w=>w.id===legacy.id),"XWayland close did not update state");
  print("EL_WINDOW_MANAGEMENT_PASS");
}
let passed=false;
main().then(()=>{passed=true;Gtk.main_quit();}).catch(error=>{printerr(String(error)+"\n"+error.stack);Gtk.main_quit();});
Gtk.main();
widgetWindow?.destroy();
manager.stop();
for(const child of children){try{if(child.get_identifier())child.force_exit();}catch{}}
if(!passed)throw Error("Window management integration failed");
