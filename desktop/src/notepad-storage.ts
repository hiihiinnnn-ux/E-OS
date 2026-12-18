/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {decodeDocument,encodeDocument,MAX_DOCUMENT_BYTES} from "./notepad-document.js";
import type {TextDocument} from "./notepad-document.js";

const attrs="standard::type,standard::size,etag::value";
function local(file:any){
  if(!file?.is_native()||!file.get_path())throw Error("Only local files are supported");
}
export function fileVersion(file:any):string|null{
  local(file);
  try{
    const info=file.query_info(attrs,Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,null);
    if(info.get_file_type()!==Gio.FileType.REGULAR)throw Error("Only regular, non-symlink files are supported");
    const etag=info.get_etag();
    if(!etag)throw Error("Cannot verify the existing file version");
    return etag;
  }catch(error){
    if(error instanceof GLib.Error&&error.matches(Gio.io_error_quark(),Gio.IOErrorEnum.NOT_FOUND))return null;
    throw error;
  }
}
export function readDocument(file:any):{document:TextDocument;etag:string}{
  const etag=fileVersion(file);
  if(etag===null)throw Error("File not found");
  const stream=file.read(null);
  try{
    const info=stream.query_info(attrs,null);
    if(info.get_file_type()!==Gio.FileType.REGULAR||info.get_size()>MAX_DOCUMENT_BYTES||info.get_etag()!==etag)
      throw Error("File is too large or changed during opening");
    let count=0;
    const chunks:Uint8Array[]=[];
    while(count<=MAX_DOCUMENT_BYTES){
      const data=stream.read_bytes(Math.min(65536,MAX_DOCUMENT_BYTES+1-count),null).get_data();
      if(!data?.length)break;
      count+=data.length;
      if(count>MAX_DOCUMENT_BYTES)throw Error("File exceeds the 2 MiB text limit");
      chunks.push(data);
    }
    if(fileVersion(file)!==etag)throw Error("File changed while opening");
    const bytes=new Uint8Array(count);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return {document:decodeDocument(bytes),etag};
  }finally{stream.close(null);}
}
export function writeDocument(file:any,document:TextDocument,expected:string|null):string{
  const bytes=encodeDocument(document);
  if(fileVersion(file)!==expected)throw Error("File changed outside Notepad; use Save As to keep your changes");
  if(expected!==null){
    // ETag protects against edits between our check and replacement. The flag
    // avoids following a final-component symlink if the path is exchanged.
    const [ok,next]=file.replace_contents(bytes,expected,false,Gio.FileCreateFlags.REPLACE_DESTINATION,null);
    if(!ok||!next)throw Error("Could not verify the saved file");
    return next;
  }
  // Exclusive creation: never overwrite a file that appeared after selection.
  const stream=file.create(Gio.FileCreateFlags.PRIVATE,null);
  try{
    const [ok,written]=stream.write_all(bytes,null);
    if(!ok||written!==bytes.length)throw Error("Incomplete write");
  }finally{stream.close(null);}
  const next=fileVersion(file);
  if(next===null)throw Error("New file could not be verified");
  return next;
}
