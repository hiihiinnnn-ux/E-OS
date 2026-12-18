/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import GLib from "gi://GLib";
import {configureOutput} from "./sway-shortcuts.js";
import type {DisplayOutput,DisplayMode} from "./window-state.js";
import {validateArrangement} from "./window-state.js";
import type {WindowManager} from "./window-ui.js";

function modeName(mode:DisplayMode){
  return mode.width+" × "+mode.height+(mode.refresh?" · "+(mode.refresh/1000).toFixed(2)+" Hz":" · Refresh unavailable");
}
export function createDisplayPage(manager:WindowManager,primary:()=>string|null,setPrimary:(name:string)=>void){
  const body=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:10,margin:10});
  const output=new Gtk.ComboBoxText(),mode=new Gtk.ComboBoxText();
  const info=new Gtk.Label({xalign:0,wrap:true});
  const status=new Gtk.Label({xalign:0,wrap:true});
  const x=Gtk.SpinButton.new_with_range(-32768,32768,1),y=Gtk.SpinButton.new_with_range(-32768,32768,1);
  const scale=Gtk.SpinButton.new_with_range(0.5,4,0.25);
  for(const [widget,name] of [[output,"Display"],[mode,"Resolution and refresh rate"],[x,"Horizontal position"],[y,"Vertical position"],[scale,"Scale"]] as const)
    widget.get_accessible().set_name(name);
  const apply=new Gtk.Button({label:"Apply display changes"}),keep=new Gtk.Button({label:"Keep changes"}),
    revert=new Gtk.Button({label:"Revert"}),panel=new Gtk.Button({label:"Place taskbar on this display"});
  const settings=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:8});
  const add=(label:string,widget:any)=>{
    const row=new Gtk.Box({spacing:10});row.pack_start(new Gtk.Label({label,xalign:0}),true,true,0);row.pack_end(widget,false,false,0);
    settings.pack_start(row,false,false,0);
  };
  add("Resolution",mode);add("Horizontal position (logical px)",x);add("Vertical position (logical px)",y);add("Scale",scale);
  const confirm=new Gtk.Box({spacing:8});confirm.add(keep);confirm.add(revert);
  for(const widget of [output,info,settings,apply,panel,status,confirm])body.pack_start(widget,false,false,0);
  let outputs:DisplayOutput[]=[],modes:DisplayMode[]=[],signature="",changing=false,alive=true,loading=false;
  let original:DisplayOutput|null=null,seconds=0,timer=0;
  const selected=()=>outputs.find(item=>item.name===output.get_active_id());
  function syncControls(){
    const enabled=!!selected()?.active&&!changing&&!original;
    output.set_sensitive(!changing&&!original);
    settings.set_sensitive(enabled);apply.set_sensitive(enabled);panel.set_sensitive(enabled);
    keep.set_sensitive(!!original&&!changing);revert.set_sensitive(!!original&&!changing);
  }
  function populate(){
    if(loading)return;
    const selectedOutput=selected();
    mode.remove_all();modes=[];
    if(!selectedOutput){info.set_text("No connected display information");syncControls();return;}
    const {name,active,current,rect,transform}=selectedOutput;
    info.set_text([name,[selectedOutput.make,selectedOutput.model].filter(Boolean).join(" "),
      active?(current?modeName(current):"Resolution unavailable"):"Inactive",
      active?"Scale "+selectedOutput.scale+" · "+rect.width+" × "+rect.height+" logical px · "+(transform||"Unknown transform"):"",
      primary()===name?"Selected taskbar display":""
    ].filter(Boolean).join("\n"));
    modes=[...selectedOutput.modes];
    if(current&&!modes.some(m=>modeName(m)===modeName(current)))modes.unshift(current);
    modes.forEach((m,index)=>mode.append(String(index),modeName(m)));
    if(current)mode.set_active(modes.findIndex(m=>modeName(m)===modeName(current)));
    x.set_value(rect.x);y.set_value(rect.y);scale.set_value(selectedOutput.scale);
    syncControls();
  }
  output.connect("changed",populate);
  const unsubscribe=manager.subscribe(state=>{
    const next=state?.outputs??[],nextSignature=JSON.stringify(next);
    if(nextSignature===signature)return;
    signature=nextSignature;
    const previous=output.get_active_id();
    outputs=next;loading=true;output.remove_all();
    for(const display of outputs)output.append(display.name,display.name+(display.active?"":" (inactive)"));
    if(outputs.some(o=>o.name===previous))output.set_active_id(previous);
    else if(outputs.length)output.set_active(0);
    loading=false;populate();
  });
  function cancelTimer(){if(timer){GLib.source_remove(timer);timer=0;}}
  async function rollback(){
    const saved=original;
    if(!saved)return;
    cancelTimer();original=null;changing=true;
    if(alive)syncControls();
    try{
      await manager.serial(async snapshot=>{
        const current=snapshot.outputs.find(o=>o.name===saved.name&&o.active);
        if(!current)throw Error("The display disconnected before rollback");
        await configureOutput(current,saved);
      });
      if(alive)status.set_text("Previous display settings restored.");
    }catch(error){if(alive)status.set_text("Display rollback failed. "+String(error));}
    finally{changing=false;if(alive){populate();syncControls();}}
  }
  apply.connect("clicked",async()=>{
    const baseline=selected();
    if(!baseline?.active||changing||original)return;
    const target={...baseline,rect:{...baseline.rect,x:x.get_value_as_int(),y:y.get_value_as_int()},
      scale:scale.get_value(),current:mode.get_active()>=0?modes[mode.get_active()]:baseline.current};
    changing=true;syncControls();
    try{
      await manager.serial(async snapshot=>{
        const current=snapshot.outputs.find(o=>o.name===baseline.name&&o.active);
        if(!current)throw Error("Display disconnected");
        validateArrangement(target,snapshot.outputs);
        original=current;
        await configureOutput(current,target);
      });
      if(!alive){await rollback();return;}
      seconds=15;
      status.set_text("Keep the new display arrangement? Reverting in "+seconds+" seconds.");
      timer=GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,1,()=>{
        if(--seconds<=0){timer=0;void rollback();return GLib.SOURCE_REMOVE;}
        status.set_text("Keep the new display arrangement? Reverting in "+seconds+" seconds.");
        return GLib.SOURCE_CONTINUE;
      });
    }catch(error){
      if(original)await rollback();
      if(alive)status.set_text(String(error));
    }finally{changing=false;if(alive){populate();syncControls();}}
  });
  keep.connect("clicked",()=>{cancelTimer();original=null;status.set_text("Display arrangement kept for this session.");syncControls();});
  revert.connect("clicked",()=>void rollback());
  panel.connect("clicked",()=>{
    const target=selected();
    if(!target?.active)return;
    try{setPrimary(target.name);populate();status.set_text("Taskbar display saved.");}
    catch(error){status.set_text(String(error));}
  });
  body.connect("destroy",()=>{alive=false;unsubscribe();if(original)void rollback();});
  populate();
  return body;
}
