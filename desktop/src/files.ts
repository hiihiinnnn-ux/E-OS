/* SPDX-License-Identifier: Apache-2.0 */
/* Native, unprivileged local file manager. No shell commands or executable launch. */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {elGlass} from "./tokens.js";
import {setAppWindowIcon} from "./app-icons.js";
declare const ARGV:string[];
declare function print(message:string):void;
const smoke=ARGV.length===1&&ARGV[0]==="--smoke";
if(ARGV.length&&!smoke)throw Error("Unknown option");
if(new Gio.Credentials().get_unix_user()===0)throw Error("Refusing root file manager");
const fixture=GLib.getenv("EL_FILES_TEST_ROOT");
const runtime=GLib.getenv("XDG_RUNTIME_DIR");
if(smoke&&(!runtime||fixture!==GLib.build_filenamev([runtime,"files-fixture"])))throw Error("Use isolated test harness");
const home=smoke?fixture:GLib.get_home_dir();
const NOFOLLOW=Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS;
const attrs="standard::name,standard::display-name,standard::type,standard::size,standard::is-symlink";
const MAX=500,PREVIEW=32768;
function safeName(name:string){
  if(!name||name==="."||name===".."||name.includes("/")||/[\x00-\x1f\x7f]/.test(name)||new TextEncoder().encode(name).length>255)throw Error("Enter a valid single file name");
  return name;
}
function local(path:string){
  if(!path.startsWith("/")||path.includes("\0"))throw Error("Use an absolute local path");
  return Gio.File.new_for_path(GLib.canonicalize_filename(path,null));
}
function writableFolder(folder:any){
  const path=folder.get_path();
  if(!path||!(path===home||path.startsWith(home+"/")))throw Error("Changes are limited to your home folder");
  // Refuse symlink components before mutations. This is a conservative UX guard,
  // not a security sandbox against concurrent same-user filesystem changes.
  let current=Gio.File.new_for_path("/");
  for(const part of path.split("/").filter(Boolean)){
    current=current.get_child(part);
    if(current.query_file_type(NOFOLLOW,null)!==Gio.FileType.DIRECTORY)throw Error("Folder path is unavailable or contains a symbolic link");
  }
}
function makeFolder(folder:any,name:string){
  writableFolder(folder);folder.get_child(safeName(name)).make_directory(null);
}
function rename(folder:any,old:string,name:string){
  writableFolder(folder);
  const source=folder.get_child(safeName(old));
  const kind=source.query_file_type(NOFOLLOW,null);
  if(kind!==Gio.FileType.REGULAR&&kind!==Gio.FileType.DIRECTORY)throw Error("Only regular files and folders can be renamed");
  // No OVERWRITE flag. Existing destinations fail instead of replacing data.
  source.move(folder.get_child(safeName(name)),Gio.FileCopyFlags.NOFOLLOW_SYMLINKS,null,null);
}
Gtk.init(null);
const c=elGlass.colors,css=new Gtk.CssProvider();
css.load_from_data("window {background:"+c.canvas+";color:"+c.text+"} entry,button,list, row {background:"+c.surface+";color:"+c.text+"} button {padding:6px 10px;border:1px solid #555;border-radius:8px} row:selected {background:#4a4a4a} row {padding:6px} .muted {color:"+c.muted+"}");
Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(),css,Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
const win=new Gtk.Window({title:"EL Files — EL-OS",default_width:920,default_height:590});
setAppWindowIcon(win,GLib.getenv("EL_OS_ROOT"),"files");
const body=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:9});body.set_border_width(12);
const header=new Gtk.Box({spacing:6});
const address=new Gtk.Entry({hexpand:true,placeholder_text:"Absolute local path"});
const filter=new Gtk.SearchEntry({placeholder_text:"Filter current folder"});
const status=new Gtk.Label({label:"Ready",xalign:0,wrap:true});
const listing=new Gtk.ListBox({selection_mode:Gtk.SelectionMode.SINGLE,activate_on_single_click:false});
const scroll=new Gtk.ScrolledWindow({hexpand:true,vexpand:true});scroll.add(listing);
const sidebar=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:6});
const content=new Gtk.Box({spacing:12});
content.pack_start(sidebar,false,false,0);content.pack_start(scroll,true,true,0);
let folder=local(home),cancel:any=null,serial=0,closed=false,loaded=false;
let back:string[]=[],forward:string[]=[];
type Entry={name:string,display:string,type:number,size:number,link:boolean};
let entries:Entry[]=[];
const rows=new Map<any,Entry>();
function button(parent:any,title:string,action:()=>void){
  const b=new Gtk.Button({label:title});b.connect("clicked",action);parent.pack_start(b,false,false,0);return b;
}
function selected(){return rows.get(listing.get_selected_row());}
function render(){
  for(const row of listing.get_children())row.destroy();
  rows.clear();
  const q=filter.get_text().toLowerCase();
  for(const item of entries){
    if(q&&!item.display.toLowerCase().includes(q))continue;
    const row=new Gtk.ListBoxRow(),box=new Gtk.Box({spacing:12});
    const icon=Gtk.Image.new_from_icon_name(item.link?"emblem-symbolic-link":item.type===Gio.FileType.DIRECTORY?"folder":"text-x-generic",Gtk.IconSize.MENU);
    const name=new Gtk.Label({label:item.display,xalign:0,hexpand:true,ellipsize:3});
    const detail=new Gtk.Label({label:item.link?"Link (not followed)":item.type===Gio.FileType.DIRECTORY?"Folder":item.type===Gio.FileType.REGULAR?GLib.format_size(item.size):"Special file",xalign:1});
    box.pack_start(icon,false,false,0);box.pack_start(name,true,true,0);box.pack_end(detail,false,false,0);row.add(box);
    rows.set(row,item);listing.add(row);
  }
  listing.show_all();
}
function refresh(){
  if(cancel)cancel.cancel();
  const id=++serial,token=new Gio.Cancellable();cancel=token;loaded=false;entries=[];render();
  status.set_text("Reading folder…");
  const target=folder;
  const fail=(error:unknown)=>{if(!closed&&id===serial)status.set_text("Cannot read folder: "+String(error).slice(0,300));};
  target.enumerate_children_async(attrs,NOFOLLOW,GLib.PRIORITY_DEFAULT,token,(_f:unknown,result:any)=>{
    let en:any;try{en=target.enumerate_children_finish(result);}catch(error){fail(error);return;}
    const all:Entry[]=[];
    function finish(more:boolean){
      en.close_async(GLib.PRIORITY_DEFAULT,null,(_e:unknown,r:any)=>{try{en.close_finish(r);}catch{}});
      if(closed||id!==serial)return;
      entries=all.sort((a,b)=>Number(b.type===Gio.FileType.DIRECTORY)-Number(a.type===Gio.FileType.DIRECTORY)||a.display.localeCompare(b.display));
      loaded=true;render();status.set_text(entries.length+" items"+(more?" · first 500 shown; navigate to a smaller folder for complete listing":""));
    }
    function next(){
      en.next_files_async(64,GLib.PRIORITY_DEFAULT,token,(_e:unknown,r:any)=>{
        try{
          const batch=en.next_files_finish(r);
          if(!batch.length){finish(false);return;}
          for(const info of batch){
            if(all.length===MAX){finish(true);return;}
            all.push({name:info.get_name(),display:info.get_display_name(),type:info.get_file_type(),size:info.get_size(),link:info.get_is_symlink()});
          }
          next();
        }catch(error){try{en.close(null);}catch{}fail(error);}
      });
    }
    next();
  });
}
function navigate(path:string,record=true){
  try{
    const dest=local(path);
    if(dest.query_file_type(NOFOLLOW,null)!==Gio.FileType.DIRECTORY)throw Error("Not a directory (symbolic links are not opened)");
    if(record&&dest.get_path()!==folder.get_path()){back.push(folder.get_path());forward=[];if(back.length>100)back.shift();}
    folder=dest;address.set_text(folder.get_path());filter.set_text("");refresh();
  }catch(error){status.set_text(String(error).slice(0,300));}
}
function dialogName(title:string,initial:string,apply:(value:string)=>void){
  const dialog=new Gtk.Dialog({title,transient_for:win,modal:true});
  dialog.add_button("Cancel",Gtk.ResponseType.CANCEL);dialog.add_button("Confirm",Gtk.ResponseType.OK);
  const entry=new Gtk.Entry({text:initial,activates_default:true});dialog.get_content_area().add(entry);dialog.set_default_response(Gtk.ResponseType.OK);
  dialog.connect("response",(_d:unknown,response:number)=>{
    if(response===Gtk.ResponseType.OK){try{apply(entry.get_text());refresh();}catch(error){status.set_text(String(error).slice(0,300));}}
    dialog.destroy();
  });dialog.show_all();
}
function open(item:Entry){
  if(item.link){status.set_text("Symbolic links are not opened in this preview");return;}
  const file=folder.get_child(item.name);
  if(item.type===Gio.FileType.DIRECTORY){navigate(file.get_path());return;}
  if(item.type!==Gio.FileType.REGULAR){status.set_text("Special files cannot be opened");return;}
  // Only bounded text previews. Never execute a file or open an external URI.
  try{
    if(file.query_file_type(NOFOLLOW,null)!==Gio.FileType.REGULAR)throw Error("File changed; refresh");
    const stream=file.read(null);let bytes;
    try{bytes=stream.read_bytes(PREVIEW,null).get_data();}finally{stream.close(null);}
    let text:string;
    try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{text="Binary or non-UTF-8 file. Preview unavailable.";}
    if(text.includes("\0"))text="Binary file. Preview unavailable.";
    const d=new Gtk.Dialog({title:item.display+" — Read-only preview",transient_for:win,modal:true,default_width:640,default_height:420});
    d.add_button("Close",Gtk.ResponseType.CLOSE);
    const view=new Gtk.TextView({editable:false,cursor_visible:false,monospace:true,wrap_mode:Gtk.WrapMode.WORD_CHAR});
    view.get_buffer().set_text(text+(item.size>PREVIEW?"\n\n[Preview limited to 32 KiB]":""),-1);
    const s=new Gtk.ScrolledWindow({hexpand:true,vexpand:true});s.add(view);d.get_content_area().pack_start(s,true,true,0);
    d.connect("response",()=>d.destroy());d.show_all();
  }catch(error){status.set_text(String(error).slice(0,300));}
}
button(header,"Back",()=>{if(back.length){const path=back.pop()!;forward.push(folder.get_path());navigate(path,false);}});
button(header,"Forward",()=>{if(forward.length){const path=forward.pop()!;back.push(folder.get_path());navigate(path,false);}});
button(header,"Up",()=>{const p=folder.get_parent();if(p)navigate(p.get_path());});
header.pack_start(address,true,true,0);address.connect("activate",()=>navigate(address.get_text()));
button(header,"Go",()=>navigate(address.get_text()));button(header,"Refresh",refresh);
const tools=new Gtk.Box({spacing:8});tools.pack_start(filter,true,true,0);
button(tools,"New folder",()=>dialogName("Create folder","New folder",name=>makeFolder(folder,name)));
button(tools,"Rename",()=>{const item=selected();if(item)dialogName("Rename selected item",item.name,name=>rename(folder,item.name,name));});
button(tools,"Open",()=>{const item=selected();if(item)open(item);});
button(sidebar,"Home",()=>navigate(home));
for(const [title,key] of [["Documents",GLib.UserDirectory.DIRECTORY_DOCUMENTS],["Downloads",GLib.UserDirectory.DIRECTORY_DOWNLOAD],["Desktop",GLib.UserDirectory.DIRECTORY_DESKTOP]] as const){
  const path=smoke?null:GLib.get_user_special_dir(key);if(path)button(sidebar,title,()=>navigate(path));
}
if(!smoke)button(sidebar,"File system",()=>navigate("/"));
filter.connect("search-changed",render);
listing.connect("row-activated",(_l:unknown,row:any)=>{const item=rows.get(row);if(item)open(item);});
body.pack_start(header,false,false,0);body.pack_start(tools,false,false,0);body.pack_start(content,true,true,0);body.pack_start(status,false,false,0);
win.add(body);win.connect("destroy",()=>{closed=true;cancel?.cancel();Gtk.main_quit();});win.show_all();
navigate(home,false);
let passed=false;
if(smoke){
  let phase=0,ticks=0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT,100,()=>{
    try{
      if(++ticks>200)throw Error("Files smoke timeout");
      if(!loaded||!win.get_mapped())return GLib.SOURCE_CONTINUE;
      if(phase===0){
        if(!entries.some(e=>e.name==="example.txt"&&e.type===Gio.FileType.REGULAR)||!entries.some(e=>e.name==="link"&&e.link))throw Error("Fixture listing failed");
        filter.set_text("example");render();if(rows.size!==1)throw Error("Filter failed");
        filter.set_text("");render();
        makeFolder(folder,"created");rename(folder,"example.txt","renamed.txt");
        let rejected=false;try{rename(folder,"renamed.txt","occupied.txt");}catch{rejected=true;}
        if(!rejected)throw Error("Overwrite allowed");
        rejected=false;try{makeFolder(folder,"../escape");}catch{rejected=true;}
        if(!rejected)throw Error("Traversal name accepted");
        rejected=false;try{makeFolder(folder.get_child("link"),"escape");}catch{rejected=true;}
        if(!rejected)throw Error("Symlink mutation allowed");
        phase++;refresh();return GLib.SOURCE_CONTINUE;
      }
      if(phase===1){
        if(!entries.some(e=>e.name==="created")||!entries.some(e=>e.name==="renamed.txt"))throw Error("Mutation not reflected");
        const [,bytes]=folder.get_child("renamed.txt").load_contents(null);
        if(new TextDecoder().decode(bytes)!=="EL fixture\n")throw Error("File contents changed");
        navigate(folder.get_child("created").get_path());phase++;return GLib.SOURCE_CONTINUE;
      }
      if(folder.get_basename()!=="created"||entries.length!==0)throw Error("Navigation failed");
      passed=true;print("EL_FILES_SMOKE_PASS");Gtk.main_quit();return GLib.SOURCE_REMOVE;
    }catch(error){print(String(error));Gtk.main_quit();return GLib.SOURCE_REMOVE;}
  });
}
Gtk.main();
if(smoke&&!passed)throw Error("EL Files smoke failed");
