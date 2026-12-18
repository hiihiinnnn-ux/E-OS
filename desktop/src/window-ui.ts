/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import {groupWindows} from "./application-registry.js";
import type {LaunchApplication,ApplicationGroup} from "./application-registry.js";
import {applicationImage} from "./native-applications.js";
import type {DesktopState,DesktopWindow} from "./window-state.js";
import type {createWindowManager,WindowAction} from "./sway-shortcuts.js";
export type WindowManager=ReturnType<typeof createWindowManager>;

function item(menu:any,label:string,handler:()=>void){
  const entry=new Gtk.MenuItem({label});
  entry.connect("activate",handler);
  menu.append(entry);
  return entry;
}
export function createWindowTaskbar(options:{
  manager:WindowManager;apps:()=>LaunchApplication[];pins:()=>string[];
  togglePin:(id:string)=>void;root:string;error:(error:unknown)=>void;includeWindow?:(window:DesktopWindow)=>boolean;
}){
  const row=new Gtk.Box({spacing:6});
  const scroll=new Gtk.ScrolledWindow({hexpand:true,hscrollbar_policy:Gtk.PolicyType.AUTOMATIC,
    vscrollbar_policy:Gtk.PolicyType.NEVER,min_content_width:120});
  scroll.add(row);
  const buttons=new Map<string,{button:any;group:ApplicationGroup}>();
  let compact=false;
  function labelButton(entry:{button:any;group:ApplicationGroup}){
    const {button,group}=entry;
    const name=group.name.length>22?group.name.slice(0,21)+"…":group.name;
    const count=group.windows.length;
    button.set_label(compact?(count>1?String(count):""):name+(count>1?" · "+count:""));
    button.get_accessible().set_name(group.name+(count?" · "+count+" running windows":""));
  }
  function fit(){
    const width=scroll.get_allocated_width();
    const next=width>1&&width<buttons.size*125;
    if(next===compact)return;
    compact=next;
    for(const entry of buttons.values())labelButton(entry);
  }
  scroll.connect("size-allocate",fit);
  function run(id:number,action:WindowAction){void options.manager.action(id,action).catch(options.error);}
  function launch(group:ApplicationGroup){try{group.application?.launch();}catch(error){options.error(error);}}
  function windowMenu(menu:any,window:DesktopWindow){
    item(menu,"Focus",()=>run(window.id,"focus"));
    item(menu,window.minimized?"Restore":"Minimize",()=>run(window.id,window.minimized?"restore":"minimize"));
    if(!window.minimized){
      item(menu,"Maximize",()=>run(window.id,"maximize"));
      item(menu,"Restore size",()=>run(window.id,"restore"));
      const snap=new Gtk.Menu();
      for(const [name,action] of [["Left half","left"],["Right half","right"],["Upper left","top-left"],["Upper right","top-right"],["Lower left","bottom-left"],["Lower right","bottom-right"]] as const)
        item(snap,name,()=>run(window.id,action));
      const layouts=new Gtk.MenuItem({label:"Snap layout"});layouts.set_submenu(snap);menu.append(layouts);
      const destinations=new Gtk.Menu();
      for(const ws of options.manager.state?.workspaces??[])
        item(destinations,ws.name,()=>void options.manager.move(window.id,ws.id).catch(options.error));
      const move=new Gtk.MenuItem({label:"Move to workspace"});move.set_submenu(destinations);menu.append(move);
    }
    item(menu,"Close",()=>run(window.id,"close"));
  }
  function popup(entry:{button:any;group:ApplicationGroup},event:any=null,actions=true){
    const menu=new Gtk.Menu(),group=entry.group;
    if(group.application){
      item(menu,"Open application",()=>launch(group));
      item(menu,group.pinned?"Unpin":"Pin to taskbar",()=>{try{options.togglePin(group.id);}catch(error){options.error(error);}});
    }
    for(const window of group.windows){
      const title=(window.minimized?"Minimized · ":"")+window.title;
      if(!actions)item(menu,title,()=>run(window.id,"focus"));
      else {
        const submenu=new Gtk.Menu();
        windowMenu(submenu,window);
        const entry=new Gtk.MenuItem({label:title.slice(0,100)});
        entry.set_submenu(submenu);
        menu.append(entry);
      }
    }
    if(!menu.get_children().length){menu.destroy();return;}
    menu.connect("selection-done",()=>menu.destroy());
    menu.show_all();
    if(event)menu.popup_at_pointer(event);
    else menu.popup_at_widget(entry.button,Gdk.Gravity.NORTH_WEST,Gdk.Gravity.SOUTH_WEST,null);
  }
  function update(state:DesktopState|null=options.manager.state){
    const windows=state?.windows??[];
    const groups=groupWindows(options.includeWindow?windows.filter(options.includeWindow):windows,options.apps(),options.pins());
    for(const [id,entry] of buttons)if(!groups.some(group=>group.id===id)){entry.button.destroy();buttons.delete(id);}
    groups.forEach((group,index)=>{
      let entry=buttons.get(group.id);
      if(!entry){
        const button=new Gtk.Button();
        button.set_image(applicationImage(group.application,options.root));
        button.set_always_show_image(true);
        entry={button,group};
        const current=entry;
        button.connect("clicked",()=>{
          const windows=current.group.windows;
          if(!windows.length)launch(current.group);
          else if(windows.length===1)run(windows[0].id,windows[0].focused?"minimize":"focus");
          else popup(current,null,false);
        });
        button.connect("button-press-event",(_button:any,event:any)=>{
          if(event.get_button()[1]!==3)return false;
          popup(current,event);return true;
        });
        button.connect("popup-menu",()=>{popup(current);return true;});
        buttons.set(group.id,entry);row.pack_start(button,false,false,0);button.show_all();
      }
      entry.group=group;
      labelButton(entry);
      entry.button.set_tooltip_text(group.name+(state?" · "+group.windows.length+" windows":" · Window state unavailable"));
      const css=entry.button.get_style_context();
      for(const [cls,active] of [["el-running",group.windows.length>0],["el-focused",group.windows.some(w=>w.focused)]] as const){
        if(active)css.add_class(cls);else css.remove_class(cls);
      }
      row.reorder_child(entry.button,index);
    });
    fit();
  }
  const dispose=options.manager.subscribe(update);
  scroll.connect("destroy",dispose);
  return {body:scroll,update,buttonFor:(id:string)=>buttons.get(id)?.button};
}

export function createWorkspaceOverview(manager:WindowManager,error:(error:unknown)=>void){
  const window=new Gtk.Window({title:"EL Workspace Overview — EL-OS",default_width:720,default_height:540});
  window.get_style_context().add_class("el-shortcut-window");
  const body=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:10,margin:16});
  const controls=new Gtk.Box({spacing:8}), entry=new Gtk.Entry({placeholder_text:"Workspace name",hexpand:true});
  const create=new Gtk.Button({label:"Create or switch"});
  const status=new Gtk.Label({xalign:0,wrap:true});
  const content=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:12});
  const scroll=new Gtk.ScrolledWindow({vexpand:true,hexpand:true});
  scroll.add(content);
  controls.add(entry);controls.add(create);
  body.pack_start(controls,false,false,0);body.pack_start(scroll,true,true,0);body.pack_start(status,false,false,0);
  window.add(body);
  function run(task:Promise<void>){void task.catch(err=>{status.set_text(String(err));error(err);});}
  const createWorkspace=()=>run(manager.workspace(entry.get_text()));
  create.connect("clicked",createWorkspace);entry.connect("activate",createWorkspace);
  const button=(label:string,fn:()=>void)=>{const b=new Gtk.Button({label});b.connect("clicked",fn);return b;};
  let previous="";
  const dispose=manager.subscribe(state=>{
    const signature=JSON.stringify(state&&[state.workspaces,state.windows.filter(w=>w.title!==window.get_title())]);
    if(signature===previous)return;
    previous=signature;
    for(const child of content.get_children())child.destroy();
    status.set_text(state?"":"Compositor unavailable");
    if(!state)return;
    for(const workspace of state.workspaces){
      const card=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:6});
      card.get_style_context().add_class("el-card");
      card.add(button(workspace.name+" · "+workspace.output+(workspace.focused?" · Current":""),()=>run(manager.workspace(workspace.name))));
      for(const win of state.windows.filter(w=>w.workspaceId===workspace.id&&w.title!==window.get_title())){
        const line=new Gtk.Box({spacing:6});
        const focus=button(win.title.slice(0,65),()=>run(manager.action(win.id,"focus")));
        focus.set_hexpand(true);line.pack_start(focus,true,true,0);
        const move=new Gtk.MenuButton({label:"Move to…"});
        const destinations=new Gtk.Menu();
        for(const ws of state.workspaces)if(ws.id!==workspace.id)item(destinations,ws.name,()=>run(manager.move(win.id,ws.id)));
        destinations.show_all();move.set_popup(destinations);
        move.set_sensitive(destinations.get_children().length>0);
        line.add(move);card.add(line);
      }
      content.add(card);
    }
    for(const win of state.windows.filter(w=>w.minimized))content.add(button("Minimized · "+win.title.slice(0,65),()=>run(manager.action(win.id,"restore"))));
    content.show_all();
  });
  window.connect("destroy",dispose);
  window.connect("key-press-event",(_w:any,event:any)=>{if(event.get_keyval()[1]===Gdk.KEY_Escape){window.destroy();return true;}return false;});
  window.show_all();entry.grab_focus();
  return window;
}
