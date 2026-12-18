/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {setAppWindowIcon} from "./app-icons.js";
import {elI} from "./tokens.js";
import {createTextHistory} from "./notepad-document.js";
import type {TextDocument} from "./notepad-document.js";
import {fileVersion,readDocument,writeDocument} from "./notepad-storage.js";

export function createNotepad(initialFile?:any){
  const window=new Gtk.Window({title:"Untitled — EL Notepad",default_width:820,default_height:580});
  setAppWindowIcon(window,GLib.getenv("EL_OS_ROOT")||"/opt/el-os","notepad");
  const body=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:8,margin:12});
  const toolbar=new Gtk.Box({spacing:6});
  const editor=new Gtk.TextView({monospace:true,wrap_mode:Gtk.WrapMode.NONE,left_margin:10,right_margin:10,top_margin:8,bottom_margin:8});
  const buffer=editor.get_buffer(),scroll=new Gtk.ScrolledWindow({hexpand:true,vexpand:true});
  scroll.add(editor);
  const status=new Gtk.Label({label:"",xalign:0,wrap:true});
  const message=new Gtk.Label({label:"",xalign:0,wrap:true});
  const find=new Gtk.SearchEntry({placeholder_text:"Find text (case-sensitive)"});
  const searchBox=new Gtk.Box({spacing:6});searchBox.pack_start(find,true,true,0);
  const history=createTextHistory("");
  let document:TextDocument={text:"",newline:"lf",bom:false};
  let file:any=null,etag:string|null=null,saved="",updating=false;
  function text(){return buffer.get_text(buffer.get_start_iter(),buffer.get_end_iter(),true);}
  function showError(error:unknown){message.set_text(String(error));}
  function refresh(){
    const value=text(),dirty=value!==saved;
    window.set_title((file?file.get_basename():"Untitled")+(dirty?" *":"")+" — EL Notepad");
    const iter=buffer.get_iter_at_mark(buffer.get_insert());
    status.set_text("Line "+(iter.get_line()+1)+", Col "+(iter.get_line_offset()+1)+"  ·  "+buffer.get_char_count()+" characters  ·  UTF-8"+(document.bom?" BOM":"")+"  ·  "+document.newline.toUpperCase()+(dirty?"  ·  Unsaved":""));
    undoButton.set_sensitive(history.canUndo);redoButton.set_sensitive(history.canRedo);
  }
  function setText(value:string,reset:boolean){
    updating=true;try{buffer.set_text(value,-1);}finally{updating=false;}
    if(reset)history.reset(value);
    refresh();
  }
  function choose(action:number){
    const dialog=new Gtk.FileChooserDialog({title:action===Gtk.FileChooserAction.OPEN?"Open text file":"Save text file",transient_for:window,modal:true,action});
    dialog.set_local_only(true);
    dialog.add_button("Cancel",Gtk.ResponseType.CANCEL);
    dialog.add_button(action===Gtk.FileChooserAction.OPEN?"Open":"Save",Gtk.ResponseType.ACCEPT);
    if(action===Gtk.FileChooserAction.SAVE)dialog.set_current_name(file?file.get_basename():"Untitled.txt");
    try{return dialog.run()===Gtk.ResponseType.ACCEPT?dialog.get_file():null;}
    finally{dialog.destroy();}
  }
  function confirm(question:string,accept:string){
    const d=new Gtk.MessageDialog({transient_for:window,modal:true,message_type:Gtk.MessageType.WARNING,buttons:Gtk.ButtonsType.CANCEL,text:question});
    d.add_button(accept,Gtk.ResponseType.ACCEPT);
    try{return d.run()===Gtk.ResponseType.ACCEPT;}finally{d.destroy();}
  }
  function save(as=false){
    try{
      const destination=as||!file?choose(Gtk.FileChooserAction.SAVE):file;
      if(!destination)return false;
      const same=!!file&&destination.equal(file);
      const expected=same?etag:fileVersion(destination);
      if(!same&&expected!==null&&!confirm("Replace the selected existing file?","Replace"))return false;
      const next=writeDocument(destination,{...document,text:text()},expected);
      file=destination;etag=next;saved=text();message.set_text("Saved");refresh();return true;
    }catch(error){showError(error);return false;}
  }
  function mayLeave(){
    if(text()===saved)return true;
    const d=new Gtk.MessageDialog({transient_for:window,modal:true,message_type:Gtk.MessageType.WARNING,buttons:Gtk.ButtonsType.NONE,text:"Save changes before leaving this document?"});
    d.add_button("Cancel",Gtk.ResponseType.CANCEL);
    d.add_button("Discard",Gtk.ResponseType.REJECT);
    d.add_button("Save",Gtk.ResponseType.ACCEPT);
    let answer:number;
    try{answer=d.run();}finally{d.destroy();}
    return answer===Gtk.ResponseType.REJECT||(answer===Gtk.ResponseType.ACCEPT&&save());
  }
  function openFile(selected:any){
    const loaded=readDocument(selected);
    file=selected;etag=loaded.etag;document=loaded.document;saved=document.text;
    setText(document.text,true);message.set_text("Opened");
  }
  function newFile(){if(!mayLeave())return;file=null;etag=null;document={text:"",newline:"lf",bom:false};saved="";setText("",true);message.set_text("");}
  function open(){if(!mayLeave())return;const selected=choose(Gtk.FileChooserAction.OPEN);if(selected){try{openFile(selected);}catch(error){showError(error);}}}
  function undo(){const value=history.undo();if(value!==null)setText(value,false);}
  function redo(){const value=history.redo();if(value!==null)setText(value,false);}
  function findNext(){
    const query=find.get_text();
    if(!query)return;
    const value=text(),cursor=buffer.get_iter_at_mark(buffer.get_insert()).get_offset();
    const prefix=Array.from(value).slice(0,cursor).join("").length;
    let index=value.indexOf(query,prefix);if(index<0)index=value.indexOf(query);
    if(index<0){message.set_text("Text not found");return;}
    const from=Array.from(value.slice(0,index)).length,to=from+Array.from(query).length;
    const start=buffer.get_iter_at_offset(from),end=buffer.get_iter_at_offset(to);
    buffer.select_range(end,start);editor.scroll_to_iter(start,0.1,false,0,0);message.set_text("Match selected");
  }
  function action(parent:any,name:string,handler:()=>void){
    const b=new Gtk.Button({label:name});b.connect("clicked",handler);parent.pack_start(b,false,false,0);return b;
  }
  action(toolbar,"New",newFile);action(toolbar,"Open",open);action(toolbar,"Save",()=>{save();});action(toolbar,"Save As",()=>{save(true);});
  const undoButton=action(toolbar,"Undo",undo),redoButton=action(toolbar,"Redo",redo);
  const wrap=new Gtk.CheckButton({label:"Wrap"});wrap.connect("toggled",()=>editor.set_wrap_mode(wrap.get_active()?Gtk.WrapMode.WORD_CHAR:Gtk.WrapMode.NONE));
  toolbar.pack_end(wrap,false,false,0);
  action(searchBox,"Find next",findNext);find.connect("activate",findNext);
  body.pack_start(toolbar,false,false,0);body.pack_start(searchBox,false,false,0);body.pack_start(scroll,true,true,0);
  body.pack_start(message,false,false,0);body.pack_start(status,false,false,0);window.add(body);
  buffer.connect("changed",()=>{if(!updating){history.record(text());message.set_text("");refresh();}});
  buffer.connect("mark-set",()=>{if(!updating)refresh();});
  window.connect("key-press-event",(_w:any,event:any)=>{
    const [,key]=event.get_keyval(),[,state]=event.get_state();
    if(!(state&Gdk.ModifierType.CONTROL_MASK)||(state&Gdk.ModifierType.MOD1_MASK))return false;
    const lower=Gdk.keyval_to_lower(key),shift=!!(state&Gdk.ModifierType.SHIFT_MASK);
    if(lower===Gdk.KEY_n)newFile();else if(lower===Gdk.KEY_o)open();else if(lower===Gdk.KEY_s)save(shift);
    else if(lower===Gdk.KEY_z){if(shift)redo();else undo();}else if(lower===Gdk.KEY_y)redo();
    else if(lower===Gdk.KEY_f)find.grab_focus();else return false;
    return true;
  });
  window.connect("delete-event",()=>!mayLeave());
  if(initialFile){try{openFile(initialFile);}catch(error){showError(error);}}
  refresh();return {window,buffer,editor,status,message,find,findNext,undo,redo,openFile,save,newFile,history};
}
export function runNotepad(args:string[]){
  if(args.length>1||(args.length===1&&!GLib.path_is_absolute(args[0])))throw Error("Usage: EL Notepad [ABSOLUTE_LOCAL_FILE]");
  if(Gio.Credentials.new().get_unix_user()===0)throw Error("Refusing root editor");
  GLib.set_prgname("space.elos.Notepad");
  Gtk.init(null);
  const css=new Gtk.CssProvider();
  css.load_from_data("window{background-color:"+elI.colors.canvas+";color:"+elI.colors.text+";} textview text,entry{background-color:"+elI.colors.surface+";color:"+elI.colors.text+";} button{background-image:none;background-color:"+elI.colors.raised+";color:"+elI.colors.text+";border-radius:12px;padding:6px 10px;}");
  Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(),css,Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
  const app=createNotepad(args.length?Gio.File.new_for_path(args[0]):undefined);
  app.window.connect("destroy",()=>Gtk.main_quit());app.window.show_all();app.editor.grab_focus();Gtk.main();
}
