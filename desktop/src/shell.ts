/* SPDX-License-Identifier: Apache-2.0 */
/* Native GTK3 / GJS shell, not a browser or Electron window. */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import GdkPixbuf from "gi://GdkPixbuf?version=2.0";
import GLib from "gi://GLib";
import Gio from "gi://Gio";
import LayerShell from "gi://GtkLayerShell?version=0.1";
import {elI} from "./tokens.js";
import {createServicePage, servicePages} from "./settings.js";
import {createIntelligenceView} from "./intelligence-view.js";
import {createTaskManager,createDeviceManager} from "./system-apps.js";
import {createPerformanceView} from "./performance-view.js";
import {createQuickSettings} from "./quick-settings.js";
import {createUpdateManager} from "./update-manager.js";
import {createKeyboardPage,installShortcutService} from "./keyboard.js";
import {setAppButtonIcon,setAppWindowIcon,loadAppIcon} from "./app-icons.js";
import {createWindowManager} from "./sway-shortcuts.js";
import {createWindowTaskbar,createWorkspaceOverview} from "./window-ui.js";
import {createDisplayPage} from "./display-settings.js";
import {defaultPins,installedApplications,loadDesktopPreferences,saveDesktopPreferences} from "./native-applications.js";
import type {LaunchApplication} from "./application-registry.js";

declare const ARGV: string[];
declare function print(message: string): void;
type App = "ai" | "engine" | "monitor" | "settings";
const flags = new Set(ARGV);
const preview = flags.has("--preview");
const smoke = flags.has("--smoke");
const guestSmoke = flags.has("--guest-smoke");
const settingsCapture = flags.has("--settings-capture");
if (ARGV.some(x => x !== "--preview" && x !== "--smoke" && x !== "--guest-smoke" && x !== "--settings-capture") ||
    (guestSmoke && (preview || smoke)) || (settingsCapture && (!preview || smoke || guestSmoke)))
  throw new Error("Unknown or incompatible desktop option");
Gtk.init(null);
if (!preview && !LayerShell.is_supported()) throw new Error("A layer-shell Wayland compositor is required. Use --preview for a regular GTK window.");
const root = GLib.getenv("EL_OS_ROOT");
const node = GLib.find_program_in_path("node");
if (!root || !node) throw new Error("Launch via scripts/run-desktop.sh with Node.js 24.");
const colors = elI.colors;
const manager=preview?null:createWindowManager();
let preferences=smoke||guestSmoke||settingsCapture?{pins:[...defaultPins],primary:null as string|null}:loadDesktopPreferences();
function desktopError(error:unknown){
  const dialog=new Gtk.MessageDialog({message_type:Gtk.MessageType.ERROR,buttons:Gtk.ButtonsType.CLOSE,text:"Desktop operation failed",secondary_text:String(error).slice(0,240)});
  dialog.connect("response",()=>dialog.destroy());dialog.show_all();
}
// One shared branding asset: the exact README SVG, never a second drawing.
const wallpaper = root+"/assets/branding/banner.svg";
const wallpaperUri = Gio.File.new_for_path(wallpaper).get_uri();
let wallpaperReady = false;
let wallpaperProcess: any = null;
let shuttingDown = false;
try {
  const pixbuf = GdkPixbuf.Pixbuf.new_from_file(wallpaper);
  wallpaperReady = pixbuf.get_width() > 0 && pixbuf.get_height() > 0;
} catch (error) { print("EL wallpaper unavailable: "+String(error)); }
if (!preview) {
  const swaybg = GLib.find_program_in_path("swaybg");
  if (swaybg && wallpaperReady) {
    try {
      wallpaperProcess = Gio.Subprocess.new([swaybg,"-i",wallpaper,"-m","fit","-c",colors.canvas],Gio.SubprocessFlags.NONE);
      const child = wallpaperProcess;
      child.wait_async(null,(_child: unknown,result: unknown) => {
        try { child.wait_finish(result); } catch { /* compositor shutdown */ }
        wallpaperProcess = null;
        wallpaperReady = false;
        if (!shuttingDown) print("EL wallpaper process exited");
      });
    } catch (error) { wallpaperReady=false; print("EL wallpaper launch failed: "+String(error)); }
  } else wallpaperReady=false;
}
const style = new Gtk.CssProvider();
style.load_from_data(`
window { background-color: ${colors.canvas}; color: ${colors.text}; }
window.el-layer { background-color: transparent; }
.el-card { background-color: ${colors.surface}; color: ${colors.text}; border: 1px solid #454545; border-radius: ${elI.radius.window}px; padding: 14px; }
.el-taskbar { background-color: ${colors.surface}; color: ${colors.text}; border-top: 1px solid #454545; padding: 7px 12px; }
.el-taskbar button { padding: 6px 10px; border-radius: 9px; border: 1px solid transparent; background-color: transparent; }
.el-taskbar button:hover { background-color: #393939; }
.el-taskbar button.el-start { background-color: #414141; font-weight: bold; }
.el-taskbar button.el-running { background-color: #363636; border-bottom: 2px solid #B8B8B8; }
.el-taskbar button.el-focused { background-color: #4a4a4a; border-bottom: 2px solid #f1f1f1; }
.el-taskbar button:focus { border-color: #dedede; }
.el-taskbar viewport, .el-taskbar scrolledwindow { background-color: transparent; }
menu, menuitem { background-color: ${colors.surface}; color: ${colors.text}; }
menuitem:hover, menuitem:focus { background-color: #434343; color: ${colors.text}; }
menuitem label { color: ${colors.text}; }
.el-wallpaper { background-color: ${colors.canvas}; ${wallpaperReady ? 'background-image: url("'+wallpaperUri+'"); background-repeat: no-repeat; background-position: center; background-size: contain;' : ""} }
.el-heading { font-size: 25px; font-weight: bold; }
.el-muted { color: ${colors.muted}; }
.el-shortcut-window label, .el-keyboard label { color: ${colors.text}; }
.el-shortcut-window entry, .el-shortcut-window list, .el-shortcut-window viewport, .el-keyboard viewport {
  background-color: ${colors.surface}; color: ${colors.text};
}
.el-shortcut-window entry:focus { border-color: #b8b8b8; box-shadow: none; }
.el-shortcut-window row { padding: 8px 10px; }
.el-shortcut-window row:selected, .el-shortcut-window row:hover { background-color: #434343; color: ${colors.text}; }
.el-settings-sidebar, .el-settings-sidebar scrolledwindow, .el-settings-sidebar viewport, .el-settings-sidebar list {
  background-color: ${colors.surface}; color: ${colors.text};
}
.el-settings-sidebar list row {
  background-color: ${colors.surface}; color: ${colors.text};
  border: 1px solid transparent; border-radius: 8px; padding: 6px 9px;
}
.el-settings-sidebar list row label { color: ${colors.text}; }
.el-settings-sidebar list row:hover { background-color: #3a3a3a; color: ${colors.text}; }
.el-settings-sidebar list row:selected, .el-settings-sidebar list row:selected:hover {
  background-color: #4a4a4a; color: #ffffff; border-color: #c3c3c3;
}
.el-settings-sidebar list row:selected label { color: #ffffff; font-weight: bold; }
.el-settings-sidebar list row:focus { border-color: #f1f1f1; }
button { background-image: none; background-color: ${colors.raised}; color: ${colors.text}; border: 1px solid #4c4c4c; border-radius: ${elI.radius.control}px; padding: 8px 14px; transition: background-color ${elI.motion.fastMs}ms ease-out; }
button:hover { background-color: #454545; }
button:focus { border-color: #dedede; }
#intelligence-endpoint, #intelligence-token, #intelligence-composer, #intelligence-transcript text, #intelligence-inventory text {
  background-color: ${colors.canvas}; color: ${colors.text};
}
`);
Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(),style,Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
const titles: Record<App,string> = {ai:"EL AI",engine:"EL Engine",monitor:"System Monitor",settings:"Settings"};
const windows = new Map<App,any>();
const stacks: any[] = [];
const buttons = new Map<App,any>();
let reduceMotion = !Gtk.Settings.get_default().gtk_enable_animations;
let metricsOk = false;
const settingsSmokePages=new Set<string>();
let settingsSidebar:any=null;
let monitorBusy = false;
let monitorLabel: any = null;
let timer = 0;
function box(vertical = false, spacing = 10) {
  return new Gtk.Box({orientation: vertical ? Gtk.Orientation.VERTICAL : Gtk.Orientation.HORIZONTAL, spacing});
}
function label(text: string, css = "") {
  const item = new Gtk.Label({label:text,xalign:0,wrap:true});
  if (css) item.get_style_context().add_class(css);
  return item;
}
function button(text: string, action: () => void) {
  const item = new Gtk.Button({label:text});
  item.connect("clicked",action);
  return item;
}
function card(heading: string, body: string) {
  const item = box(true,8);
  item.get_style_context().add_class("el-card");
  item.pack_start(label(heading),false,false,0);
  item.pack_start(label(body,"el-muted"),false,false,0);
  return item;
}
function refreshMetrics() {
  if (!monitorLabel || monitorBusy) return;
  monitorBusy = true;
  const target = monitorLabel;
  try {
    const child = Gio.Subprocess.new([node,(GLib.getenv("EL_OS_RUNTIME_CLI") || root+"/runtime/src/cli.ts"),"system.snapshot"],Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    child.communicate_utf8_async(null,null,(_child: unknown,result: unknown) => {
      monitorBusy = false;
      try {
        const [,stdout] = child.communicate_utf8_finish(result);
        if (!child.get_successful()) throw new Error("runtime unavailable");
        const value = JSON.parse(stdout);
        if (value.version !== 1 || !Number.isSafeInteger(value.cpuOnline) || value.cpuOnline < 1 ||
            !Number.isSafeInteger(value.memoryTotalBytes) || value.memoryTotalBytes < 1 ||
            !Number.isSafeInteger(value.memoryFreeBytes) || value.memoryFreeBytes < 0 ||
            value.memoryFreeBytes > value.memoryTotalBytes || !Number.isSafeInteger(value.uptimeSeconds) ||
            value.uptimeSeconds < 0 || !Number.isSafeInteger(value.load1Milli) || value.load1Milli < 0)
          throw new Error("invalid system metrics");
        const gib = (bytes: number) => (bytes / 1073741824).toFixed(2) + " GiB";
        if (monitorLabel === target) {
          target.set_text("Logical CPUs: " + value.cpuOnline + "\nRAM total: " + gib(value.memoryTotalBytes) +
            "\nRAM free: " + gib(value.memoryFreeBytes) + "\nUptime: " + Math.floor(value.uptimeSeconds/60) +
            " min\n1-minute load average: " + (value.load1Milli/1000).toFixed(2));
          metricsOk = true;
        }
      } catch {
        if (monitorLabel === target) target.set_text("EL Runtime unavailable. Start it in a separate terminal and refresh.");
      }
    });
  } catch {
    monitorBusy = false;
    if (monitorLabel === target) target.set_text("EL Runtime unavailable.");
  }
}
function syncAppButton(id: App) {
  const item = buttons.get(id);
  if (!item) return;
  const context = item.get_style_context();
  const win = windows.get(id);
  if (win) context.add_class("el-running"); else context.remove_class("el-running");
  if (win?.is_active) context.add_class("el-focused"); else context.remove_class("el-focused");
  item.set_tooltip_text(titles[id]+(win ? " — Open" : " — Launch"));
}
function focusExisting(window:any){
  window.present();
  if(manager)void manager.refresh().then(state=>{
    const target=state.windows.find(item=>item.pid===Gio.Credentials.new().get_unix_pid()&&item.title===window.get_title());
    if(target)return manager.action(target.id,"focus");
  }).catch(desktopError);
}
function focusExternal(appId:string){
  if(manager)void manager.refresh().then(state=>{
    const target=state.windows.find(item=>item.appId===appId);
    if(target)return manager.action(target.id,"focus");
  }).catch(desktopError);
}
function openApp(id: App) {
  const existing = windows.get(id);
  if (existing) {
    focusExisting(existing);
    return;
  }
  const win = new Gtk.Window({title:titles[id]+" — EL-OS",default_width:id==="settings"?760:540,default_height:id==="settings"?520:id==="ai"?500:id==="monitor"?500:350});
  setAppWindowIcon(win,root,id);
  const content = box(true,14);
  content.set_border_width(22);
  content.pack_start(label(titles[id],"el-heading"),false,false,0);
  content.pack_start(label("EL-OS / Genesis","el-muted"),false,false,0);
  if (id === "ai" || id === "engine") {
    content.pack_start(createIntelligenceView(id),true,true,0);
  } else if (id === "monitor") {
    monitorLabel = label("Connecting to EL Runtime…","el-muted");
    const panel = box(true,12);
    panel.get_style_context().add_class("el-card");
    panel.pack_start(monitorLabel,false,false,0);
    panel.pack_start(button("Refresh",refreshMetrics),false,false,0);
    content.pack_start(createPerformanceView().body,false,false,0);
    content.pack_start(panel,false,false,0);
    refreshMetrics();
  } else {
    const stack = new Gtk.Stack({transition_type:Gtk.StackTransitionType.CROSSFADE,
      transition_duration:reduceMotion ? 0 : elI.motion.normalMs});
    stacks.push(stack);
    const appearance = box(true);
    appearance.pack_start(card("EL-I / Monochrome","Opaque gray fallback active. Native compositor blur has not been validated."),false,false,0);
    const motion = new Gtk.CheckButton({label:"Reduce motion",active:reduceMotion});
    motion.connect("toggled",() => {
      reduceMotion = motion.get_active();
      Gtk.Settings.get_default().gtk_enable_animations = !reduceMotion;
      for (const s of stacks) s.set_transition_duration(reduceMotion ? 0 : elI.motion.normalMs);
    });
    appearance.pack_start(motion,false,false,0);
    stack.add_titled(appearance,"appearance","Appearance");
    for (const name of servicePages) {
      const verify=guestSmoke&&["Network","Hardware"].includes(name)?(page:string)=>settingsSmokePages.add(page):undefined;
      stack.add_titled(createServicePage(name,verify),name.toLowerCase(),name);
    }
    stack.add_titled(createKeyboardPage(),"keyboard","Keyboard Shortcuts");
    if(manager)stack.add_titled(createDisplayPage(manager,()=>preferences.primary,selectPrimaryPanel),"displays","Displays");
    stack.add_titled(card("About EL-OS","C + TypeScript · Linux\nDevelopment preview. Settings apply only to this session."),"about","About");
    const switcher = new Gtk.StackSidebar({stack});
    switcher.get_style_context().add_class("el-settings-sidebar");
    settingsSidebar = switcher;
    const split=box(false,12);split.pack_start(switcher,false,false,0);split.pack_start(stack,true,true,0);
    content.pack_start(split,true,true,0);
    win.connect("destroy",() => { const index = stacks.indexOf(stack); if (index >= 0) stacks.splice(index,1); });
  }
  win.add(content);
  windows.set(id,win);
  syncAppButton(id);
  win.connect("notify::is-active",() => syncAppButton(id));
  win.connect("destroy",() => {windows.delete(id); syncAppButton(id); if (id === "monitor") monitorLabel = null;});
  win.show_all();
  win.present();
}
let browserProcess: any=null;
let browserSmokeOk=!guestSmoke;
function launchBrowser(test=false){
  if(browserProcess){focusExternal("el-os-browser");return;}
  const gjs=GLib.find_program_in_path("gjs"), timeout=GLib.find_program_in_path("timeout");
  if(!gjs||!timeout){print("EL Browser unavailable");return;}
  const args=[gjs,"-m",root+"/build/desktop/browser.js",...(test?["--smoke"]:[])];
  try {
    const child=Gio.Subprocess.new(test?[timeout,"55",...args]:args,test?Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_PIPE:Gio.SubprocessFlags.NONE);
    browserProcess=child;
    if(test) child.communicate_utf8_async(null,null,(_child:unknown,result:unknown)=>{
      browserProcess=null;
      try {const [,out,err]=child.communicate_utf8_finish(result);browserSmokeOk=child.get_successful() && String(out).split("\n").includes("EL_BROWSER_WEBKIT_PASS");print(browserSmokeOk?"EL_BROWSER_WEBKIT_PASS":("EL Browser smoke failed: "+String(err).slice(-2000)));}catch(error){print(String(error));}
    });
    else child.wait_async(null,(_child:unknown,result:unknown)=>{try{child.wait_finish(result);}catch{}browserProcess=null;});
  } catch(error){print("EL Browser launch failed: "+String(error));}
}
let filesProcess: any=null;
function launchFiles(){
  if(filesProcess){
    focusExternal("el-os-files");
    return;
  }
  const gjs=GLib.find_program_in_path("gjs");
  if(!gjs){print("EL Files unavailable");return;}
  try{
    const child=Gio.Subprocess.new([gjs,"-m",root+"/build/desktop/files.js"],Gio.SubprocessFlags.NONE);
    filesProcess=child;
    child.wait_async(null,(_child:unknown,result:unknown)=>{try{child.wait_finish(result);}catch{}filesProcess=null;});
  }catch(error){print("EL Files launch failed: "+String(error));}
}
function launchTerminal(){
  const gjs=GLib.find_program_in_path("gjs");
  if(gjs) Gio.Subprocess.new([gjs,"-m",root+"/build/desktop/terminal.js"],Gio.SubprocessFlags.NONE);
}
function launchNotepad(){
  const gjs=GLib.find_program_in_path("gjs");
  if(gjs)try{Gio.Subprocess.new([gjs,"-m",root+"/build/desktop/notepad.js"],Gio.SubprocessFlags.NONE);}catch{print("EL Notepad unavailable");}
}
const systemWindows=new Map<string,any>();
function launchSystemApp(kind:"tasks"|"devices"){
  const existing=systemWindows.get(kind);if(existing){focusExisting(existing);return;}
  const win=new Gtk.Window({title:(kind==="tasks"?"Task Manager":"Device Manager")+" — EL-OS",default_width:800,default_height:540});
  setAppWindowIcon(win,root,kind);
  const body=box(true,12);body.set_border_width(22);
  body.pack_start(label(kind==="tasks"?"Task Manager":"Device Manager","el-heading"),false,false,0);
  const app=kind==="tasks"?createTaskManager([node,GLib.getenv("EL_OS_RUNTIME_CLI")||root+"/runtime/src/cli.ts"]):createDeviceManager();
  body.pack_start(app.body,true,true,0);win.add(body);systemWindows.set(kind,win);
  win.connect("destroy",()=>systemWindows.delete(kind));win.show_all();win.present();void app.refresh();
}
let updateWindow:any=null;
function showUpdateManager(){
  if(updateWindow){focusExisting(updateWindow);return;}
  const win=new Gtk.Window({title:"EL Update Manager — EL-OS",default_width:760,default_height:740});
  setAppWindowIcon(win,root,"updates");
  updateWindow=win;win.connect("destroy",()=>{updateWindow=null;});
  const sc=new Gtk.ScrolledWindow({hexpand:true,vexpand:true});
  const body=box(true,12);body.set_border_width(22);
  body.pack_start(label("EL Update Manager","el-heading"),false,false,0);
  body.pack_start(createUpdateManager(root).body,true,true,0);
  sc.add(body);win.add(sc);win.show_all();win.present();
}
let installerWindow: any=null;
function showInstaller(){
  if(installerWindow){focusExisting(installerWindow);return;}
  const win=new Gtk.Window({title:"Install EL-OS — Installation guide",default_width:760,default_height:580});
  setAppWindowIcon(win,root,"installer");
  installerWindow=win;win.connect("destroy",()=>{installerWindow=null;});
  const body=box(true,12);body.set_border_width(22);
  body.pack_start(label("Install EL-OS","el-heading"),false,false,0);
  body.pack_start(label("Genesis · Experimental full installation","el-muted"),false,false,0);
  const available=GLib.file_test("/run/live/medium/install/gtk/initrd.gz",GLib.FileTest.IS_REGULAR);
  body.pack_start(card("1. Installation media",available?"Graphical installer detected. Restart manually and choose Graphical install from the boot menu.":"Graphical installer media not detected. Build the installer-enabled ISO."),false,false,0);
  body.pack_start(card("2. Review storage","Read-only inventory. Back up all files; erasing a disk destroys its operating systems and data. No drive is selected here."),false,false,0);
  const inventory=new Gtk.TextView({editable:false,cursor_visible:false,monospace:true,wrap_mode:Gtk.WrapMode.WORD_CHAR});
  const scroll=new Gtk.ScrolledWindow({hexpand:true,vexpand:true,min_content_height:140});scroll.add(inventory);body.pack_start(scroll,true,true,0);
  inventory.get_buffer().set_text("Reading disk inventory…",-1);
  try {
    const lsblk=GLib.find_program_in_path("lsblk"), timeout=GLib.find_program_in_path("timeout");
    if(!lsblk||!timeout)throw new Error("Inventory unavailable");
    const child=Gio.Subprocess.new([timeout,"8",lsblk,"--bytes","--output","NAME,SIZE,TYPE,RM,RO,MODEL,FSTYPE,MOUNTPOINTS"],Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_PIPE);
    child.communicate_utf8_async(null,null,(_child:unknown,result:unknown)=>{
      if(installerWindow!==win)return;
      try{const [,out]=child.communicate_utf8_finish(result);inventory.get_buffer().set_text(child.get_successful()?String(out).slice(0,24000):"Inventory unavailable",-1);}
      catch{inventory.get_buffer().set_text("Inventory unavailable",-1);}
    });
  }catch{inventory.get_buffer().set_text("Inventory unavailable",-1);}
  body.pack_start(card("3. Installation steps","The graphical Debian live installer configures language, keyboard, user, partitions and bootloader. Review every disk-write confirmation. Full installation is not verified; test only a disposable VM disk first."),false,false,0);
  const ack=new Gtk.CheckButton({label:"I understand installation can erase data."});
  body.pack_start(ack,false,false,0);
  const next=button("Show next steps",()=>{
    const dialog=new Gtk.MessageDialog({transient_for:win,modal:true,message_type:Gtk.MessageType.INFO,buttons:Gtk.ButtonsType.CLOSE,text:available?"Restart manually and select Graphical install.":"Installer media not detected.",secondary_text:"No disk operation has started. Do not use a physical disk until install and reboot tests pass."});
    dialog.connect("response",()=>dialog.destroy());dialog.show_all();
  });
  next.set_sensitive(false);ack.connect("toggled",()=>next.set_sensitive(ack.get_active()));body.pack_end(next,false,false,0);
  win.add(body);win.show_all();
}
const taskbar = box(false,8);
taskbar.get_style_context().add_class("el-taskbar");
const launcher = new Gtk.Button({label:"EL  ·  Start"});
launcher.get_style_context().add_class("el-start");
launcher.set_tooltip_text("Open application menu");
const ownPid=Gio.Credentials.new().get_unix_pid();
function builtin(id:string,name:string,category:string,launch:()=>void,external=false):LaunchApplication{
  return {id:"el:"+id,name,category,launch,builtin:id,aliases:external?["el-os-"+id]:[],
    ...(external?{}:{nativePid:ownPid,windowTitle:name+" — EL-OS"})};
}
const builtins=[
  ...(["ai","engine","monitor","settings"] as App[]).map(id=>builtin(id,titles[id],"System",()=>openApp(id))),
  builtin("browser","EL Browser","Internet",()=>launchBrowser(),true),
  builtin("files","EL Files","Utility",launchFiles,true),
  builtin("terminal","EL Terminal","Development System",launchTerminal,true),
  {...builtin("notepad","EL Notepad","Utility TextEditor",launchNotepad,true),
    id:"desktop:space.elos.Notepad.desktop",aliases:["space.elos.Notepad"]},
  builtin("tasks","Task Manager","System",()=>launchSystemApp("tasks")),
  builtin("devices","Device Manager","System",()=>launchSystemApp("devices")),
  builtin("updates","EL Update Manager","System",showUpdateManager),
  {...builtin("installer","Install EL-OS","System",showInstaller),windowTitle:"Install EL-OS — Installation guide"},
];
let installed=installedApplications();
const apps=()=>[...builtins,...installed.filter(app=>!builtins.some(builtin=>builtin.id===app.id))];
let overview:any=null;
function showOverview(){
  if(!manager)return;
  if(overview){focusExisting(overview);return;}
  overview=createWorkspaceOverview(manager,desktopError);
  overview.connect("destroy",()=>{overview=null;});
  overview.present();
}
function togglePin(id:string){
  if(!apps().some(app=>app.id===id))throw Error("Application unavailable");
  const pins=preferences.pins.includes(id)?preferences.pins.filter(pin=>pin!==id):[...preferences.pins,id];
  const value={...preferences,pins};
  saveDesktopPreferences(value);preferences=value;dock?.update();
}
const shortcuts=installShortcutService(apps,{files:launchFiles,settings:()=>openApp("settings"),terminal:launchTerminal,
  tasks:()=>launchSystemApp("tasks"),overview:showOverview},
{manager:manager??undefined,register:!preview&&!smoke&&!guestSmoke&&!settingsCapture,root,pin:togglePin});
launcher.connect("clicked",()=>shortcuts.showLauncher(false));
taskbar.pack_start(launcher,false,false,0);
const separator = new Gtk.Separator({orientation:Gtk.Orientation.VERTICAL});
taskbar.pack_start(separator,false,false,2);
const transientTitles=new Set(["EL Workspace Overview — EL-OS","Application Search — EL-OS","Application Launcher — EL-OS",
  "Run — EL-OS","Clipboard History — EL-OS","EL Desktop — Shortcut"]);
const dock=manager?createWindowTaskbar({manager,apps,pins:()=>preferences.pins,togglePin,root,error:desktopError,
  includeWindow:window=>window.pid!==ownPid||!transientTitles.has(window.title)}):null;
if(dock){
  const workspaces=button("Workspaces",showOverview);
  taskbar.pack_start(workspaces,false,false,0);
  taskbar.pack_start(dock.body,true,true,0);
}else{
  for (const id of ["ai","engine","monitor","settings"] as App[]) {
    const item = button(titles[id],() => openApp(id));
    setAppButtonIcon(item,root,id);
    buttons.set(id,item);
    syncAppButton(id);
    taskbar.pack_start(item,false,false,0);
  }
  const browserButton=button("Browser",()=>launchBrowser());
  setAppButtonIcon(browserButton,root,"browser");
  taskbar.pack_start(browserButton,false,false,0);
}
const appMonitor=Gio.AppInfoMonitor.get();
const appMonitorSignal=appMonitor.connect("changed",()=>{installed=installedApplications();dock?.update();});
const clock = new Gtk.Label({label:"",xalign:1});
const quick=createQuickSettings(()=>openApp("settings"));
taskbar.pack_end(clock,false,false,4);
taskbar.pack_end(quick.button,false,false,4);
function updateClock() {
  clock.set_text(GLib.DateTime.new_now_local().format("%H:%M  ·  %d %b"));
  return GLib.SOURCE_CONTINUE;
}
updateClock();
timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,1,updateClock);
const surfaces: any[] = [];
let panelMonitor:any=null;
function monitorFor(name:string|null){
  const outputs=manager?.state?.outputs.filter(output=>output.active)??[];
  const output=outputs.find(output=>output.name===name)??outputs[0];
  const display=Gdk.Display.get_default();
  if(!output)return null;
  for(let i=0;i<display.get_n_monitors();i++){
    const monitor=display.get_monitor(i),geometry=monitor.get_geometry();
    if(geometry.x===output.rect.x&&geometry.y===output.rect.y)return monitor;
  }
  return null;
}
function updatePrimaryPanel(){
  if(!manager||!surfaces.length)return;
  const monitor=monitorFor(preferences.primary);
  if(monitor&&monitor!==panelMonitor){LayerShell.set_monitor(surfaces[0],monitor);panelMonitor=monitor;}
}
function selectPrimaryPanel(name:string){
  if(!manager?.state?.outputs.some(output=>output.active&&output.name===name)||!monitorFor(name))throw Error("Display unavailable");
  const value={...preferences,primary:name};
  saveDesktopPreferences(value);preferences=value;updatePrimaryPanel();
}
if (preview) {
  const win = new Gtk.Window({title:"EL-OS · Native desktop preview",default_width:960,default_height:540});
  const body = box(true,0);
  const canvas = box(true,0);
  canvas.get_style_context().add_class("el-wallpaper");
  body.pack_start(canvas,true,true,0);
  body.pack_end(taskbar,false,false,0);
  win.add(body); win.connect("destroy",() => Gtk.main_quit());
  surfaces.push(win); win.show_all();
} else {
  const win = new Gtk.Window({decorated:false,resizable:false});
  win.get_style_context().add_class("el-layer");
  LayerShell.init_for_window(win);
  LayerShell.set_layer(win,LayerShell.Layer.TOP);
  LayerShell.set_anchor(win,LayerShell.Edge.BOTTOM,true);
  LayerShell.set_anchor(win,LayerShell.Edge.LEFT,true);
  LayerShell.set_anchor(win,LayerShell.Edge.RIGHT,true);
  if (typeof LayerShell.set_keyboard_mode === "function" && LayerShell.KeyboardMode?.ON_DEMAND !== undefined)
    LayerShell.set_keyboard_mode(win,LayerShell.KeyboardMode.ON_DEMAND);
  LayerShell.auto_exclusive_zone_enable(win);
  win.add(taskbar);
  win.connect("destroy",() => Gtk.main_quit());
  surfaces.push(win); win.show_all();
}
const stopPanelUpdates=manager?.subscribe(updatePrimaryPanel);
const display=Gdk.Display.get_default();
const monitorAdded=display.connect("monitor-added",updatePrimaryPanel);
const monitorRemoved=display.connect("monitor-removed",()=>{panelMonitor=null;updatePrimaryPanel();});
function taskbarReady(requireRunning = true) {
  const check=(id:App)=>{
    const b=dock?.buttonFor("el:"+id)??buttons.get(id);
    return b?.get_mapped()&&b.get_image()?.get_mapped()&&b.get_style_context().has_class("el-running")===requireRunning;
  };
  return wallpaperReady && surfaces.length === 1 && taskbar.get_mapped() &&
    launcher.get_mapped() && quick.button.get_mapped() && clock.get_mapped() && taskbar.get_allocated_width() > 400 &&
    (!manager||manager.state!==null)&&loadAppIcon(root,"ai",22)!==null&&
    (["ai","engine","monitor","settings"] as App[]).every(id=>!requireRunning&&!preferences.pins.includes("el:"+id)||check(id));
}
// Observe the normal live session without opening applications or changing settings.
if (!preview && !smoke && !guestSmoke && GLib.getenv("EL_OS_ROOT")==="/opt/el-os") {
  let attempts=0, pending=false, checked=false;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT,1000,()=>{
    if (++attempts>90 || checked) return GLib.SOURCE_REMOVE;
    if (!pending && windows.size===0 && !browserProcess && taskbarReady(false)) {
      pending=true;
      try {
        const child=Gio.Subprocess.new([node,root+"/runtime/src/cli.js","system.snapshot"],Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_PIPE);
        child.communicate_utf8_async(null,null,(_child:unknown,result:unknown)=>{
          pending=false;
          try {
            const [,out]=child.communicate_utf8_finish(result);
            const v=JSON.parse(out);
            if(child.get_successful() && v.version===1 && Number.isSafeInteger(v.cpuOnline) && v.cpuOnline>0 &&
               Number.isSafeInteger(v.memoryTotalBytes) && v.memoryTotalBytes>0 &&
               Number.isSafeInteger(v.memoryFreeBytes) && v.memoryFreeBytes>=0 && v.memoryFreeBytes<=v.memoryTotalBytes &&
               windows.size===0 && !browserProcess && taskbarReady(false)){
              checked=true;print("EL_OS_IDLE_DESKTOP_READY");
            }
          } catch { /* retry startup readiness */ }
        });
      } catch {pending=false;}
    }
    return GLib.SOURCE_CONTINUE;
  });
}
// Test-only native GTK capture: no host services, network or disk mutation.
let settingsCapturePassed = false;
if (settingsCapture) {
  function descendants(widget:any, klass:any):any[] {
    const result:any[] = widget instanceof klass ? [widget] : [];
    if (typeof widget.get_children === "function")
      for (const child of widget.get_children()) result.push(...descendants(child, klass));
    return result;
  }
  function luminance(color:any) {
    const linear = (v:number) => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
    return .2126*linear(color.red) + .7152*linear(color.green) + .0722*linear(color.blue);
  }
  GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
    openApp("settings");
    return GLib.SOURCE_REMOVE;
  });
  let attempts = 0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
    const win = windows.get("settings");
    // Wait for native layout and paint, then inspect the real widget states.
    if (++attempts < 3 || !win?.get_mapped()) {
      if (attempts < 40) return GLib.SOURCE_CONTINUE;
      print("Settings capture timed out"); Gtk.main_quit(); return GLib.SOURCE_REMOVE;
    }
    try {
      const rows = descendants(settingsSidebar, Gtk.ListBoxRow);
      if (rows.length < 11 || !rows.some(row => row.is_selected()) || !rows.some(row => !row.is_selected()))
        throw Error("Settings navigation rows or selection missing");
      for (const row of rows) {
        const text = descendants(row, Gtk.Label).find(label => label.get_text().trim());
        if (!text) throw Error("Settings navigation label missing");
        const foreground = text.get_style_context().get_color(text.get_state_flags());
        const background = row.get_style_context().get_background_color(row.get_state_flags());
        if (background.alpha < .99 || foreground.alpha < .99) throw Error("Navigation colors are not opaque");
        const a = luminance(foreground), b = luminance(background);
        const contrast = (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        if (contrast < 4.5) throw Error("Low contrast in "+text.get_text()+": "+contrast.toFixed(2));
        print("Settings contrast "+text.get_text()+": "+contrast.toFixed(2)+":1");
      }
      const pixbuf=Gdk.pixbuf_get_from_window(win.get_window(),0,0,win.get_allocated_width(),win.get_allocated_height());
      if(!pixbuf) throw Error("Could not capture native Settings pixels");
      pixbuf.savev(root+"/build/settings-native.png","png",[],[]);
      settingsCapturePassed = true;
      print("EL_SETTINGS_CONTRAST_CAPTURE_PASS");
    } catch (error) { print("Settings capture failed: "+String(error)); }
    Gtk.main_quit();
    return GLib.SOURCE_REMOVE;
  });
}
let smokePassed = false;
if (smoke) {
  GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,() => {
    for (const id of ["ai","engine","monitor","settings"] as App[]) openApp(id);
    if (windows.size !== 4 || surfaces.length !== 1) throw new Error("Desktop widgets missing");
    // Re-click a pinned app: no duplicate window. Closing clears the indicator.
    const first = windows.get("ai");
    openApp("ai");
    if (windows.get("ai") !== first) throw new Error("Duplicate taskbar window");
    first.destroy();
    if (preview&&buttons.get("ai").get_style_context().has_class("el-running")) throw new Error("Stale taskbar indicator");
    openApp("ai");
    return GLib.SOURCE_REMOVE;
  });
  let ticks = 0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT,100,() => {
    if (metricsOk && windows.size === 4 && taskbarReady() && ticks >= 10) {
      smokePassed = true; Gtk.main_quit(); return GLib.SOURCE_REMOVE;
    }
    if (++ticks >= 100) {
      print("Desktop smoke diagnostics: "+JSON.stringify({metricsOk,windows:windows.size,wallpaperReady,
        ownPid,compositorError:manager?.lastError,tracked:manager?.state?.windows.map(w=>({title:w.title,pid:w.pid,appId:w.appId})),
        pinned:defaultPins.map(id=>({id,mapped:dock?.buttonFor(id)?.get_mapped(),running:dock?.buttonFor(id)?.get_style_context().has_class("el-running")}))}));
      Gtk.main_quit(); return GLib.SOURCE_REMOVE;
    }
    return GLib.SOURCE_CONTINUE;
  });
}
// Internal ISO test: leave the actual mapped windows on-screen for QMP.
if (guestSmoke) {
  launchBrowser(true);
  const swaymsg = GLib.find_program_in_path("swaymsg");
  const timeout = GLib.find_program_in_path("timeout");
  if (!swaymsg || !timeout) throw new Error("Sway guest inspection unavailable");
  function query(kind: string) {
    const child = Gio.Subprocess.new([timeout,"3",swaymsg,"-r","-t",kind],
      Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    const [,stdout] = child.communicate_utf8(null,null);
    if (!child.get_successful()) throw new Error("Sway query failed");
    return JSON.parse(stdout);
  }
  function collect(node: any, result: Set<string>) {
    if (typeof node.name === "string" && node.rect?.width > 0 && node.rect?.height > 0)
      result.add(node.name);
    for (const child of [...(node.nodes || []), ...(node.floating_nodes || [])]) collect(child,result);
  }
  GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,() => {
    for (const id of ["ai","engine","monitor","settings"] as App[]) openApp(id);
    return GLib.SOURCE_REMOVE;
  });
  let attempts = 0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT,500,() => {
    try {
      if (browserSmokeOk && settingsSmokePages.has("Network") && settingsSmokePages.has("Hardware") && metricsOk && windows.size === 4 && taskbarReady() &&
          [...windows.values(),...surfaces].every(w => w.get_mapped())) {
        const names = new Set<string>();
        collect(query("get_tree"),names);
        const outputs = query("get_outputs");
        if (outputs.some((o: any) => o.active && o.current_mode?.width > 0 && o.current_mode?.height > 0) &&
            Object.values(titles).every(t => names.has(t+" — EL-OS"))) {
          print("EL_SETTINGS_INVENTORY_PASS");
          print("EL_OS_TASKBAR_WALLPAPER_READY");
          print("EL_OS_DESKTOP_GUEST_PASS");
          return GLib.SOURCE_REMOVE;
        }
      }
    } catch { /* retry transient compositor state */ }
    if (++attempts >= 150) {
      print("EL_OS_DESKTOP_GUEST_FAILED");
      Gtk.main_quit();
      return GLib.SOURCE_REMOVE;
    }
    return GLib.SOURCE_CONTINUE;
  });
}
Gtk.main();
shortcuts();
stopPanelUpdates?.();
manager?.stop();
display.disconnect(monitorAdded);display.disconnect(monitorRemoved);
appMonitor.disconnect(appMonitorSignal);
shuttingDown = true;
if (wallpaperProcess) wallpaperProcess.force_exit();
if (browserProcess) browserProcess.force_exit();
if (filesProcess) filesProcess.force_exit();
if (timer) GLib.source_remove(timer);
if (settingsCapture && !settingsCapturePassed) throw Error("Settings contrast capture failed");
if (smoke) {
  if (!smokePassed) throw new Error("Desktop smoke test failed");
  print("EL Desktop smoke passed: native windows, bottom taskbar, wallpaper asset and live IPC metrics ("+(preview ? "X11 preview" : "Wayland layer shell")+")");
}
