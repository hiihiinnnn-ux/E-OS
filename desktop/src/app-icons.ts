/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import GLib from "gi://GLib";
import GdkPixbuf from "gi://GdkPixbuf?version=2.0";
const registry=Object.freeze({ai:"ai.png",engine:"engine.svg",monitor:"monitor.svg",settings:"settings.svg",browser:"browser.svg",files:"files.svg",terminal:"terminal.svg",installer:"installer.svg",tasks:"tasks.svg",devices:"devices.svg",updates:"updates.svg",notepad:"notepad.svg"});
export const iconIds=Object.freeze(Object.keys(registry));
export function loadAppIcon(root:string|null,id:string,size:number){
  if(!root||!Object.hasOwn(registry,id)||!Number.isInteger(size)||size<12||size>128)return null;
  try{return GdkPixbuf.Pixbuf.new_from_file_at_scale(GLib.build_filenamev([root,"assets","icons",registry[id]]),size,size,true);}
  catch{return null;}
}
export function appImage(root:string|null,id:string,size=22){
  const pixbuf=loadAppIcon(root,id,size);
  if(pixbuf)return Gtk.Image.new_from_pixbuf(pixbuf);
  const fallback=Gtk.Image.new_from_icon_name("application-x-executable-symbolic",Gtk.IconSize.MENU);
  fallback.set_pixel_size(size);return fallback;
}
export function setAppButtonIcon(button:any,root:string|null,id:string){
  button.set_image(appImage(root,id,22));button.set_always_show_image(true);
}
export function appMenuItem(root:string|null,id:string,title:string){
  const item=new Gtk.MenuItem();
  const row=new Gtk.Box({spacing:10});
  row.pack_start(appImage(root,id,22),false,false,0);
  row.pack_start(new Gtk.Label({label:title,xalign:0}),true,true,0);
  item.add(row);item.get_accessible().set_name(title);return item;
}
export function setAppWindowIcon(window:any,root:string|null,id:string){
  const pixbuf=loadAppIcon(root,id,64);
  if(pixbuf)window.set_icon(pixbuf);
}
