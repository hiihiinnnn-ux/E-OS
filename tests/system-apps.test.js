/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import GLib from "gi://GLib";
import {createTaskManager,createDeviceManager,parseTasks,parseTaskMetrics,taskRows} from "../build/desktop/system-apps.js";
Gtk.init(null);
function eq(a,b){if(a!==b)throw Error("Expected "+b+", got "+a);}
function reject(fn){try{fn();}catch{return;}throw Error("Invalid data accepted");}
const payload={version:1,observed:2,truncated:false,processes:[{pid:10,name:"gjs"},{pid:20,name:"node"}]};
eq(parseTasks(JSON.stringify(payload)).processes.length,2);
reject(()=>parseTasks(JSON.stringify({...payload,processes:[{pid:20,name:"a"},{pid:10,name:"b"}]})));
reject(()=>parseTasks(JSON.stringify({...payload,observed:50})));
const m1={version:1,observed:2,truncated:false,sampleMs:1000,ticksPerSecond:100,processes:[
  {pid:10,name:"gjs",startTicks:100,cpuTicks:40,rssBytes:1048576},
  {pid:20,name:"node",startTicks:200,cpuTicks:40,rssBytes:2097152}]};
const m2={...m1,sampleMs:3000,processes:[{...m1.processes[0],cpuTicks:340},{...m1.processes[1],cpuTicks:90}]};
eq(parseTaskMetrics(JSON.stringify(m1)).processes.length,2);
reject(()=>parseTaskMetrics(JSON.stringify({...m1,ticksPerSecond:0})));
eq(taskRows(null,m1)[0].cpu,null);
eq(taskRows(m1,m2)[0].cpu,150);
eq(taskRows(m1,m2)[1].cpu,25);
eq(taskRows(m1,{...m2,processes:[{...m2.processes[0],startTicks:999},m2.processes[1]]})[0].cpu,null);
eq(taskRows(m1,{...m2,processes:[{...m2.processes[0],cpuTicks:1},m2.processes[1]]})[0].cpu,null);
eq(taskRows(m1,{...m2,sampleMs:1100})[0].cpu,null);
eq(taskRows(m1,{...m2,ticksPerSecond:200})[0].cpu,null);
let calls=[],available=true,sample=m1;
const tasks=createTaskManager(["node","test-cli"],async args=>{calls.push(args.join(" "));return {ok:available,text:JSON.stringify(sample)};},false);
const dev=createDeviceManager(async args=>{calls.push(args.join(" "));return {ok:args[0]!=="rfkill",text:args[0]+" fixture"};});
const win=new Gtk.Window();const box=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL});box.add(tasks.body);box.add(dev.body);win.add(box);win.show_all();
let done=false,error=null;
async function test(){
 await tasks.refresh();eq(tasks.list.get_children().length,2);eq(calls[0],"node test-cli system.processMetrics");
 sample=m2;await tasks.refresh();
 tasks.order.set_active_id("cpu");
 const first=tasks.list.get_children()[0].get_child().get_children();eq(first[0].get_text(),"10");eq(first[2].get_text(),"150.0%");
 tasks.filter.set_text("node");
 await new Promise(resolve=>GLib.timeout_add(GLib.PRIORITY_DEFAULT,250,()=>{resolve();return GLib.SOURCE_REMOVE;}));
 eq(tasks.list.get_children().length,1);
 available=false;await tasks.refresh();eq(tasks.list.get_children().length,0);
 await dev.refresh();eq(dev.status.get_text(),"4 / 5 inventory queries succeeded");
 const b=dev.views.get("Radio switches").get_buffer();eq(b.get_text(b.get_start_iter(),b.get_end_iter(),false),"Unavailable or denied");
 eq(calls.length,8);print("EL_SYSTEM_APPS_PASS");
}
GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,()=>{test().then(()=>{done=true;Gtk.main_quit();}).catch(e=>{error=e;Gtk.main_quit();});return GLib.SOURCE_REMOVE;});
Gtk.main();win.destroy();if(!done)throw error||Error("System apps failed");
