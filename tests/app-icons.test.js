import Gtk from "gi://Gtk?version=3.0";
import GLib from "gi://GLib";
import {iconIds,loadAppIcon,appImage,appMenuItem,setAppButtonIcon,setAppWindowIcon} from "../build/desktop/app-icons.js";
Gtk.init(null);
const root=GLib.get_current_dir();
for(const id of iconIds){
  const p=loadAppIcon(root,id,32);
  if(!p||p.get_width()!==32||p.get_height()!==32)throw Error("Missing icon "+id);
}
if(loadAppIcon(root,"../ai",32)!==null||loadAppIcon(root,"ai",2048)!==null||loadAppIcon("/nonexistent","ai",22)!==null)throw Error("Invalid lookup accepted");
const b=new Gtk.Button({label:"EL AI"});setAppButtonIcon(b,root,"ai");
if(!b.get_image().get_pixbuf()||!b.get_always_show_image())throw Error("Button icon missing");
const item=appMenuItem(root,"ai","EL AI");
if(item.get_accessible().accessible_name!=="EL AI")throw Error("Accessible label missing");
const win=new Gtk.Window();win.add(b);setAppWindowIcon(win,root,"ai");
win.show_all();if(!win.get_icon()||!b.get_image().get_mapped())throw Error("Native window or taskbar icon missing");
const fallback=appImage("/nonexistent","unknown");
if(fallback.get_storage_type()!==Gtk.ImageType.ICON_NAME||fallback.get_icon_name()[0]!=="application-x-executable-symbolic")throw Error("Fallback icon missing");
win.destroy();item.destroy();print("EL_APP_ICONS_PASS");
