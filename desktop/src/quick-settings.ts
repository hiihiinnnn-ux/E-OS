/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";

type Result={ok:boolean;text:string};
type Runner=(argv:readonly string[])=>Promise<Result>;
type State={wifi:boolean|null;bluetooth:boolean|null;volume:number|null;muted:boolean|null;battery:number|null;network:string};
const queries=[
  ["nmcli","-t","-f","WIFI","radio"],
  ["bluetoothctl","show"],
  ["wpctl","get-volume","@DEFAULT_AUDIO_SINK@"],
  ["upower","-i","/org/freedesktop/UPower/devices/DisplayDevice"],
  ["nmcli","-t","-f","STATE","general","status"]
] as const;
export function parseQuickState(results:Result[]):State{
  const value=(i:number)=>results[i]?.ok?results[i].text.trim():"";
  const wifi=value(0);
  const bt=value(1).match(/^\s*Powered:\s*(yes|no)\s*$/m);
  const audio=value(2).match(/^Volume:\s*(\d+(?:\.\d+)?)\s*(\[MUTED\])?$/);
  const vol=audio?Number(audio[1]):NaN;
  const battery=value(3);
  const percent=battery.match(/^\s*percentage:\s*(\d+(?:\.\d+)?)%\s*$/m);
  const n=percent?Number(percent[1]):NaN;
  const network=value(4);
  return {
    wifi:wifi==="enabled"?true:wifi==="disabled"?false:null,
    bluetooth:bt?bt[1]==="yes":null,
    volume:Number.isFinite(vol)&&vol>=0&&vol<=1.5?Math.round(vol*100):null,
    muted:audio&&Number.isFinite(vol)&&vol>=0&&vol<=1.5?Boolean(audio[2]):null,
    battery:/^\s*battery\s*$/m.test(battery)&&/^\s*present:\s*yes\s*$/m.test(battery)&&Number.isFinite(n)&&n>=0&&n<=100?Math.round(n):null,
    network:["connected","connecting","disconnected","disconnecting","unavailable","connected (local only)","connected (site only)","asleep"].includes(network)?network:"Unavailable"
  };
}
// No interpolation or shell, no sudo. Only fixed command arrays in this module.
function run(argv:readonly string[]):Promise<Result>{
  return new Promise(resolve=>{
    const bin=GLib.find_program_in_path(argv[0]),timeout=GLib.find_program_in_path("timeout");
    if(!bin||!timeout){resolve({ok:false,text:"Service tool unavailable"});return;}
    try{
      const launcher=new Gio.SubprocessLauncher({flags:Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_PIPE});
      launcher.setenv("LC_ALL","C",true);
      const child=launcher.spawnv([timeout,"6",bin,...argv.slice(1)]);
      child.communicate_utf8_async(null,null,(_c:unknown,res:any)=>{
        try{const [,out]=child.communicate_utf8_finish(res);resolve({ok:child.get_successful(),text:String(out||"").slice(0,8192)});}
        catch{resolve({ok:false,text:"Service unavailable"});}
      });
    }catch{resolve({ok:false,text:"Service unavailable"});}
  });
}
export function createQuickSettings(openSettings:()=>void,runner:Runner=run){
  const button=new Gtk.MenuButton({label:"Quick settings"});
  button.set_tooltip_text("Network, Bluetooth, sound and battery");
  const popover=new Gtk.Popover({relative_to:button,position:Gtk.PositionType.TOP});
  const panel=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:10});
  panel.set_border_width(14);panel.set_size_request(330,-1);
  const heading=new Gtk.Label({label:"Quick settings",xalign:0});heading.get_style_context().add_class("el-heading");
  const summary=new Gtk.Label({label:"Reading system services…",xalign:0,wrap:true});
  const status=new Gtk.Label({label:"",xalign:0,wrap:true});
  const battery=new Gtk.Label({label:"Battery: unavailable",xalign:0});
  const sound=new Gtk.Label({label:"Sound: unavailable",xalign:0});
  const wifi=new Gtk.Button({label:"Wi-Fi: unavailable",sensitive:false});
  const bt=new Gtk.Button({label:"Bluetooth: unavailable",sensitive:false});
  const mute=new Gtk.Button({label:"Mute: unavailable",sensitive:false});
  const scale=Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL,0,100,5);
  scale.set_digits(0);scale.set_hexpand(true);scale.set_sensitive(false);
  scale.set_tooltip_text("Choose volume, then select Apply volume");
  const apply=new Gtk.Button({label:"Apply volume",sensitive:false});
  const refreshButton=new Gtk.Button({label:"Refresh"});
  const settings=new Gtk.Button({label:"Open EL Settings"});
  let state=parseQuickState([]),busy=false,alive=true;
  function render(){
    wifi.set_label("Wi-Fi: "+(state.wifi===null?"unavailable":state.wifi?"On · turn off":"Off · turn on"));
    bt.set_label("Bluetooth: "+(state.bluetooth===null?"unavailable":state.bluetooth?"On · turn off":"Off · turn on"));
    mute.set_label(state.muted===null?"Mute: unavailable":state.muted?"Unmute":"Mute");
    sound.set_text(state.volume===null?"Sound: unavailable":"Sound: "+state.volume+"%"+(state.muted?" · muted":""));
    battery.set_text("Battery: "+(state.battery===null?"unavailable":state.battery+"%"));
    summary.set_text("Network: "+state.network);
    button.set_label(state.battery===null?"Quick settings":"Quick · "+state.battery+"%");
    button.set_tooltip_text("Network: "+state.network+"; Wi-Fi: "+(state.wifi===null?"unavailable":state.wifi?"on":"off")+"; "+sound.get_text()+"; "+battery.get_text());
    wifi.set_sensitive(!busy&&state.wifi!==null);bt.set_sensitive(!busy&&state.bluetooth!==null);
    mute.set_sensitive(!busy&&state.muted!==null);scale.set_sensitive(!busy&&state.volume!==null);
    apply.set_sensitive(!busy&&state.volume!==null);refreshButton.set_sensitive(!busy);
  }
  async function read(){
    const values=await Promise.all(queries.map(q=>runner(q).catch(()=>({ok:false,text:""}))));
    if(!alive)return;
    state=parseQuickState(values);
    if(state.volume!==null)scale.set_value(Math.min(100,state.volume));
  }
  async function refresh(){
    if(busy||!alive)return;
    busy=true;render();status.set_text("Reading actual device state…");
    try{await read();if(alive)status.set_text("Updated · unavailable services cannot be controlled.");}
    finally{busy=false;if(alive)render();}
  }
  async function change(argv:readonly string[],description:string){
    if(busy||!alive)return;
    busy=true;render();status.set_text("Applying "+description+"…");
    let ok=false;
    try{ok=(await runner(argv)).ok;}catch{}
    // Always read back observed state. A command exit code is not a UI state.
    try{await read();}finally{
      busy=false;
      if(alive){status.set_text(ok?"Command accepted; current state refreshed.":"Failed or denied; current state refreshed.");render();}
    }
  }
  wifi.connect("clicked",()=>{if(state.wifi!==null)void change(["nmcli","radio","wifi",state.wifi?"off":"on"],"Wi-Fi");});
  bt.connect("clicked",()=>{if(state.bluetooth!==null)void change(["bluetoothctl","power",state.bluetooth?"off":"on"],"Bluetooth");});
  mute.connect("clicked",()=>{if(state.muted!==null)void change(["wpctl","set-mute","@DEFAULT_AUDIO_SINK@",state.muted?"0":"1"],"sound");});
  apply.connect("clicked",()=>{if(state.volume!==null)void change(["wpctl","set-volume","@DEFAULT_AUDIO_SINK@",(Math.round(scale.get_value())/100).toFixed(2)],"volume");});
  refreshButton.connect("clicked",()=>{void refresh();});
  settings.connect("clicked",()=>{popover.hide();openSettings();});
  for(const child of [heading,summary,wifi,bt,sound,scale,apply,mute,battery,status,refreshButton,settings])panel.pack_start(child,false,false,0);
  popover.add(panel);panel.show_all();button.set_popover(popover);
  popover.connect("show",()=>{void refresh();});
  button.connect("destroy",()=>{alive=false;});
  render();
  return {button,popover,refresh,controls:{wifi,bt,mute,scale,apply,summary,sound,battery,status}};
}
