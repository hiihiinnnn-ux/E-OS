/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
type Result={ok:boolean;text:string};
type Runner=(args:readonly string[])=>Promise<Result>;
export function runSystemTool(args:readonly string[]):Promise<Result>{
  return new Promise(resolve=>{
    const program=GLib.find_program_in_path(args[0]),timeout=GLib.find_program_in_path("timeout");
    if(!program||!timeout){resolve({ok:false,text:"Tool unavailable"});return;}
    try{
      const launcher=new Gio.SubprocessLauncher({flags:Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_PIPE});
      launcher.setenv("LC_ALL","C",true);
      const child=launcher.spawnv([timeout,"8",program,...args.slice(1)]);
      child.communicate_utf8_async(null,null,(_c:unknown,r:any)=>{
        try{const [,out]=child.communicate_utf8_finish(r);resolve({ok:child.get_successful(),text:String(out||"").slice(0,48000)});}
        catch{resolve({ok:false,text:"Query failed"});}
      });
    }catch{resolve({ok:false,text:"Query failed"});}
  });
}
export function parseTasks(raw:string){
  const v=JSON.parse(raw);
  if(!v||v.version!==1||!Number.isSafeInteger(v.observed)||v.observed<0||
     typeof v.truncated!=="boolean"||!Array.isArray(v.processes)||v.processes.length!==Math.min(32,v.observed)||
     v.truncated!==(v.observed>v.processes.length))throw Error("Invalid task data");
  let last=0;
  for(const p of v.processes){
    if(!p||Object.keys(p).length!==2||!Number.isSafeInteger(p.pid)||p.pid<=last||p.pid>2147483647||
       typeof p.name!=="string"||p.name.length>16||!/^[ -~]*$/.test(p.name)||/["\\]/.test(p.name))throw Error("Invalid task");
    last=p.pid;
  }
  return v;
}
function button(label:string,fn:()=>void){const b=new Gtk.Button({label});b.connect("clicked",fn);return b;}
function label(text:string){return new Gtk.Label({label:text,xalign:0,wrap:true});}
function panel(){return new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:10});}
type TaskMetric={pid:number;name:string;startTicks:number;cpuTicks:number;rssBytes:number};
type MetricSample={version:1;observed:number;truncated:boolean;sampleMs:number;ticksPerSecond:number;processes:TaskMetric[]};
type TaskRow=TaskMetric&{cpu:number|null};
function metricInteger(v:unknown,min=0):v is number{return typeof v==="number"&&Number.isSafeInteger(v)&&v>=min;}
export function parseTaskMetrics(raw:string):MetricSample{
  const v=JSON.parse(raw);
  if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==6||v.version!==1||
     !metricInteger(v.observed)||typeof v.truncated!=="boolean"||!metricInteger(v.sampleMs,1)||
     !metricInteger(v.ticksPerSecond,1)||v.ticksPerSecond>1000000||!Array.isArray(v.processes)||
     v.processes.length!==Math.min(20,v.observed)||v.truncated!==(v.observed>v.processes.length))throw Error("Invalid process metrics");
  let last=0;
  for(const p of v.processes){
    if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).length!==5||!metricInteger(p.pid,1)||
       p.pid<=last||p.pid>2147483647||typeof p.name!=="string"||p.name.length>16||!/^[ -~]*$/.test(p.name)||/["\\]/.test(p.name)||
       !metricInteger(p.startTicks)||!metricInteger(p.cpuTicks)||!metricInteger(p.rssBytes))throw Error("Invalid process metric");
    last=p.pid;
  }
  return v;
}
export function taskRows(previous:MetricSample|null,current:MetricSample):TaskRow[]{
  const old=new Map(previous?.processes.map(p=>[p.pid,p])??[]);
  const elapsed=previous?current.sampleMs-previous.sampleMs:0;
  return current.processes.map(p=>{
    const prior=old.get(p.pid);
    // Never compare reused PIDs or invalid/reset counters. 100% = one logical CPU.
    const cpu=previous&&prior&&prior.startTicks===p.startTicks&&
      current.ticksPerSecond===previous.ticksPerSecond&&p.cpuTicks>=prior.cpuTicks&&elapsed>=250
      ? 100*(p.cpuTicks-prior.cpuTicks)/current.ticksPerSecond/(elapsed/1000):null;
    return {...p,cpu};
  });
}
export function createTaskManager(cli:readonly string[],runner:Runner=runSystemTool,autoRefresh=true){
  const body=panel(),status=label("Reading current user's processes…"),filter=new Gtk.SearchEntry({placeholder_text:"Filter by PID or name"}),list=new Gtk.ListBox({selection_mode:Gtk.SelectionMode.NONE});
  const sc=new Gtk.ScrolledWindow({hexpand:true,vexpand:true,min_content_height:260});sc.add(list);
  const head=new Gtk.Box({spacing:8}),count=label("");
  const order=new Gtk.ComboBoxText();order.get_accessible().set_name("Sort processes");
  for(const [id,name] of [["rss","RAM"],["cpu","CPU"],["pid","PID"]])order.append(id,"Sort: "+name);
  order.set_active_id("rss");
  const live=new Gtk.CheckButton({label:"Live (2s)",active:autoRefresh});
  let busy=false,alive=true,timer=0,tasks:TaskRow[]=[],previous:MetricSample|null=null;
  function cell(text:string,width:number){return new Gtk.Label({label:text,xalign:0,width_chars:width,ellipsize:3});}
  function columns(pid:string,name:string,cpu:string,rss:string){
    const row=new Gtk.Box({spacing:12});row.set_border_width(5);
    row.pack_start(cell(pid,7),false,false,0);row.pack_start(cell(name,16),true,true,0);
    row.pack_start(cell(cpu,11),false,false,0);row.pack_start(cell(rss,11),false,false,0);
    return row;
  }
  function render(){
    for(const child of list.get_children())child.destroy();
    const q=filter.get_text().trim().toLowerCase(),sort=order.get_active_id();
    const sorted=[...tasks].sort((a,b)=>sort==="rss"?b.rssBytes-a.rssBytes||a.pid-b.pid:
      sort==="cpu"?(b.cpu??-1)-(a.cpu??-1)||a.pid-b.pid:a.pid-b.pid);
    for(const task of sorted){
      if(q&&!String(task.pid).includes(q)&&!task.name.toLowerCase().includes(q))continue;
      list.add(columns(String(task.pid),task.name,task.cpu===null?"Sampling…":task.cpu.toFixed(1)+"%",(task.rssBytes/1048576).toFixed(1)+" MiB"));
    }
    list.show_all();count.set_text(list.get_children().length+" shown");
  }
  async function refresh(){
    if(busy||!alive)return;busy=true;refreshButton.set_sensitive(false);
    try{
      const result=await runner([...cli,"system.processMetrics"]);
      if(!result.ok)throw Error("Runtime unavailable");
      const sample=parseTaskMetrics(result.text);
      if(!alive)return;
      tasks=taskRows(previous,sample);previous=sample;
      status.set_text(sample.observed+" observed · "+(sample.truncated?"top 20 by RSS":"complete result")+" · current user only");
    }catch{
      if(!alive)return;
      tasks=[];previous=null;status.set_text("Process metrics unavailable. No results are simulated.");
    }finally{busy=false;if(alive){refreshButton.set_sensitive(true);render();}}
  }
  const refreshButton=button("Refresh",()=>{void refresh();});
  head.pack_start(filter,true,true,0);head.pack_start(order,false,false,0);head.pack_start(refreshButton,false,false,0);
  filter.connect("search-changed",render);order.connect("changed",render);
  body.pack_start(label("Task Manager · read-only process performance"),false,false,0);
  body.pack_start(head,false,false,0);body.pack_start(live,false,false,0);
  body.pack_start(status,false,false,0);body.pack_start(columns("PID","Process","CPU","RSS"),false,false,0);
  body.pack_start(sc,true,true,0);body.pack_start(count,false,false,0);
  body.pack_start(label("CPU: 100% = one logical CPU; RSS includes shared resident pages. Process termination is not available."),false,false,0);
  timer=GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,2,()=>{if(live.get_active())void refresh();return GLib.SOURCE_CONTINUE;});
  live.connect("toggled",()=>{previous=null;if(live.get_active())void refresh();});
  body.connect("destroy",()=>{alive=false;if(timer){GLib.source_remove(timer);timer=0;}});
  return {body,refresh,filter,list,status,count,order,live};
}
const deviceQueries=[
  ["PCI devices and bound drivers",["lspci","-nnk"]],
  ["USB topology and drivers",["lsusb","-t"]],
  ["Storage inventory",["lsblk","-o","NAME,SIZE,TYPE,RO,RM,MODEL,FSTYPE,MOUNTPOINTS"]],
  ["Radio switches",["rfkill","list"]],
  ["Kernel",["uname","-r"]]
] as const;
export function createDeviceManager(runner:Runner=runSystemTool){
  const body=panel(),status=label("Read-only hardware inventory"),stack=new Gtk.Stack();
  stack.set_transition_type(Gtk.StackTransitionType.NONE);
  const tabs=new Gtk.StackSwitcher({stack});
  const views=new Map<string,any>();
  for(const [name] of deviceQueries){
    const report=new Gtk.TextView({editable:false,cursor_visible:false,monospace:true,wrap_mode:Gtk.WrapMode.WORD_CHAR});
    const sc=new Gtk.ScrolledWindow({hexpand:true,vexpand:true,min_content_height:250});sc.add(report);
    stack.add_titled(sc,name,name);views.set(name,report);
  }
  let busy=false,alive=true;
  async function refresh(){
    if(busy||!alive)return;busy=true;refreshButton.set_sensitive(false);status.set_text("Reading hardware…");
    const results=await Promise.all(deviceQueries.map(async ([name,args])=>({name,result:await runner(args).catch(()=>({ok:false,text:""}))})));
    if(!alive)return;
    for(const {name,result} of results)views.get(name).get_buffer().set_text(result.ok?(result.text.trim()||"No entries reported"):"Unavailable or denied",-1);
    status.set_text(results.filter(x=>x.result.ok).length+" / "+deviceQueries.length+" inventory queries succeeded");
    busy=false;refreshButton.set_sensitive(true);
  }
  const refreshButton=button("Refresh hardware",()=>{void refresh();});
  body.pack_start(status,false,false,0);body.pack_start(refreshButton,false,false,0);body.pack_start(tabs,false,false,0);body.pack_start(stack,true,true,0);
  body.pack_start(label("No driver installation, removal, device disabling or disk changes."),false,false,0);
  body.connect("destroy",()=>{alive=false;});
  return {body,refresh,views,status};
}
