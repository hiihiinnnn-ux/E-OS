/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import {createPerformanceView,readKernelMetric} from "../build/desktop/performance-view.js";
Gtk.init(null);
function eq(a,b){if(a!==b)throw Error("Expected "+b+", got "+a);}
let current="cpu 100 0 0 200 0 0 0 0",good=true;
const view=createPerformanceView(path=>{
  if(!good)throw Error("unavailable");
  return path==="/proc/stat"?current:"MemTotal: 1000 kB\nMemAvailable: 600 kB\n";
},false);
const win=new Gtk.Window();
win.add(view.body);win.show_all();
eq(view.cpuLabel.get_text(),"CPU: collecting a new sample…");
eq(view.memoryBar.get_fraction(),0.4);
current="cpu 120 0 0 220 0 0 0 0";view.update();
eq(view.cpuLabel.get_text(),"CPU utilization: 50.0%");
eq(view.cpuBar.get_fraction(),0.5);
good=false;view.update();
eq(view.cpuLabel.get_text(),"CPU utilization unavailable");
eq(view.memoryLabel.get_text(),"Available memory unavailable");
eq(view.memoryBar.get_sensitive(),false);
good=true;view.update();
eq(view.cpuLabel.get_text(),"CPU: collecting a new sample…");
win.destroy();view.update();
const live=createPerformanceView(readKernelMetric,false);
if(live.memoryLabel.get_text()==="Available memory unavailable"||
   live.cpuLabel.get_text()==="CPU utilization unavailable")throw Error("Kernel counters unavailable");
live.body.destroy();
print("EL_PERFORMANCE_VIEW_PASS");
