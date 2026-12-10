/* SPDX-License-Identifier: Apache-2.0 */
/* Fixed commands, no shell interpolation, no privilege escalation. */
import Gtk from "gi://Gtk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
type Command = readonly string[];
const queries: Record<string,Command[]> = {
  Network:[["nmcli","general","status"],["nmcli","device","status"],["nmcli","radio","wifi"],["nmcli","-f","IN-USE,SSID,SIGNAL,SECURITY","device","wifi","list","--rescan","no"]],
  Bluetooth:[["bluetoothctl","show"],["bluetoothctl","devices"]],
  Sound:[["wpctl","status"],["wpctl","get-volume","@DEFAULT_AUDIO_SINK@"]],
  Power:[["upower","-d"]],
  Display:[["swaymsg","-t","get_outputs"]],
  Input:[["swaymsg","-t","get_inputs"]],
  Storage:[["lsblk","-o","NAME,SIZE,TYPE,RO,RM,FSTYPE,MOUNTPOINTS"]],
  "Date & Time":[["timedatectl","status"]],
  Hardware:[["uname","-r"],["lspci","-nnk"],["lsusb","-t"],["rfkill","list"]]
};
const actions: Record<string,Array<[string,Command]>> = {
  Network:[["Enable Wi-Fi",["nmcli","radio","wifi","on"]],["Disable Wi-Fi",["nmcli","radio","wifi","off"]],["Scan Wi-Fi",["nmcli","device","wifi","rescan"]]],
  Bluetooth:[["Power on",["bluetoothctl","power","on"]],["Power off",["bluetoothctl","power","off"]]],
  Sound:[["Volume 25%",["wpctl","set-volume","@DEFAULT_AUDIO_SINK@","0.25"]],["Volume 50%",["wpctl","set-volume","@DEFAULT_AUDIO_SINK@","0.50"]],["Mute",["wpctl","set-mute","@DEFAULT_AUDIO_SINK@","1"]],["Unmute",["wpctl","set-mute","@DEFAULT_AUDIO_SINK@","0"]]]
};
function run(argv: Command): Promise<{ok:boolean;text:string}> {
  return new Promise(resolve=>{
    const program=GLib.find_program_in_path(argv[0]), timeout=GLib.find_program_in_path("timeout");
    if(!program||!timeout){resolve({ok:false,text:"Tool unavailable: "+argv[0]});return;}
    try {
      const launcher=new Gio.SubprocessLauncher({flags:Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_PIPE});
      launcher.setenv("LC_ALL","C",true);
      const child=launcher.spawnv([timeout,"8",program,...argv.slice(1)]);
      child.communicate_utf8_async(null,null,(_child:unknown,result:unknown)=>{
        try {const [,out,err]=child.communicate_utf8_finish(result);
          const ok=child.get_successful();resolve({ok,text:(String(out||"")+"\n"+String(err||"")).trim().slice(0,18000)||(ok?"Completed":"Unavailable or denied")});
        }catch{resolve({ok:false,text:"Service unavailable"});}
      });
    }catch{resolve({ok:false,text:"Could not start tool"});}
  });
}
function launch(argv: Command, status: any){
  const program=GLib.find_program_in_path(argv[0]);
  if(!program){status.set_text("Tool unavailable: "+argv[0]);return;}
  try{Gio.Subprocess.new([program,...argv.slice(1)],Gio.SubprocessFlags.NONE);status.set_text("Opened system tool");}
  catch{status.set_text("Could not open tool");}
}
export function createServicePage(name: string, smokeReady?: (name:string)=>void){
  const page=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:8});
  const status=new Gtk.Label({label:"Select Refresh to read actual device state.",xalign:0,wrap:true});
  const controls=new Gtk.FlowBox({selection_mode:Gtk.SelectionMode.NONE,max_children_per_line:4});
  const report=new Gtk.TextView({editable:false,cursor_visible:false,monospace:true,wrap_mode:Gtk.WrapMode.WORD_CHAR});
  const scroll=new Gtk.ScrolledWindow({hexpand:true,vexpand:true,min_content_height:190});scroll.add(report);
  let busy=false,alive=true;
  page.connect("destroy",()=>{alive=false;});
  async function refresh(){
    if(busy||!alive)return;
    busy=true;controls.set_sensitive(false);status.set_text("Reading system services…");
    const result=await Promise.all((queries[name]||[]).map(async args=>({args,output:await run(args)})));
    if(!alive)return;
    report.get_buffer().set_text(result.map(x=>x.args.join(" ")+"\n"+(x.output.ok?"":"[Unavailable / denied]\n")+x.output.text).join("\n\n"),-1);
    busy=false;controls.set_sensitive(true);status.set_text("Read complete. Missing devices and denied operations are reported, not simulated.");
    // Only the mandatory service/device inventory queries are required in a VM.
    if(smokeReady){
      const ok=result.length>=2 && result[0].output.ok && result[1].output.ok && report.get_buffer().get_char_count()>0;
      print("EL Settings smoke "+name+": "+(ok?"PASS":"FAIL")+"; "+result.slice(0,2).map(x=>x.args.join(" ")+": "+(x.output.ok?"ok":x.output.text.slice(0,180))).join("; "));
      if(ok) smokeReady(name);
    }
  }
  function add(label:string,fn:()=>void){const b=new Gtk.Button({label});b.connect("clicked",fn);controls.add(b);}
  add("Refresh",()=>{void refresh();});
  for(const [label,argv] of actions[name]||[]) add(label,()=>{
    if(busy)return;busy=true;controls.set_sensitive(false);status.set_text("Applying "+label+"…");
    void run(argv).then(result=>{if(!alive)return;busy=false;controls.set_sensitive(true);status.set_text(result.ok?"Applied: "+label:"Failed or denied: "+result.text.slice(0,250));report.get_buffer().set_text(result.text,-1);});
  });
  if(name==="Network") add("Connect / edit networks",()=>launch(["foot","nmtui"],status));
  if(name==="Bluetooth") add("Pair devices",()=>launch(["blueman-manager"],status));
  if(name==="Sound") add("Audio mixer",()=>launch(["pavucontrol"],status));
  page.pack_start(controls,false,false,0);page.pack_start(status,false,false,0);page.pack_start(scroll,true,true,0);
  if(smokeReady) GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,()=>{void refresh();return GLib.SOURCE_REMOVE;});
  return page;
}
export const servicePages=["Network","Bluetooth","Sound","Power","Display","Input","Storage","Date & Time","Hardware"];
