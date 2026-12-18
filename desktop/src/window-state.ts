/* SPDX-License-Identifier: Apache-2.0 */
export type Rect = {x: number; y: number; width: number; height: number};
export type DesktopWindow = {
  id: number; title: string; appId: string; wmClass: string; pid: number;
  focused: boolean; floating: boolean; minimized: boolean; fullscreen: boolean;
  workspaceId: number; rect: Rect;
};
export type Workspace = {id: number; name: string; output: string; focused: boolean; rect: Rect};
export type DisplayMode = {width: number; height: number; refresh: number};
export type DisplayOutput = {name: string; active: boolean; make: string; model: string;
  rect: Rect; scale: number; transform: string; current: DisplayMode | null; modes: DisplayMode[]};
export type DesktopState = {windows: DesktopWindow[]; workspaces: Workspace[]; outputs: DisplayOutput[]};

type Raw = Record<string, unknown>;
function object(value: unknown): Raw {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid compositor object");
  return value as Raw;
}
export function validId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw Error("Invalid compositor number");
  return value;
}
function rect(value: unknown): Rect {
  const r = object(value);
  return {x: integer(r.x,-100000,100000), y: integer(r.y,-100000,100000),
    width: integer(r.width,0,100000), height: integer(r.height,0,100000)};
}
function string(value: unknown, limit = 512): string {
  return typeof value === "string" ? value.slice(0,limit).replace(/[\x00-\x1f\x7f]/g," ") : "";
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 4096) throw Error("Invalid compositor array");
  return value;
}
export function parseTree(value: unknown): Pick<DesktopState,"windows"|"workspaces"> {
  const windows: DesktopWindow[] = [], workspaces: Workspace[] = [];
  const ids = new Set<number>();
  let count = 0;
  function visit(value: unknown, output: string, workspace: Workspace | undefined, floating: boolean, hidden: boolean, depth: number) {
    if (++count > 20000 || depth > 80) throw Error("Compositor tree is too large");
    const node = object(value);
    if (!validId(node.id) || ids.has(node.id)) throw Error("Invalid compositor container ID");
    ids.add(node.id);
    const name = string(node.name);
    if (node.type === "output") output = name;
    hidden ||= name === "__i3_scratch" && node.type === "workspace";
    if (node.type === "workspace") {
      if(typeof node.name!=="string"||node.name.length>512)throw Error("Invalid workspace name");
      workspace = {id:node.id,name:node.name,output,focused:node.focused === true,rect:rect(node.rect)};
      if (!hidden && output !== "__i3") workspaces.push(workspace);
    }
    const appId = string(node.app_id), properties = node.window_properties;
    const wmClass = properties && typeof properties === "object" ? string(object(properties).class) : "";
    // The pid alone is insufficient to identify layout containers.
    if (workspace && (node.type === "con" || node.type === "floating_con") &&
        (appId || wmClass || validId(node.window) || validId(node.pid))) {
      const window: DesktopWindow = {id:node.id,title:name||appId||wmClass||"Untitled window",
        appId,wmClass,pid:validId(node.pid)?node.pid:0,focused:!hidden&&node.focused===true,
        floating:floating||node.type==="floating_con",minimized:hidden,
        fullscreen:node.fullscreen_mode===1||node.fullscreen_mode===2,workspaceId:workspace.id,rect:rect(node.rect)};
      windows.push(window);
      if (window.focused) workspace.focused = true;
    }
    const children = [...array(node.nodes),...array(node.floating_nodes)];
    const order = Array.isArray(node.focus) ? node.focus : [];
    const preferred = order.map(id=>children.find(child=>object(child).id===id)).filter(child=>child!==undefined);
    for (const child of new Set([...preferred,...children])) {
      visit(child,output,workspace,floating||array(node.floating_nodes).includes(child),hidden,depth+1);
    }
  }
  if (object(value).type !== "root") throw Error("Expected compositor tree root");
  visit(value,"",undefined,false,false,0);
  return {windows,workspaces};
}

function mode(value: unknown): DisplayMode {
  const m=object(value);
  return {width:integer(m.width,1,32768),height:integer(m.height,1,32768),refresh:integer(m.refresh,0,1000000)};
}
export function parseOutputs(value: unknown): DisplayOutput[] {
  const names=new Set<string>();
  return array(value).map(item=>{
    const o=object(item),name=string(o.name,128);
    if (!/^[A-Za-z0-9_.:-]+$/.test(name)||names.has(name)) throw Error("Invalid output name");
    names.add(name);
    const active=o.active===true, scale=o.scale;
    if (active && (typeof scale!=="number"||!Number.isFinite(scale)||scale<=0||scale>16)) throw Error("Invalid output scale");
    return {name,active,make:string(o.make),model:string(o.model),rect:rect(o.rect),
      scale:active?scale as number:1,transform:string(o.transform),current:o.current_mode?mode(o.current_mode):null,
      modes:array(o.modes??[]).map(mode)};
  });
}
export function workspaceArgument(name: string): string {
  // Sway's command grammar interprets separators even when supplied as argv.
  if (!/^[\p{L}\p{N} _.:-]{1,64}$/u.test(name)||name.startsWith("__")||!name.trim()) throw Error("Unsupported workspace name");
  return '"' + name + '"';
}
export function windowCriterion(id: number): string {
  if (!validId(id)) throw Error("Invalid window ID");
  return "[con_id=" + id + "]";
}
export function snapRect(area: Rect, action: "left"|"right"|"maximize"|"top-left"|"top-right"|"bottom-left"|"bottom-right"): Rect {
  const half=Math.floor(area.width/2),mid=Math.floor(area.height/2);
  if (action==="maximize") return {...area};
  const right=action.endsWith("right"), bottom=action.startsWith("bottom"), quarter=action.includes("-");
  return {x:area.x+(right?half:0),y:area.y+(bottom?mid:0),width:right?area.width-half:half,
    height:quarter?(bottom?area.height-mid:mid):area.height};
}
export function validateArrangement(target:DisplayOutput,outputs:DisplayOutput[]){
  if(!target.current)throw Error("Display mode unavailable");
  const rotated=["90","270","flipped-90","flipped-270"].includes(target.transform);
  const width=Math.round((rotated?target.current.height:target.current.width)/target.scale);
  const height=Math.round((rotated?target.current.width:target.current.height)/target.scale);
  const {x,y}=target.rect;
  for(const output of outputs){
    if(!output.active||output.name===target.name)continue;
    const other=output.rect;
    if(x<other.x+other.width&&x+width>other.x&&y<other.y+other.height&&y+height>other.y)
      throw Error("Displays cannot overlap. Choose a different position.");
  }
}
export function fitRect(rect:Rect,area:Rect):Rect{
  const width=Math.min(rect.width,area.width),height=Math.min(rect.height,area.height);
  return {width,height,x:Math.max(area.x,Math.min(rect.x,area.x+area.width-width)),
    y:Math.max(area.y,Math.min(rect.y,area.y+area.height-height))};
}
