/* SPDX-License-Identifier: Apache-2.0 */
import test from "node:test";
import assert from "node:assert/strict";
import {decodeDocument,encodeDocument,createTextHistory,MAX_DOCUMENT_BYTES} from "../desktop/src/notepad-document.ts";
const bytes=(text:string)=>new TextEncoder().encode(text);
test("UTF-8 Arabic, Unicode and LF round-trip",()=>{
  const input=bytes("EL Notepad\nمرحبا بالعالم\n🙂");
  const doc=decodeDocument(input);
  assert.equal(doc.newline,"lf");assert.equal(doc.bom,false);
  assert.deepEqual(encodeDocument(doc),input);
});
test("UTF-8 BOM and Windows CRLF survive save",()=>{
  const input=bytes("\uFEFFOne\r\nTwo\r\n");
  const doc=decodeDocument(input);
  assert.deepEqual(doc,{text:"One\nTwo\n",newline:"crlf",bom:true});
  assert.deepEqual(encodeDocument(doc),input);
});
test("binary, malformed UTF-8, mixed newline and oversized input fail",()=>{
  for(const input of [bytes("a\u0000b"),new Uint8Array([0xc0,0xaf]),bytes("a\r\nb\nc"),bytes("a\rb"),new Uint8Array(MAX_DOCUMENT_BYTES+1)])
    assert.throws(()=>decodeDocument(input));
  assert.throws(()=>encodeDocument({text:"x".repeat(MAX_DOCUMENT_BYTES+1),newline:"lf",bom:false}));
});
test("undo, redo, new edits and reset preserve truthful history",()=>{
  const h=createTextHistory("a");h.record("ab");h.record("abc");
  assert.equal(h.undo(),"ab");assert.equal(h.undo(),"a");assert.equal(h.undo(),null);
  assert.equal(h.redo(),"ab");h.record("new");assert.equal(h.canRedo,false);
  assert.equal(h.undo(),"ab");h.reset("fresh");assert.equal(h.canUndo,false);assert.equal(h.value,"fresh");
});
test("history depth is bounded",()=>{
  const h=createTextHistory("0");
  for(let i=1;i<=100;i++)h.record(String(i));
  let count=0;while(h.undo()!==null)count++;
  assert.equal(count,32);
});
