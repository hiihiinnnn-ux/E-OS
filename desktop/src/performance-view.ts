/* SPDX-License-Identifier: Apache-2.0 */
/* Local read-only kernel metrics, no subprocess or privileged interface. */
import Gtk from "gi://Gtk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {parseCpuCounters,cpuUtilization,parseMemoryUsage} from "./performance.js";
import type {CpuCounters} from "./performance.js";

export function readKernelMetric(path:"/proc/stat"|"/proc/meminfo"):string {
  if(path!=="/proc/stat"&&path!=="/proc/meminfo") throw Error("Invalid metric path");
  const stream=Gio.File.new_for_path(path).read(null);
  try {
    // The first line of /proc/stat is sufficient even on large SMP machines.
    const limit=path==="/proc/stat"?4096:32768;
    let out="",count=0;
    while(count<=limit){
      const bytes=stream.read_bytes(Math.min(4096,limit+1-count),null).get_data();
      if(!bytes?.length) break;
      count+=bytes.length;
      out+=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
      if(path==="/proc/stat"){
        const newline=out.indexOf("\n");
        if(newline>=0&&newline<limit) return out.slice(0,newline);
      }
    }
    if(count>limit||path==="/proc/stat") throw Error("Kernel metric exceeded limit or was incomplete");
    return out;
  } finally {stream.close(null);}
}

export function createPerformanceView(read=readKernelMetric,autoRefresh=true){
  const body=new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:8});
  body.get_style_context().add_class("el-card");
  const cpuLabel=new Gtk.Label({label:"CPU: sampling…",xalign:0,wrap:true});
  const memoryLabel=new Gtk.Label({label:"Memory: reading…",xalign:0,wrap:true});
  const cpuBar=new Gtk.ProgressBar(),memoryBar=new Gtk.ProgressBar();
  cpuBar.get_accessible().set_name("Aggregate CPU utilization");
  memoryBar.get_accessible().set_name("Memory use estimate");
  body.pack_start(cpuLabel,false,false,0);
  body.pack_start(cpuBar,false,false,0);
  body.pack_start(memoryLabel,false,false,0);
  body.pack_start(memoryBar,false,false,0);
  let previous:CpuCounters|null=null,alive=true,timer=0;
  function update(){
    if(!alive)return;
    try {
      const current=parseCpuCounters(read("/proc/stat"));
      const usage=previous?cpuUtilization(previous,current):null;
      previous=current;
      cpuBar.set_fraction(usage===null?0:usage/100);
      cpuLabel.set_text(usage===null?"CPU: collecting a new sample…":"CPU utilization: "+usage.toFixed(1)+"%");
      cpuBar.set_sensitive(usage!==null);
    } catch {
      previous=null;cpuBar.set_fraction(0);cpuBar.set_sensitive(false);cpuLabel.set_text("CPU utilization unavailable");
    }
    try {
      const m=parseMemoryUsage(read("/proc/meminfo"));
      const gib=(n:number)=>(n/1073741824).toFixed(2);
      memoryBar.set_sensitive(true);memoryBar.set_fraction(m.percent/100);
      memoryLabel.set_text("Memory used (estimated): "+gib(m.usedBytes)+" / "+gib(m.totalBytes)+" GiB ("+m.percent.toFixed(1)+"%)\nAvailable: "+gib(m.availableBytes)+" GiB");
    } catch {
      memoryBar.set_fraction(0);memoryBar.set_sensitive(false);memoryLabel.set_text("Available memory unavailable");
    }
  }
  body.connect("destroy",()=>{alive=false;if(timer){GLib.source_remove(timer);timer=0;}});
  update();
  if(autoRefresh) timer=GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,2,()=>{update();return GLib.SOURCE_CONTINUE;});
  return {body,update,cpuLabel,memoryLabel,cpuBar,memoryBar};
}
