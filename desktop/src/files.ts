/* SPDX-License-Identifier: Apache-2.0 */
/* Native, unprivileged local file manager. Developer actions use argument vectors. */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {elI} from "./tokens.js";
import {setAppWindowIcon} from "./app-icons.js";
import {commandArguments,developerPath,executable} from "./developer-paths.js";
import {createTerminalPanel} from "./terminal-panel.js";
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
const c=elI.colors,css=new Gtk.CssProvider();
css.load_from_data("window {background:"+c.canvas+";color:"+c.text+"} entry,button,list, row {background:"+c.surface+";color:"+c.text+"} button {padding:6px 10px;border:1px solid #555;border-radius:8px} row:selected {background:#4a4a4a} row {padding:6px} .muted {color:"+c.muted+"}");
Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(),css,Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
const win=new Gtk.Window({title:"EL Files — EL-OS",default_width:920,default_height:590});
setAppWindowIcon(win,GLib.getenv("EL_OS_ROOT"),"files");
const body=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:9});body.set_border_width(12);
const header=new Gtk.Box({spacing:6});
const address=new Gtk.Entry({hexpand:true,placeholder_text:"Absolute local path"});
const filter=new Gtk.SearchEntry({placeholder_text:"Filter current folder"});
const status=new Gtk.Label({label:"Ready",xalign:0,wrap:true});
const listing=new Gtk.ListBox({selection_mode:Gtk.SelectionMode.MULTIPLE,activate_on_single_click:false});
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
function selection():Entry[]{return listing.get_selected_rows().map((row:any)=>rows.get(row)).filter(Boolean);}
function selected(){const items=selection();return items.length===1?items[0]:undefined;}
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
const terminalHost=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL});
terminalHost.set_no_show_all(true);
let terminal: ReturnType<typeof createTerminalPanel>|undefined;
type ClipboardItem={file:any;identity:string};
let clipboard:{items:ClipboardItem[];cut:boolean}|undefined;
let pasting=false;
let undoMoves:{source:any;target:any;identity:string}[]=[];
const moveFlags=Gio.FileCopyFlags.NOFOLLOW_SYMLINKS|Gio.FileCopyFlags.NO_FALLBACK_FOR_MOVE;
function checked(fn:()=>void){
  try{fn();}catch(error){status.set_text(String(error).slice(0,300));}
}
function identity(file:any){
  return file.query_info("id::file",NOFOLLOW,null).get_attribute_string("id::file");
}
function moveRecord(source:any,target:any){
  const id=identity(source);
  if(!id)throw Error("Unable to verify item identity");
  source.move(target,moveFlags,null,null);
  return {source,target,identity:id};
}
function undo(){
  if(!undoMoves.length)throw Error("There is no recent move or rename to undo");
  while(undoMoves.length){
    const {source,target,identity:id}=undoMoves[undoMoves.length-1];
    writableFolder(source.get_parent());writableFolder(target.get_parent());
    if(identity(target)!==id)throw Error("The moved item changed. Undo stopped.");
    target.move(source,moveFlags,null,null);
    undoMoves.pop();
  }
  refresh();
}
function renameSelected(){
  const item=selected(), parent=folder;
  if(!item)return;
  dialogName("Rename selected item",item.name,name=>{
    writableFolder(parent);
    const source=parent.get_child(item.name);
    developerPath(source.get_path(),item.type===Gio.FileType.DIRECTORY);
    if(name===item.name)return;
    undoMoves=[moveRecord(source,parent.get_child(safeName(name)))];
  });
}
function keepSelection(cut:boolean){
  const items=selection();
  if(!items.length)throw Error("Select a file or folder first");
  if(cut)writableFolder(folder);
  const copied=items.map(item=>{
    if(item.link||(!cut&&item.type!==Gio.FileType.REGULAR))throw Error("Copy supports regular files. Symbolic links are excluded.");
    const file=folder.get_child(item.name);
    developerPath(file.get_path(),item.type===Gio.FileType.DIRECTORY);
    const id=identity(file);if(!id)throw Error("Unable to verify item identity");
    return {file,identity:id};
  });
  clipboard={items:copied,cut};
  status.set_text(copied.length+(cut?" item(s) marked to move":" file(s) copied in EL Files"));
}
function copyFile(source:any,target:any):Promise<void>{
  return new Promise((resolve,reject)=>{
    source.copy_async(target,Gio.FileCopyFlags.NOFOLLOW_SYMLINKS,GLib.PRIORITY_DEFAULT,null,null,(_file:any,result:any)=>{
      try{source.copy_finish(result);resolve();}catch(error){reject(error);}
    });
  });
}
async function pasteFiles(){
  if(!clipboard)throw Error("Copy or cut an item in EL Files first");
  if(pasting)return;
  const destination=folder, copied=clipboard;
  writableFolder(destination);
  const {items,cut}=copied;
  for(const item of items){
    const source=item.file;
    const type=source.query_file_type(NOFOLLOW,null);
    const directory=cut&&type===Gio.FileType.DIRECTORY;
    developerPath(source.get_path(),directory);
    if(identity(source)!==item.identity)throw Error("A clipboard item changed. Select it again.");
    if(cut)writableFolder(source.get_parent());
    if(destination.equal(source.get_parent())||destination.equal(source)||destination.has_prefix(source))throw Error("Choose a different destination folder");
    if(destination.get_child(source.get_basename()).query_exists(null))throw Error("An item with that name already exists at the destination");
  }
  if(cut)undoMoves=[];
  let completed=0;
  pasting=true;
  try{
    for(const {file:source,identity:id} of items){
      const target=destination.get_child(source.get_basename());
      writableFolder(destination);
      if(identity(source)!==id)throw Error("A clipboard item changed. Select it again.");
      if(cut)undoMoves.push(moveRecord(source,target));
      else await copyFile(source,target);
      completed++;
    }
  }finally{
    pasting=false;
    if(cut&&clipboard===copied)clipboard=completed<items.length?{items:items.slice(completed),cut}:undefined;
    if(!closed&&folder.equal(destination))refresh();
  }
}
function paste(){void pasteFiles().catch(error=>{if(!closed)status.set_text(String(error).slice(0,300));});}
function confirm(text:string,action:string,apply:()=>void){
  const dialog=new Gtk.MessageDialog({transient_for:win,modal:true,buttons:Gtk.ButtonsType.CANCEL,
    message_type:Gtk.MessageType.QUESTION,text});
  dialog.add_button(action,Gtk.ResponseType.ACCEPT);
  dialog.connect("response",(_dialog:any,response:number)=>{
    dialog.destroy();
    if(response===Gtk.ResponseType.ACCEPT)checked(apply);
  });
  dialog.show_all();
}
function trash(){
  const parent=folder,items=selection();
  if(!items.length)return;
  writableFolder(parent);
  confirm("Move "+items.length+" selected item(s) to Trash?","Move to Trash",()=>{
    writableFolder(parent);
    for(const item of items){
      const path=parent.get_child(item.name);
      developerPath(path.get_path(),item.type===Gio.FileType.DIRECTORY);
    }
    try{for(const item of items)parent.get_child(item.name).trash(null);}finally{refresh();}
  });
}
function projectDirectory(item?:Entry){
  if(item?.link)throw Error("Symbolic links are not opened by developer actions");
  return developerPath(item?.type===Gio.FileType.DIRECTORY?folder.get_child(item.name).get_path():folder.get_path(),true);
}
function showTerminal(cwd:string,args?:string[]){
  developerPath(cwd,true);
  if(terminal){terminalHost.show();terminal.addTab(cwd,args);}
  else{
    terminal=createTerminalPanel(cwd,args);
    terminalHost.add(terminal.body);
    terminal.body.show_all();
    terminalHost.show();
    terminal.initial.grab_focus();
  }
}
function openTerminalWindow(cwd:string){
  const gjs=executable("gjs");
  const module=GLib.filename_from_uri(import.meta.url)[0];
  Gio.Subprocess.new([gjs,"-m",GLib.build_filenamev([GLib.path_get_dirname(module),"terminal.js"]),"--cwd",cwd],Gio.SubprocessFlags.NONE);
}
function editFile(item:Entry){
  const path=developerPath(folder.get_child(item.name).get_path(),false);
  const visual=GLib.getenv("VISUAL")?.trim(), editor=visual||GLib.getenv("EDITOR");
  if(!editor)throw Error("Set VISUAL or EDITOR in your session environment to choose an editor");
  const argv=[...commandArguments(editor),path];
  const cwd=projectDirectory();
  if(!visual){showTerminal(cwd,argv);return;}
  const launcher=new Gio.SubprocessLauncher({flags:Gio.SubprocessFlags.NONE});
  launcher.set_cwd(cwd);
  launcher.spawnv(argv);
}
function launchAgent(tool:"codex"|"claude",item?:Entry){
  const cwd=projectDirectory(item);
  let program:string;
  try{program=executable(tool);}catch{throw Error(tool+" is not installed on your session PATH. Install it from the vendor's official documentation.");}
  confirm("Open "+tool+" in "+cwd+"? Only continue if you trust this folder and its configuration.","Launch "+tool,()=>{
    showTerminal(developerPath(cwd,true),[program]);
  });
}
function contextMenu(event:any=null){
  const item=selected();
  const menu=new Gtk.Menu();
  function add(title:string,fn:()=>void){
    const entry=new Gtk.MenuItem({label:title});entry.connect("activate",()=>checked(fn));menu.append(entry);
  }
  add("Open in EL Terminal",()=>openTerminalWindow(projectDirectory(item)));
  add("Open terminal panel",()=>showTerminal(projectDirectory(item)));
  add("Open project folder",()=>navigate(projectDirectory(item)));
  if(item&&!item.link&&item.type===Gio.FileType.REGULAR)add("Open in configured editor",()=>editFile(item));
  add("Launch Codex CLI here",()=>launchAgent("codex",item));
  add("Launch Claude Code here",()=>launchAgent("claude",item));
  if(selection().length){
    add("Copy in EL Files",()=>keepSelection(false));
    add("Cut in EL Files",()=>keepSelection(true));
    add("Move to Trash",trash);
  }
  if(clipboard)add("Paste into current folder",paste);
  menu.attach_to_widget(listing,null);
  menu.connect("selection-done",()=>menu.destroy());
  menu.show_all();
  if(event)menu.popup_at_pointer(event);
  else menu.popup_at_widget(listing,Gdk.Gravity.CENTER,Gdk.Gravity.CENTER,null);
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
button(tools,"Rename",renameSelected);
button(tools,"Open",()=>{const item=selected();if(item)open(item);});
button(sidebar,"Developer actions",()=>contextMenu());
button(sidebar,"Terminal panel",()=>checked(()=>{
  if(terminalHost.get_visible())terminalHost.hide();
  else if(terminal)terminalHost.show();
  else showTerminal(projectDirectory(selected()));
}));
button(sidebar,"Home",()=>navigate(home));
for(const [title,key] of [["Documents",GLib.UserDirectory.DIRECTORY_DOCUMENTS],["Downloads",GLib.UserDirectory.DIRECTORY_DOWNLOAD],["Desktop",GLib.UserDirectory.DIRECTORY_DESKTOP]] as const){
  const path=smoke?null:GLib.get_user_special_dir(key);if(path)button(sidebar,title,()=>navigate(path));
}
if(!smoke)button(sidebar,"File system",()=>navigate("/"));
filter.connect("search-changed",render);
listing.connect("row-activated",(_l:unknown,row:any)=>{const item=rows.get(row);if(item)open(item);});
listing.add_events(Gdk.EventMask.BUTTON_PRESS_MASK);
listing.connect("button-press-event",(_list:any,event:any)=>{
  const [,which]=event.get_button();
  if(which!==3)return false;
  const [ , , y]=event.get_coords();
  const row=listing.get_row_at_y(Math.floor(y));
  if(!row?.is_selected()){listing.unselect_all();if(row)listing.select_row(row);}
  contextMenu(event);return true;
});
listing.connect("popup-menu",()=>{contextMenu();return true;});
listing.connect("key-press-event",(_list:any,event:any)=>{
  const [,key]=event.get_keyval(),[,state]=event.get_state();
  const modifiers=state&Gtk.accelerator_get_default_mod_mask();
  if(modifiers===Gdk.ModifierType.CONTROL_MASK){
    switch(key){
      case Gdk.KEY_a:listing.select_all();return true;
      case Gdk.KEY_c:checked(()=>keepSelection(false));return true;
      case Gdk.KEY_x:checked(()=>keepSelection(true));return true;
      case Gdk.KEY_v:checked(paste);return true;
      case Gdk.KEY_z:checked(undo);return true;
    }
  }
  if(modifiers===0){
    if(key===Gdk.KEY_F2){renameSelected();return true;}
    if(key===Gdk.KEY_F5){refresh();return true;}
    if(key===Gdk.KEY_Delete){checked(trash);return true;}
  }
  return false;
});
const split=new Gtk.Paned({orientation:Gtk.Orientation.VERTICAL,wide_handle:true});
split.pack1(content,true,false);split.pack2(terminalHost,true,false);
body.pack_start(header,false,false,0);body.pack_start(tools,false,false,0);body.pack_start(split,true,true,0);body.pack_start(status,false,false,0);
win.add(body);
win.connect("delete-event",()=>{
  if(!terminal?.hasRunningSessions)return false;
  confirm("Close EL Files and end its terminal sessions?","Close EL Files",()=>{win.set_focus(null);win.destroy();});
  return true;
});
win.connect("destroy",()=>{closed=true;cancel?.cancel();Gtk.main_quit();});win.show_all();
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
        makeFolder(folder,"EL project بغداد");rename(folder,"example.txt","renamed.txt");
        let rejected=false;try{rename(folder,"renamed.txt","occupied.txt");}catch{rejected=true;}
        if(!rejected)throw Error("Overwrite allowed");
        rejected=false;try{makeFolder(folder,"../escape");}catch{rejected=true;}
        if(!rejected)throw Error("Traversal name accepted");
        rejected=false;try{makeFolder(folder.get_child("link"),"escape");}catch{rejected=true;}
        if(!rejected)throw Error("Symlink mutation allowed");
        rejected=false;try{projectDirectory(entries.find(e=>e.link));}catch{rejected=true;}
        if(!rejected)throw Error("Symlink developer launch allowed");
        phase++;refresh();return GLib.SOURCE_CONTINUE;
      }
      if(phase===1){
        if(!entries.some(e=>e.name==="EL project بغداد")||!entries.some(e=>e.name==="renamed.txt"))throw Error("Mutation not reflected");
        const [,bytes]=folder.get_child("renamed.txt").load_contents(null);
        if(new TextDecoder().decode(bytes)!=="EL fixture\n")throw Error("File contents changed");
        const dir=entries.find(e=>e.name==="EL project بغداد")!;
        const cwd=projectDirectory(dir);
        const proof=GLib.build_filenamev([runtime,"files-cwd"]);
        showTerminal(cwd,["/bin/bash","--noprofile","--norc","-c",'pwd > "$1"',"el-files-test",proof]);
        navigate(cwd);phase++;return GLib.SOURCE_CONTINUE;
      }
      if(folder.get_basename()!=="EL project بغداد"||entries.length!==0)throw Error("Navigation failed");
      const proof=GLib.build_filenamev([runtime,"files-cwd"]);
      if(!GLib.file_test(proof,GLib.FileTest.EXISTS))return GLib.SOURCE_CONTINUE;
      if(new TextDecoder().decode(GLib.file_get_contents(proof)[1]).trim()!==folder.get_path())throw Error("EL Files launched in the wrong directory");
      passed=true;print("EL_FILES_SMOKE_PASS");win.set_focus(null);win.destroy();return GLib.SOURCE_REMOVE;
    }catch(error){print(String(error));Gtk.main_quit();return GLib.SOURCE_REMOVE;}
  });
}
Gtk.main();
if(smoke&&!passed)throw Error("EL Files smoke failed");
