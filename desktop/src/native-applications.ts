/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gdk from "gi://Gdk?version=3.0";
import Gtk from "gi://Gtk?version=3.0";
import {appImage} from "./app-icons.js";
import type {LaunchApplication} from "./application-registry.js";

export function installedApplications(): LaunchApplication[] {
  const apps:LaunchApplication[]=[];
  const seen=new Set<string>();
  for(const info of Gio.AppInfo.get_all()){
    const id=info.get_id(),name=info.get_display_name();
    if(!id||!id.endsWith(".desktop")||id.length>256||!name||!info.should_show()||seen.has(id))continue;
    seen.add(id);
    const wmClass=typeof info.get_startup_wm_class==="function"?info.get_startup_wm_class():null;
    const category=typeof info.get_categories==="function"?(info.get_categories()??"").split(";").filter(Boolean).join(" "):"";
    apps.push({id:"desktop:"+id,name,category,aliases:[id,...(wmClass?[wmClass]:[])],icon:info.get_icon(),
      launch:()=>{
        // GIO handles Desktop Entry quoting and activation. No URI, file or argument is supplied.
        const current=Gio.AppInfo.get_all().find((app:any)=>app.get_id()===id&&app.should_show());
        if(!current||!current.launch([],Gdk.Display.get_default().get_app_launch_context()))throw Error("Application launch failed");
      }});
  }
  return apps.sort((a,b)=>a.name.localeCompare(b.name));
}

export function applicationImage(app:Pick<LaunchApplication,"icon"|"builtin">|undefined,root:string|null,size=22){
  if(app?.builtin)return appImage(root,app.builtin,size);
  if(app?.icon&&Gtk.IconTheme.get_default().lookup_by_gicon(app.icon,size,Gtk.IconLookupFlags.USE_BUILTIN)){
    const image=Gtk.Image.new_from_gicon(app.icon,Gtk.IconSize.MENU);
    image.set_pixel_size(size);
    return image;
  }
  const image=Gtk.Image.new_from_icon_name("application-x-executable-symbolic",Gtk.IconSize.MENU);
  image.set_pixel_size(size);
  return image;
}

export type DesktopPreferences={pins:string[];primary:string|null};
export const defaultPins=["el:ai","el:engine","el:monitor","el:settings","el:browser"];
const defaults=():DesktopPreferences=>({pins:[...defaultPins],primary:null});
function validate(value:any):DesktopPreferences{
  if(!value||!Array.isArray(value.pins)||value.pins.length>80||
    !value.pins.every((pin:any)=>typeof pin==="string"&&/^(el:|desktop:)[^\x00-\x1f]{1,256}$/.test(pin))||
    !(value.primary===null||typeof value.primary==="string"&&/^[A-Za-z0-9_.:-]{1,128}$/.test(value.primary)))throw Error("Invalid desktop preferences");
  return {pins:[...new Set<string>(value.pins)],primary:value.primary};
}
const attrs="standard::type,standard::size,unix::uid,unix::mode";
function directory(){
  return Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_config_dir(),"el-os"]));
}
function checkPrivate(file:any,type:number){
  const info=file.query_info(attrs,Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,null);
  if(info.get_file_type()!==type||info.get_attribute_uint32("unix::uid")!==Gio.Credentials.new().get_unix_user()||
    (info.get_attribute_uint32("unix::mode")&0o077)!==0)throw Error("Desktop preferences require a private user directory");
  return info;
}
export function loadDesktopPreferences():DesktopPreferences{
  try{
    const dir=directory();
    checkPrivate(dir,Gio.FileType.DIRECTORY);
    const file=dir.get_child("desktop.json");
    if(checkPrivate(file,Gio.FileType.REGULAR).get_size()>32768)throw Error("Desktop preferences too large");
    const stream=file.read(null);
    try{
      const data=stream.read_bytes(32769,null).get_data();
      if(data.length>32768)throw Error("Desktop preferences too large");
      return validate(JSON.parse(new TextDecoder().decode(data)));
    }finally{stream.close(null);}
  }catch{return defaults();}
}
export function saveDesktopPreferences(value:DesktopPreferences){
  const dir=directory();
  if(GLib.mkdir_with_parents(dir.get_path(),0o700)!==0)throw Error("Desktop preference directory unavailable");
  checkPrivate(dir,Gio.FileType.DIRECTORY);
  const [saved]=dir.get_child("desktop.json").replace_contents(JSON.stringify(validate(value))+"\n",null,false,
    Gio.FileCreateFlags.PRIVATE|Gio.FileCreateFlags.REPLACE_DESTINATION,null);
  if(!saved)throw Error("Could not save desktop preferences");
}
