/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import GLib from "gi://GLib";
import Gio from "gi://Gio";
import Soup from "gi://Soup?version=3.0";
import {RELEASES_API,parseReleaseList,compare,parseAptPlan} from "./update-protocol.js";
type Fetch=(cancel:any)=>Promise<string>;
type Plan=()=>Promise<string>;
type Launch=(action:"refresh"|"upgrade")=>void;
function textFile(path:string){
  const [ok,bytes]=GLib.file_get_contents(path);
  if(!ok||bytes.length>4096)throw Error("Version unavailable");
  return new TextDecoder("utf-8",{fatal:true}).decode(bytes);
}
export function installedVersion(root:string){
  try{
    const source=root==="/opt/el-os"?"/etc/el-os-release":root+"/distribution/live/overlay/etc/el-os-release";
    const m=textFile(source).match(/^VERSION=(\d+\.\d+\.\d+(?:-dev)?)$/m);
    return m?m[1]:null;
  }catch{return null;}
}
export function installedMode(root:string){
  try{
    if(root!=="/opt/el-os"||!GLib.file_test("/etc/el-os-release",GLib.FileTest.IS_REGULAR))return false;
    return !textFile("/proc/cmdline").split(/\s+/).includes("boot=live")&&!GLib.file_test("/run/live/medium",GLib.FileTest.IS_DIR);
  }catch{return false;}
}
function send(session:any,message:any,cancel:any):Promise<any>{
  return new Promise((resolve,reject)=>session.send_async(message,GLib.PRIORITY_DEFAULT,cancel,(_s:unknown,r:any)=>{try{resolve(session.send_finish(r));}catch(e){reject(e);}}));
}
function read(stream:any,cancel:any):Promise<Uint8Array>{
  return new Promise((resolve,reject)=>stream.read_bytes_async(4096,GLib.PRIORITY_DEFAULT,cancel,(_s:unknown,r:any)=>{try{resolve(stream.read_bytes_finish(r).get_data()??new Uint8Array());}catch(e){reject(e);}}));
}
export async function fetchReleases(cancel:any,ciAuthorization?:string){
  const session=new Soup.Session({timeout:10,idle_timeout:10});
  const message=Soup.Message.new("GET",RELEASES_API);
  message.add_flags(Soup.MessageFlags.NO_REDIRECT|Soup.MessageFlags.DO_NOT_USE_AUTH_CACHE);
  message.get_request_headers().replace("Accept","application/vnd.github+json");
  message.get_request_headers().replace("User-Agent","EL-OS-Update-Manager");
  // Only the explicit CI probe passes a temporary read-only credential. Normal
  // application callers never read a token or attach authentication.
  if(ciAuthorization){if(!/^[A-Za-z0-9_]{16,256}$/.test(ciAuthorization))throw Error("Invalid CI credential");message.get_request_headers().replace("Authorization","Bearer "+ciAuthorization);}
  let stream:any=null,timedOut=false;
  const deadline=GLib.timeout_add(GLib.PRIORITY_DEFAULT,15000,()=>{timedOut=true;cancel.cancel();return GLib.SOURCE_REMOVE;});
  try{
    stream=await send(session,message,cancel);
    const http=message.get_status();
    if(http===403||http===429)throw Error("Release service rate limited");
    if(http!==200)throw Error("Release service unavailable");
    const buffer=new Uint8Array(262144);
    let offset=0;
    for(;;){const chunk=await read(stream,cancel);if(!chunk.length)break;if(offset+chunk.length>buffer.length)throw Error("Response too large");buffer.set(chunk,offset);offset+=chunk.length;}
    return new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0,offset));
  }catch(e){if(timedOut)throw Error("Release check timed out");throw e;}
  finally{
    if(GLib.MainContext.default().find_source_by_id(deadline))GLib.source_remove(deadline);
    if(stream)try{stream.close(null);}catch{}
    session.abort();
  }
}
function aptPlan():Promise<string>{
  return new Promise((resolve,reject)=>{
    try{
      const launcher=new Gio.SubprocessLauncher({flags:Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_PIPE});
      launcher.setenv("LC_ALL","C",true);
      const child=launcher.spawnv(["/usr/bin/timeout","20","/usr/bin/apt-get","-s","--no-remove","upgrade"]);
      child.communicate_utf8_async(null,null,(_c:unknown,r:any)=>{try{const [,out]=child.communicate_utf8_finish(r);if(!child.get_successful()||String(out).length>262144)throw Error("APT simulation unavailable");resolve(String(out));}catch(e){reject(e);}});
    }catch(e){reject(e);}
  });
}
function launchApt(action:"refresh"|"upgrade"){
  // The terminal displays the actual APT plan and asks for confirmation.
  // pkexec separately authenticates the administrator. No -y or arbitrary args.
  Gio.Subprocess.new(["/usr/bin/foot","/usr/bin/pkexec","/usr/local/bin/el-update-apt",action],Gio.SubprocessFlags.NONE);
}
export function createUpdateManager(root:string,options:{fetch?:Fetch;plan?:Plan;launch?:Launch;current?:string|null;installed?:boolean}={}){
  const body=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:12});
  const label=(text:string)=>new Gtk.Label({label:text,xalign:0,wrap:true,selectable:true});
  const current=options.current===undefined?installedVersion(root):options.current;
  const installed=options.installed??installedMode(root);
  const versionLabel=label("Installed EL-OS: "+(current??"Unknown"));
  const status=label("No network requests until Check for releases is selected.");
  const aptStatus=label(installed?"APT cache not inspected.":"Live/development session: package changes disabled.");
  const notes=new Gtk.TextView({editable:false,cursor_visible:false,wrap_mode:Gtk.WrapMode.WORD_CHAR});
  const scroll=new Gtk.ScrolledWindow({vexpand:true,hexpand:true,min_content_height:130});scroll.add(notes);
  const check=new Gtk.Button({label:"Check for EL-OS releases"});
  const stop=new Gtk.Button({label:"Cancel check",sensitive:false});
  const auto=new Gtk.CheckButton({label:"Check automatically every 30 minutes while this window is open"});
  const lastChecked=label("Last successful check: not yet checked.");
  const copy=new Gtk.Button({label:"Copy release page link",sensitive:false});
  const sum=new Gtk.Button({label:"Copy SHA-256 manifest link",sensitive:false});
  const inspect=new Gtk.Button({label:"Inspect Debian package updates"});
  const refresh=new Gtk.Button({label:"Refresh Debian indexes (administrator)",sensitive:installed});
  const upgrade=new Gtk.Button({label:"Review and apply Debian updates (administrator)",sensitive:false});
  let selected:ReturnType<typeof parseReleaseList>[number]|null=null,alive=true,busy=false,aptBusy=false,eligible=false,cancel:any=null,autoTimer=0,userCancelled=false;
  async function checkReleases(){
    if(busy||!alive)return;
    busy=true;selected=null;copy.set_sensitive(false);sum.set_sensitive(false);check.set_sensitive(false);stop.set_sensitive(true);notes.get_buffer().set_text("",-1);
    userCancelled=false;cancel=new Gio.Cancellable();status.set_text("Checking published GitHub releases…");
    try{
      const releases=parseReleaseList(await (options.fetch??fetchReleases)(cancel));
      if(!alive||cancel.is_cancelled())return;
      lastChecked.set_text("Last successful check: "+GLib.DateTime.new_now_local().format("%Y-%m-%d %H:%M:%S %Z"));
      selected=releases[0]??null;
      if(!selected){status.set_text("No matching published ISO release found.");return;}
      const relation=current?compare(selected.version,current):null;
      status.set_text((relation===null?"Latest published release: ":relation>0?"Newer release available: ":relation===0?"Current release: ":"Development build is newer than published release: ")+"v"+selected.version+(selected.prerelease?" · pre-release":"")+" · "+GLib.format_size(selected.size));
      notes.get_buffer().set_text(selected.notes,-1);copy.set_sensitive(true);sum.set_sensitive(true);
    }catch(e){if(alive)status.set_text(userCancelled?"Check cancelled.":String(e).includes("timed out")?"Release check timed out. No update status inferred.":String(e).includes("rate limited")?"GitHub rate limited this check. Try again later.":"Release check failed. No update status inferred.");}
    finally{if(alive){if(userCancelled)status.set_text("Check cancelled.");check.set_sensitive(true);stop.set_sensitive(false);}busy=false;cancel=null;}
  }
  async function inspectPackages(){
    if(aptBusy||!alive)return;aptBusy=true;eligible=false;inspect.set_sensitive(false);upgrade.set_sensitive(false);aptStatus.set_text("Reading local APT cache (simulation only)…");
    try{
      const result=parseAptPlan(await (options.plan??aptPlan)());
      if(!alive)return;
      eligible=installed&&result.upgraded+result.newlyInstalled>0;
      aptStatus.set_text(result.upgraded+" upgrades · "+result.newlyInstalled+" new dependencies · "+result.held+" held · no removals. Refresh indexes for current results.");
    }catch{if(alive)aptStatus.set_text("APT plan unavailable or unsafe. No changes made.");}
    finally{aptBusy=false;if(alive){inspect.set_sensitive(true);upgrade.set_sensitive(eligible);}}
  }
  function confirm(action:"refresh"|"upgrade"){
    if(!installed||(action==="upgrade"&&!eligible))return;
    const parent=body.get_toplevel();
    const dialog=new Gtk.MessageDialog({transient_for:parent,modal:true,message_type:Gtk.MessageType.WARNING,buttons:Gtk.ButtonsType.OK_CANCEL,text:action==="refresh"?"Refresh signed Debian package indexes?":"Open administrator terminal to review Debian upgrades?",secondary_text:"This changes installed packages, including EL desktop packages if an administrator enrolled the signed channel. Back up important files. APT authenticates archives; review the plan. Log out and back in after an EL desktop upgrade. No automatic restart."});
    dialog.connect("response",(_d:unknown,response:number)=>{
      dialog.destroy();if(response!==Gtk.ResponseType.OK||!alive)return;
      try{(options.launch??launchApt)(action);eligible=false;upgrade.set_sensitive(false);aptStatus.set_text("Administrator terminal opened. Review its output; recheck packages after completion.");}
      catch{aptStatus.set_text("Could not open administrator terminal.");}
    });dialog.show_all();
  }
  check.connect("clicked",()=>{void checkReleases();});stop.connect("clicked",()=>{userCancelled=true;cancel?.cancel();});
  function stopAutomatic(){if(autoTimer){GLib.source_remove(autoTimer);autoTimer=0;}}
  auto.connect("toggled",()=>{
    stopAutomatic();if(!auto.get_active()||!alive)return;
    void checkReleases();
    autoTimer=GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,1800,()=>{void checkReleases();return GLib.SOURCE_CONTINUE;});
  });
  function clipboard(value:string){Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).set_text(value,-1);}
  copy.connect("clicked",()=>{if(selected)clipboard(selected.link);});sum.connect("clicked",()=>{if(selected)clipboard(selected.checksum);});
  inspect.connect("clicked",()=>{void inspectPackages();});refresh.connect("clicked",()=>confirm("refresh"));upgrade.connect("clicked",()=>confirm("upgrade"));
  for(const w of [versionLabel,label("EL-OS releases · online"),status,lastChecked,check,stop,auto,scroll,copy,sum,label("ISO releases are separate from signed EL desktop packages. Package-channel enrollment is a one-time administrator operation. Do not install arbitrary release assets."),label("Debian & enrolled EL desktop packages"),aptStatus,inspect,refresh,upgrade])body.pack_start(w,w===scroll,w===scroll,0);
  body.connect("destroy",()=>{alive=false;stopAutomatic();cancel?.cancel();});
  return {body,checkReleases,inspectPackages,status,aptStatus,check,stop,auto,lastChecked,copy,sum,inspect,refresh,upgrade};
}
