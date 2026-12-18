import {test} from "node:test";
import assert from "node:assert/strict";
import {parseTree,parseOutputs,windowCriterion,workspaceArgument,snapRect,validateArrangement} from "../desktop/src/window-state.ts";
import {applicationForWindow,groupWindows,searchApplications} from "../desktop/src/application-registry.ts";

const area={x:0,y:0,width:1200,height:800};
function node(id:number,type:string,name:string,extra:Record<string,unknown>={}){
  return {id,type,name,rect:area,focused:false,nodes:[],floating_nodes:[],focus:[],...extra};
}
test("real Sway tree shape tracks focused nested, floating, XWayland and hidden windows",()=>{
  const tree=node(1,"root","root",{nodes:[
    node(2,"output","__i3",{nodes:[node(3,"workspace","__i3_scratch",{floating_nodes:[
      node(4,"con","Hidden",{app_id:"org.example.Editor",pid:50})
    ]})]}),
    node(5,"output","HEADLESS-1",{nodes:[node(6,"workspace","1",{nodes:[
      node(7,"con","split",{nodes:[node(8,"con","Editor",{app_id:"org.example.Editor",pid:51,focused:true})]}),
      node(9,"con","X app",{window:100,window_properties:{class:"XTerm"}})
    ],floating_nodes:[node(10,"floating_con","Another editor",{app_id:"org.example.Editor",pid:52})]})]})
  ],focus:[5,2]});
  const result=parseTree(tree);
  assert.deepEqual(result.workspaces.map(ws=>[ws.name,ws.focused]),[["1",true]]);
  assert.equal(result.windows.length,4);
  assert.equal(result.windows.find(w=>w.id===4)?.minimized,true);
  assert.equal(result.windows.find(w=>w.id===10)?.floating,true);
  assert.equal(result.windows.find(w=>w.id===9)?.wmClass,"XTerm");
  const editor={id:"desktop:org.example.Editor.desktop",name:"Editor",category:"Development",aliases:["org.example.Editor"],launch(){}};
  const groups=groupWindows(result.windows,[editor],[editor.id]);
  assert.equal(groups[0].windows.length,3);
  assert.equal(groups[0].pinned,true);
  assert.equal(searchApplications([editor],"development edit").length,1);
  assert.equal(searchApplications([editor],"internet").length,0);
  const xterm={id:"desktop:xterm.desktop",name:"XTerm",category:"System",aliases:["xterm"],launch(){}};
  assert.equal(applicationForWindow(result.windows.find(w=>w.id===9)!,[editor,xterm])?.id,xterm.id);
  assert.equal(groupWindows([], [editor,xterm], [xterm.id])[0].windows.length,0);
  assert.equal(groupWindows([], [editor,xterm], []).length,0);
  assert.throws(()=>parseTree({...tree,nodes:[node(1,"output","duplicate")]}));
  assert.throws(()=>windowCriterion(1.5));
  assert.throws(()=>workspaceArgument('test"; exec true'));
  assert.equal(workspaceArgument("EL Work"),'"EL Work"');
});
test("output modes and snap layout use logical coordinates and validate messages",()=>{
  const result=parseOutputs([{name:"DP-1",active:true,rect:area,scale:1.25,make:"Display",model:"Test",
    transform:"normal",current_mode:{width:1500,height:1000,refresh:59940},modes:[]}]);
  assert.equal(result[0].current?.refresh,59940);
  assert.equal(result[0].scale,1.25);
  assert.deepEqual(snapRect({x:1200,y:20,width:801,height:601},"bottom-right"),
    {x:1600,y:320,width:401,height:301});
  assert.throws(()=>parseOutputs([{name:"DP-1; exec bad",active:true,rect:area,scale:1}]));
  assert.throws(()=>parseOutputs([{name:"DP-1",active:true,rect:area,scale:NaN}]));
  const other={...result[0],name:"DP-2",rect:{...area,x:1200}};
  assert.doesNotThrow(()=>validateArrangement(other,result));
  assert.throws(()=>validateArrangement({...other,rect:{...area,x:100}},result),/overlap/);
});
