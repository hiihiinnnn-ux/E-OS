/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import GLib from "gi://GLib";
import {createQuickSettings,parseQuickState} from "../build/desktop/quick-settings.js";
Gtk.init(null);
function eq(a,b){if(a!==b)throw Error("Expected "+b+", got "+a);}
const ok=text=>({ok:true,text});
const missing={ok:false,text:"enabled"};
const state=parseQuickState([ok("enabled"),ok("Controller A\n\tPowered: yes"),ok("Volume: 0.35 [MUTED]"),ok("  battery\n    present: yes\n    percentage: 76%"),ok("connected")]);
eq(state.wifi,true);eq(state.bluetooth,true);eq(state.volume,35);eq(state.muted,true);eq(state.battery,76);eq(state.network,"connected");
const unknown=parseQuickState([missing,ok("No default controller available"),ok("Volume: NaN"),ok("  battery\n    present: no\n    percentage: 100%"),ok("unexpected")]);
eq(unknown.wifi,null);eq(unknown.bluetooth,null);eq(unknown.volume,null);eq(unknown.muted,null);eq(unknown.battery,null);eq(unknown.network,"Unavailable");
let wireless=true,deny=false,available=true,volume=0.35,muted=true,calls=[],writes=0,opened=false;
async function runner(argv){
  calls.push(argv.join(" "));
  if(argv[0]==="nmcli"&&argv[1]==="-t"&&argv[3]==="WIFI")return available?ok(wireless?"enabled":"disabled"):missing;
  if(argv[0]==="nmcli"&&argv[1]==="-t")return ok("connected");
  if(argv[0]==="bluetoothctl"&&argv[1]==="show")return missing;
  if(argv[0]==="upower")return ok("  battery\n    present: yes\n    percentage: 76%");
  if(argv[0]==="wpctl"&&argv[1]==="get-volume")return ok("Volume: "+volume+(muted?" [MUTED]":""));
  writes++;
  if(deny)return missing;
  if(argv[0]==="nmcli")wireless=argv[3]==="on";
  else if(argv[1]==="set-volume")volume=Number(argv[3]);
  else if(argv[1]==="set-mute")muted=argv[3]==="1";
  else throw Error("Unexpected write");
  return ok("");
}
const q=createQuickSettings(()=>{opened=true;},runner);
const win=new Gtk.Window({default_width:420,default_height:100});win.add(q.button);win.show_all();
let done=false,error=null;
const pause=()=>new Promise(resolve=>GLib.timeout_add(GLib.PRIORITY_DEFAULT,100,()=>{resolve();return GLib.SOURCE_REMOVE;}));
async function test(){
  await q.refresh();eq(writes,0);eq(q.controls.wifi.get_sensitive(),true);eq(q.controls.bt.get_sensitive(),false);
  eq(q.controls.battery.get_text(),"Battery: 76%");
  q.controls.wifi.clicked();await pause();eq(writes,1);eq(wireless,false);eq(q.controls.wifi.get_label(),"Wi-Fi: Off · turn on");
  q.controls.scale.set_value(50);eq(writes,1);q.controls.apply.clicked();await pause();eq(volume,0.5);
  q.controls.mute.clicked();await pause();eq(muted,false);
  deny=true;q.controls.wifi.clicked();await pause();eq(wireless,false);
  if(!q.controls.status.get_text().startsWith("Failed or denied"))throw Error("Denied state missing");
  available=false;await q.refresh();eq(q.controls.wifi.get_sensitive(),false);
  eq(q.controls.wifi.get_label(),"Wi-Fi: unavailable");eq(writes,4);
  print("EL_QUICK_SETTINGS_PASS");
}
GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,()=>{test().then(()=>{done=true;Gtk.main_quit();}).catch(e=>{error=e;Gtk.main_quit();});return GLib.SOURCE_REMOVE;});
Gtk.main();
win.destroy();
if(!done)throw error||Error("Quick settings failed");
