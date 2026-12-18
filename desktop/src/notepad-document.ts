/* SPDX-License-Identifier: Apache-2.0 */
export const MAX_DOCUMENT_BYTES=2*1024*1024;
export type TextDocument={text:string;newline:"lf"|"crlf";bom:boolean};

export function decodeDocument(bytes:Uint8Array):TextDocument{
  if(bytes.length>MAX_DOCUMENT_BYTES)throw Error("File exceeds the 2 MiB text limit");
  const bom=bytes.length>=3&&bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf;
  const raw=new TextDecoder("utf-8",{fatal:true}).decode(bom?bytes.subarray(3):bytes);
  if(raw.includes("\u0000"))throw Error("Binary text is not supported");
  const crlf=raw.includes("\r\n"),remainder=raw.replace(/\r\n/g,"");
  if(remainder.includes("\r")||(crlf&&remainder.includes("\n")))throw Error("Mixed or legacy line endings are not supported");
  return {text:crlf?raw.replace(/\r\n/g,"\n"):raw,newline:crlf?"crlf":"lf",bom};
}
export function encodeDocument(document:TextDocument):Uint8Array{
  if(document.text.includes("\u0000")||document.text.includes("\r"))throw Error("Unsupported text characters or line endings");
  const text=document.newline==="crlf"?document.text.replace(/\n/g,"\r\n"):document.text;
  const encoded=new TextEncoder().encode((document.bom?"\uFEFF":"")+text);
  if(encoded.length>MAX_DOCUMENT_BYTES)throw Error("File exceeds the 2 MiB text limit");
  return encoded;
}

/* Small, bounded local undo/redo history: no disk persistence or telemetry. */
export function createTextHistory(initial:string){
  const limit=1024*1024,depth=32;
  let value=initial,undo:string[]=[],redo:string[]=[];
  function push(stack:string[],text:string){
    if(text.length>limit){stack.length=0;return;}
    stack.push(text);
    let total=stack.reduce((sum,x)=>sum+x.length,0);
    while(stack.length>depth||total>limit)total-=stack.shift()!.length;
  }
  return {
    get value(){return value;},
    get canUndo(){return undo.length>0;},
    get canRedo(){return redo.length>0;},
    record(next:string){if(next===value)return;push(undo,value);redo=[];value=next;},
    reset(next:string){value=next;undo=[];redo=[];},
    undo(){if(!undo.length)return null;push(redo,value);value=undo.pop()!;return value;},
    redo(){if(!redo.length)return null;push(undo,value);value=redo.pop()!;return value;},
  };
}
