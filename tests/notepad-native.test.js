/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {createNotepad} from "../build/desktop/notepad-view.js";
import {fileVersion,readDocument,writeDocument} from "../build/desktop/notepad-storage.js";
Gtk.init(null);
function eq(a,b){if(a!==b)throw Error("Expected "+b+", got "+a);}
function reject(fn){try{fn();}catch{return;}throw Error("Expected rejection");}
const dir=GLib.dir_make_tmp("el-notepad-test-XXXXXX");
const file=Gio.File.new_for_path(dir+"/notes.txt");
const link=Gio.File.new_for_path(dir+"/link.txt");
let app=null;
try{
  const doc={text:"مرحبا EL\nLine two\n",newline:"crlf",bom:true};
  eq(fileVersion(file),null);
  const etag=writeDocument(file,doc,null);
  eq(readDocument(file).document.text,doc.text);
  eq(readDocument(file).document.newline,"crlf");
  eq(readDocument(file).document.bom,true);
  app=createNotepad(file);
  app.window.show_all();
  eq(app.window.get_mapped(),true);
  app.buffer.insert(app.buffer.get_end_iter(),"Edited\n",-1);
  eq(app.history.canUndo,true);
  app.undo();eq(app.buffer.get_text(app.buffer.get_start_iter(),app.buffer.get_end_iter(),true),doc.text);
  app.redo();eq(app.history.value,doc.text+"Edited\n");
  app.find.set_text("مرحبا");app.findNext();
  eq(app.buffer.get_has_selection(),true);
  eq(app.save(),true);
  eq(readDocument(file).document.text,doc.text+"Edited\n");
  eq(readDocument(file).document.newline,"crlf");
  reject(()=>writeDocument(file,doc,etag)); // stale open-file version
  const current=fileVersion(file);
  writeDocument(file,{...doc,text:"external edit longer than existing text"},current);
  app.buffer.set_text("unsaved local edit",-1);
  eq(app.save(),false);
  eq(readDocument(file).document.text,"external edit longer than existing text");
  link.make_symbolic_link(file.get_path(),null);
  reject(()=>readDocument(link));
  reject(()=>writeDocument(link,doc,null));
  print("EL_NOTEPAD_NATIVE_PASS");
}finally{
  if(app)app.window.destroy();
  for(const target of [link,file])try{target.delete(null);}catch{}
  Gio.File.new_for_path(dir).delete(null);
}
