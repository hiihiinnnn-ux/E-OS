/* SPDX-License-Identifier: Apache-2.0 */
/* Native GTK3 / GJS shell, not a browser or Electron window. */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import GLib from "gi://GLib";
import Gio from "gi://Gio";
import LayerShell from "gi://GtkLayerShell?version=0.1";
import {elGlass} from "./tokens.js";

declare const ARGV: string[];
declare function print(message: string): void;
type App = "ai" | "engine" | "monitor" | "settings";
const flags = new Set(ARGV);
const preview = flags.has("--preview");
const smoke = flags.has("--smoke");
const guestSmoke = flags.has("--guest-smoke");
if (ARGV.some(x => x !== "--preview" && x !== "--smoke" && x !== "--guest-smoke") ||
    (guestSmoke && (preview || smoke))) throw new Error("Unknown or incompatible desktop option");
Gtk.init(null);
if (!preview && !LayerShell.is_supported()) throw new Error("A layer-shell Wayland compositor is required. Use --preview for a regular GTK window.");
const root = GLib.getenv("EL_OS_ROOT");
const node = GLib.find_program_in_path("node");
if (!root || !node) throw new Error("Launch via scripts/run-desktop.sh with Node.js 24.");
const colors = elGlass.colors;
const style = new Gtk.CssProvider();
style.load_from_data(`
window { background-color: ${colors.canvas}; color: ${colors.text}; }
window.el-layer { background-color: transparent; }
.el-panel, .el-dock, .el-card { background-color: ${colors.surface}; color: ${colors.text}; border: 1px solid #454545; border-radius: ${elGlass.radius.window}px; padding: 14px; }
.el-panel { padding: 7px 14px; border-radius: 12px; }
.el-dock { padding: 8px; }
.el-heading { font-size: 25px; font-weight: bold; }
.el-muted { color: ${colors.muted}; }
button { background-image: none; background-color: ${colors.raised}; color: ${colors.text}; border: 1px solid #4c4c4c; border-radius: ${elGlass.radius.control}px; padding: 8px 14px; transition: background-color ${elGlass.motion.fastMs}ms ease-out; }
button:hover { background-color: #454545; }
button:focus { border-color: #dedede; }
`);
Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(),style,Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
const titles: Record<App,string> = {ai:"EL AI",engine:"EL Engine",monitor:"System Monitor",settings:"Settings"};
const windows = new Map<App,any>();
const stacks: any[] = [];
const buttons = new Map<App,any>();
let reduceMotion = !Gtk.Settings.get_default().gtk_enable_animations;
let metricsOk = false;
let monitorBusy = false;
let monitorLabel: any = null;
let timer = 0;
function box(vertical = false, spacing = 10) {
  return new Gtk.Box({orientation: vertical ? Gtk.Orientation.VERTICAL : Gtk.Orientation.HORIZONTAL, spacing});
}
function label(text: string, css = "") {
  const item = new Gtk.Label({label:text,xalign:0,wrap:true});
  if (css) item.get_style_context().add_class(css);
  return item;
}
function button(text: string, action: () => void) {
  const item = new Gtk.Button({label:text});
  item.connect("clicked",action);
  return item;
}
function card(heading: string, body: string) {
  const item = box(true,8);
  item.get_style_context().add_class("el-card");
  item.pack_start(label(heading),false,false,0);
  item.pack_start(label(body,"el-muted"),false,false,0);
  return item;
}
function refreshMetrics() {
  if (!monitorLabel || monitorBusy) return;
  monitorBusy = true;
  const target = monitorLabel;
  try {
    const child = Gio.Subprocess.new([node,(GLib.getenv("EL_OS_RUNTIME_CLI") || root+"/runtime/src/cli.ts"),"system.snapshot"],Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    child.communicate_utf8_async(null,null,(_child: unknown,result: unknown) => {
      monitorBusy = false;
      try {
        const [,stdout] = child.communicate_utf8_finish(result);
        if (!child.get_successful()) throw new Error("runtime unavailable");
        const value = JSON.parse(stdout);
        if (value.version !== 1 || !Number.isSafeInteger(value.cpuOnline) || value.cpuOnline < 1 ||
            !Number.isSafeInteger(value.memoryTotalBytes) || value.memoryTotalBytes < 1 ||
            !Number.isSafeInteger(value.memoryFreeBytes) || value.memoryFreeBytes < 0 ||
            value.memoryFreeBytes > value.memoryTotalBytes || !Number.isSafeInteger(value.uptimeSeconds) ||
            value.uptimeSeconds < 0 || !Number.isSafeInteger(value.load1Milli) || value.load1Milli < 0)
          throw new Error("invalid system metrics");
        const gib = (bytes: number) => (bytes / 1073741824).toFixed(2) + " GiB";
        if (monitorLabel === target) {
          target.set_text("Logical CPUs: " + value.cpuOnline + "\nRAM total: " + gib(value.memoryTotalBytes) +
            "\nRAM free: " + gib(value.memoryFreeBytes) + "\nUptime: " + Math.floor(value.uptimeSeconds/60) +
            " min\n1-minute load average: " + (value.load1Milli/1000).toFixed(2));
          metricsOk = true;
        }
      } catch {
        if (monitorLabel === target) target.set_text("EL Runtime unavailable. Start it in a separate terminal and refresh.");
      }
    });
  } catch {
    monitorBusy = false;
    if (monitorLabel === target) target.set_text("EL Runtime unavailable.");
  }
}
function openApp(id: App) {
  const existing = windows.get(id);
  if (existing) { existing.present(); return; }
  const win = new Gtk.Window({title:titles[id]+" — EL-OS",default_width:540,default_height:350});
  const content = box(true,14);
  content.set_border_width(22);
  content.pack_start(label(titles[id],"el-heading"),false,false,0);
  content.pack_start(label("EL-OS / Genesis","el-muted"),false,false,0);
  if (id === "ai") {
    content.pack_start(card("Assistant client","Native application foundation. Inference and user authentication are not connected yet."),false,false,0);
    const entry = new Gtk.Entry({placeholder_text:"Ask anything… (offline preview)",sensitive:false});
    content.pack_start(entry,false,false,0);
  } else if (id === "engine") {
    content.pack_start(card("Inference gateway","Not connected. User-scoped sign-in and endpoint configuration are planned. No API keys are bundled."),false,false,0);
  } else if (id === "monitor") {
    monitorLabel = label("Connecting to EL Runtime…","el-muted");
    const panel = box(true,12);
    panel.get_style_context().add_class("el-card");
    panel.pack_start(monitorLabel,false,false,0);
    panel.pack_start(button("Refresh",refreshMetrics),false,false,0);
    content.pack_start(panel,false,false,0);
    refreshMetrics();
  } else {
    const stack = new Gtk.Stack({transition_type:Gtk.StackTransitionType.CROSSFADE,
      transition_duration:reduceMotion ? 0 : elGlass.motion.normalMs});
    stacks.push(stack);
    const appearance = box(true);
    appearance.pack_start(card("EL Glass / Monochrome","Opaque gray fallback active. Native compositor blur has not been validated."),false,false,0);
    const motion = new Gtk.CheckButton({label:"Reduce motion",active:reduceMotion});
    motion.connect("toggled",() => {
      reduceMotion = motion.get_active();
      Gtk.Settings.get_default().gtk_enable_animations = !reduceMotion;
      for (const s of stacks) s.set_transition_duration(reduceMotion ? 0 : elGlass.motion.normalMs);
    });
    appearance.pack_start(motion,false,false,0);
    stack.add_titled(appearance,"appearance","Appearance");
    stack.add_titled(card("About EL-OS","C + TypeScript · Linux\nDevelopment preview. Settings apply only to this session."),"about","About");
    const switcher = new Gtk.StackSwitcher({stack});
    content.pack_start(switcher,false,false,0);
    content.pack_start(stack,true,true,0);
    win.connect("destroy",() => { const index = stacks.indexOf(stack); if (index >= 0) stacks.splice(index,1); });
  }
  win.add(content);
  windows.set(id,win);
  win.connect("destroy",() => {windows.delete(id); if (id === "monitor") monitorLabel = null;});
  win.show_all();
  win.present();
}
const panel = box(false,14);
panel.get_style_context().add_class("el-panel");
panel.pack_start(label("EL-OS  /  Genesis"),false,false,0);
const clock = new Gtk.Label({label:""});
panel.pack_end(clock,false,false,0);
function updateClock() {
  clock.set_text(GLib.DateTime.new_now_local().format("%a, %d %b  ·  %H:%M"));
  return GLib.SOURCE_CONTINUE;
}
updateClock();
timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,1,updateClock);
const dock = box(false,8);
dock.get_style_context().add_class("el-dock");
for (const id of ["ai","engine","monitor","settings"] as App[]) {
  const item = button(titles[id],() => openApp(id));
  buttons.set(id,item);
  dock.pack_start(item,false,false,0);
}
const launcher = new Gtk.MenuButton({label:"Apps"});
const menu = new Gtk.Menu();
for (const id of ["ai","engine","monitor","settings"] as App[]) {
  const item = new Gtk.MenuItem({label:titles[id]});
  item.connect("activate",() => openApp(id));
  menu.append(item);
}
menu.show_all();
launcher.set_popup(menu);
panel.pack_start(launcher,false,false,0);
const surfaces: any[] = [];
function layer(child: any, edge: number, stretch: boolean) {
  const win = new Gtk.Window({decorated:false,resizable:false});
  win.get_style_context().add_class("el-layer");
  LayerShell.init_for_window(win);
  LayerShell.set_layer(win,LayerShell.Layer.TOP);
  LayerShell.set_anchor(win,edge,true);
  if (stretch) {
    LayerShell.set_anchor(win,LayerShell.Edge.LEFT,true);
    LayerShell.set_anchor(win,LayerShell.Edge.RIGHT,true);
  }
  LayerShell.set_margin(win,edge,8);
  LayerShell.auto_exclusive_zone_enable(win);
  win.add(child);
  win.connect("destroy",() => Gtk.main_quit());
  surfaces.push(win);
  win.show_all();
}
if (preview) {
  const win = new Gtk.Window({title:"EL-OS · Native desktop preview",default_width:760,default_height:420});
  const body = box(true,12); body.set_border_width(16);
  body.pack_start(panel,false,false,0);
  body.pack_start(card("EL-OS","Native GTK preview · Launch applications from the dock."),true,true,0);
  body.pack_end(dock,false,false,0);
  win.add(body); win.connect("destroy",() => Gtk.main_quit());
  surfaces.push(win); win.show_all();
} else {
  layer(panel,LayerShell.Edge.TOP,true);
  layer(dock,LayerShell.Edge.BOTTOM,false);
}
let smokePassed = false;
if (smoke) {
  GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,() => {
    for (const b of buttons.values()) b.clicked();
    if (windows.size !== 4 || surfaces.length !== (preview ? 1 : 2)) throw new Error("Desktop widgets missing");
    return GLib.SOURCE_REMOVE;
  });
  let ticks = 0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT,100,() => {
    if (metricsOk && windows.size === 4) {
      smokePassed = true; Gtk.main_quit(); return GLib.SOURCE_REMOVE;
    }
    if (++ticks >= 100) {Gtk.main_quit(); return GLib.SOURCE_REMOVE;}
    return GLib.SOURCE_CONTINUE;
  });
}
// Internal ISO test: leave the actual mapped windows on-screen for QMP.
if (guestSmoke) {
  const swaymsg = GLib.find_program_in_path("swaymsg");
  const timeout = GLib.find_program_in_path("timeout");
  if (!swaymsg || !timeout) throw new Error("Sway guest inspection unavailable");
  function query(kind: string) {
    const child = Gio.Subprocess.new([timeout,"3",swaymsg,"-r","-t",kind],
      Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    const [,stdout] = child.communicate_utf8(null,null);
    if (!child.get_successful()) throw new Error("Sway query failed");
    return JSON.parse(stdout);
  }
  function collect(node: any, result: Set<string>) {
    if (typeof node.name === "string" && node.rect?.width > 0 && node.rect?.height > 0)
      result.add(node.name);
    for (const child of [...(node.nodes || []), ...(node.floating_nodes || [])]) collect(child,result);
  }
  GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,() => {
    for (const b of buttons.values()) b.clicked();
    return GLib.SOURCE_REMOVE;
  });
  let attempts = 0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT,500,() => {
    try {
      if (metricsOk && windows.size === 4 && surfaces.length === 2 &&
          [...windows.values(),...surfaces].every(w => w.get_mapped())) {
        const names = new Set<string>();
        collect(query("get_tree"),names);
        const outputs = query("get_outputs");
        if (outputs.some((o: any) => o.active && o.current_mode?.width > 0 && o.current_mode?.height > 0) &&
            Object.values(titles).every(t => names.has(t+" — EL-OS"))) {
          print("EL_OS_DESKTOP_GUEST_PASS");
          return GLib.SOURCE_REMOVE;
        }
      }
    } catch { /* retry transient compositor state */ }
    if (++attempts >= 60) {
      print("EL_OS_DESKTOP_GUEST_FAILED");
      Gtk.main_quit();
      return GLib.SOURCE_REMOVE;
    }
    return GLib.SOURCE_CONTINUE;
  });
}
Gtk.main();
if (timer) GLib.source_remove(timer);
if (smoke) {
  if (!smokePassed) throw new Error("Desktop smoke test failed");
  print("EL Desktop smoke passed: native windows, dock and live IPC metrics ("+(preview ? "X11 preview" : "Wayland layer shell")+")");
}
