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
export function createTaskManager(cli:readonly string[],runner:Runner=runSystemTool){
  const body=panel(),status=label("Reading current user's processes…"),filter=new Gtk.SearchEntry({placeholder_text:"Filter by PID or name"}),list=new Gtk.ListBox({selection_mode:Gtk.SelectionMode.NONE});
  const sc=new Gtk.ScrolledWindow({hexpand:true,vexpand:true,min_content_height:260});sc.add(list);
  const head=new Gtk.Box({spacing:8}),count=label("");
  let busy=false,alive=true,tasks:{pid:number;name:string}[]=[];
  function render(){
    for(const child of list.get_children())child.destroy();
    const q=filter.get_text().trim().toLowerCase();
    for(const task of tasks){
      if(q&&!String(task.pid).includes(q)&&!task.name.toLowerCase().includes(q))continue;
      const row=new Gtk.Box({spacing:18});row.set_border_width(5);
      row.pack_start(label(String(task.pid)),false,false,0);row.pack_start(label(task.name),true,true,0);
      list.add(row);
    }
    list.show_all();count.set_text(list.get_children().length+" shown");
  }
  async function refresh(){
    if(busy||!alive)return;busy=true;refreshButton.set_sensitive(false);status.set_text("Reading current user's processes…");
    try{
      const result=await runner([...cli,"system.processes"]);
      if(!result.ok)throw Error("Runtime unavailable");
      const v=parseTasks(result.text);
      if(!alive)return;
      tasks=v.processes;
      status.set_text(v.observed+" observed · "+(v.truncated?"first 32 returned":"complete result")+" · current user only");
    }catch{if(!alive)return;tasks=[];status.set_text("Process inventory unavailable. No results are simulated.");}
    finally{busy=false;if(alive){refreshButton.set_sensitive(true);render();}}
  }
  const refreshButton=button("Refresh",()=>{void refresh();});
  head.pack_start(filter,true,true,0);head.pack_start(refreshButton,false,false,0);
  filter.connect("search-changed",render);
  body.pack_start(label("Task Manager · read-only process inventory"),false,false,0);
  body.pack_start(head,false,false,0);body.pack_start(status,false,false,0);body.pack_start(sc,true,true,0);body.pack_start(count,false,false,0);
  body.pack_start(label("Process termination and per-process utilization are not implemented."),false,false,0);
  body.connect("destroy",()=>{alive=false;});
  return {body,refresh,filter,list,status,count};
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
