/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {commandArguments, developerPath, executable} from "./developer-paths.js";
import {createSwayShortcuts, subprocessText, swayMessage} from "./sway-shortcuts.js";
import {shortcutConflicts} from "./shortcut-config.js";
import {appImage} from "./app-icons.js";
import {searchApplications} from "./application-registry.js";

const bus = "space.elos.Desktop";
const path = "/space/elos/Desktop";
const interfaceXml = `<node><interface name="${bus}">
  <method name="Shortcut"><arg type="s" name="action" direction="in"/></method>
</interface></node>`;
const shortcuts = [
  ["Super + Tab / three-finger swipe up", "Workspace overview"],
  ["Super + M", "Minimize the focused window"],
  ["Super", "Open the application launcher"], ["Super + E", "Open EL Files"],
  ["Super + I", "Open Settings"], ["Super + R", "Open the Run dialog"],
  ["Super + S", "Search applications"], ["Super + D", "Show desktop or return to windows"],
  ["Alt + Tab / Alt + Shift + Tab", "Cycle through windows forward / backward"],
  ["Alt + F4", "Close the focused window"], ["Super + Left / Right", "Snap a window to the left or right"],
  ["Super + Up / Down", "Maximize / restore a window"], ["Ctrl + Shift + Esc", "Open Task Manager"],
  ["Super + L", "Lock the installed session"], ["Super + V", "Open private clipboard history"],
  ["Super + Shift + S", "Capture a selected area"], ["Super + Enter", "Open EL Terminal"],
  ["Super + Ctrl + Left / Right", "Switch workspaces"],
  ["Ctrl + A/C/X/V/Z", "Select, copy, cut, paste and undo in the EL Files list"],
  ["F2 / F5 / Delete", "Rename, refresh or move to Trash in the EL Files list"],
  ["Ctrl + Shift + C/V", "Copy / paste in EL Terminal"], ["Ctrl + C", "Interrupt the foreground terminal job"],
];

function column(spacing = 8) { return new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing}); }
function label(text: string) { return new Gtk.Label({label: text, xalign: 0, wrap: true}); }
function button(title: string, fn: () => void) {
  const widget = new Gtk.Button({label: title});
  widget.connect("clicked", fn);
  return widget;
}
function windowWith(title: string, width: number, height: number) {
  const window = new Gtk.Window({title, default_width: width, default_height: height});
  window.get_style_context().add_class("el-shortcut-window");
  const body = column();
  body.set_border_width(16);
  window.add(body);
  window.connect("key-press-event", (_window: any, event: any) => {
    const [, key] = event.get_keyval();
    if (key !== Gdk.KEY_Escape) return false;
    window.destroy();
    return true;
  });
  return {window, body};
}

export function createKeyboardPage() {
  const panel = column();
  const status = label("Check the active Sway configuration for duplicate bindings.");
  let active = true;
  panel.connect("destroy", () => { active = false; });
  const check = button("Check for conflicts", async () => {
    check.set_sensitive(false);
    try {
      if (!GLib.getenv("SWAYSOCK")) throw Error("Open this page in an EL-OS Sway session to check active bindings.");
      const reply = await swayMessage("-t", "get_config");
      if (typeof reply.config !== "string") throw Error("Active bindings are unavailable.");
      const conflicts = shortcutConflicts(reply.config);
      if (active) status.set_text(conflicts.length ? "Duplicate bindings: " + conflicts.join(", ") : "No duplicate bindings detected in the active configuration.");
    } catch (error) { if (active) status.set_text(String(error)); }
    finally { if (active) check.set_sensitive(true); }
  });
  panel.pack_start(check, false, false, 0);
  panel.pack_start(status, false, false, 0);
  for (const [keys, description] of shortcuts) panel.pack_start(label(keys + "   ·   " + description), false, false, 0);
  const scroll = new Gtk.ScrolledWindow({hexpand: true, vexpand: true});
  scroll.get_style_context().add_class("el-keyboard");
  scroll.add(panel);
  return scroll;
}

type Application = {name: string; launch: () => void; category?:string; id?:string; icon?:any; builtin?:string};
export function installShortcutService(apps: Application[]|(()=>Application[]), commands: Record<string, () => void>,
  options:{manager?:Parameters<typeof createSwayShortcuts>[0];register?:boolean;root?:string;pin?:(id:string)=>void}={}) {
  let launcher: any = null, run: any = null, clipboardWindow: any = null;
  let clipboardEnabled = false;
  let history: string[] = [];
  let captureVersion = 0;
  let screenshotBusy = false;
  let locker: any = null;
  const windowAction = createSwayShortcuts(options.manager);

  function message(text: string) {
    const view = windowWith("EL Desktop — Shortcut", 440, 100);
    const detail = label(text);
    detail.set_max_width_chars(55);
    view.body.add(detail);
    view.body.add(button("Close", () => view.window.destroy()));
    view.window.show_all();
    view.window.present();
  }

  function showLauncher(searchMode: boolean) {
    launcher?.destroy();
    const view = windowWith(searchMode ? "Application Search — EL-OS" : "Application Launcher — EL-OS", 450, 450);
    launcher = view.window;
    launcher.connect("destroy", () => { launcher = null; });
    const search = new Gtk.SearchEntry({placeholder_text: "Find an application"});
    search.get_accessible().set_name("Find an application");
    const list = new Gtk.ListBox({activate_on_single_click: true});
    const rows = (typeof apps==="function"?apps():apps).map(app => {
      const row = new Gtk.ListBoxRow();
      const line=new Gtk.Box({spacing:10});
      if(app.builtin&&options.root)line.pack_start(appImage(options.root,app.builtin),false,false,0);
      else if(app.icon)line.pack_start(Gtk.Image.new_from_gicon(app.icon,Gtk.IconSize.MENU),false,false,0);
      else line.pack_start(Gtk.Image.new_from_icon_name("application-x-executable-symbolic",Gtk.IconSize.MENU),false,false,0);
      line.pack_start(label(app.name),true,true,0);
      row.add(line);
      if(app.id&&options.pin){
        const pin=()=>{
          const menu=new Gtk.Menu(),entry=new Gtk.MenuItem({label:"Pin or unpin application"});
          entry.connect("activate",()=>{try{options.pin!(app.id!);}catch(error){message(String(error));}});
          menu.append(entry);menu.show_all();menu.connect("selection-done",()=>menu.destroy());
          menu.popup_at_widget(row,Gdk.Gravity.SOUTH_WEST,Gdk.Gravity.NORTH_WEST,null);
        };
        row.connect("popup-menu",()=>{pin();return true;});
        row.connect("button-press-event",(_row:any,event:any)=>{if(event.get_button()[1]!==3)return false;pin();return true;});
      }
      list.add(row);
      return {row, app};
    });
    function activate(row: any) {
      const app = rows.find(entry => entry.row === row)?.app;
      if (app) { view.window.destroy(); try{app.launch();}catch(error){message(String(error));} }
    }
    const matches = (app: Application) => searchApplications([app],search.get_text()).length>0;
    const openMatch = () => activate(rows.find(entry => matches(entry.app))?.row);
    list.set_filter_func((row: any) => matches(rows.find(entry => entry.row === row)!.app));
    search.connect("changed", () => list.invalidate_filter());
    search.connect("activate", openMatch);
    search.connect("key-press-event", (_widget: any, event: any) => {
      const [, key] = event.get_keyval();
      if (key === Gdk.KEY_Return || key === Gdk.KEY_KP_Enter) {
        openMatch();
        return true;
      }
      const first = rows.find(entry => matches(entry.app))?.row;
      if (key !== Gdk.KEY_Down || !first) return false;
      list.select_row(first);
      first.grab_focus();
      return true;
    });
    list.connect("row-activated", (_list: any, row: any) => activate(row));
    const scroll = new Gtk.ScrolledWindow({vexpand: true});
    scroll.add(list);
    view.body.pack_start(search, false, false, 0);
    view.body.pack_start(scroll, true, true, 0);
    launcher.show_all();
    launcher.present();
    launcher.set_focus(search);
    search.grab_focus();
  }

  function showRun() {
    if (run) { run.present(); return; }
    const view = windowWith("Run — EL-OS", 465, 155);
    run = view.window;
    run.connect("destroy", () => { run = null; });
    const entry = new Gtk.Entry({placeholder_text: "Program and arguments"});
    entry.get_accessible().set_name("Program and arguments");
    const status = label("Runs a local program with your session permissions. Use quotes around arguments with spaces.");
    function launch() {
      try {
        const argv = commandArguments(entry.get_text());
        const child = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.NONE});
        child.set_cwd(GLib.get_home_dir());
        child.spawnv(argv);
        view.window.destroy();
      } catch (error) { status.set_text(String(error)); }
    }
    view.body.add(entry);
    view.body.add(button("Run", launch));
    view.body.add(status);
    entry.connect("activate", launch);
    run.show_all();
    run.present();
    entry.grab_focus();
  }

  function showClipboard() {
    if (clipboardWindow) { clipboardWindow.present(); return; }
    const view = windowWith("Clipboard History — EL-OS", 490, 330);
    clipboardWindow = view.window;
    clipboardWindow.connect("destroy", () => { clipboardWindow = null; captureVersion++; });
    const clipboard = Gtk.Clipboard.get_default(Gdk.Display.get_default());
    const optIn = new Gtk.CheckButton({label: "Enable clipboard history for this session", active: clipboardEnabled});
    const status = label("Save individual text items explicitly. History is kept in memory and cleared when disabled or locked.");
    const entries = column(4);
    const scroll = new Gtk.ScrolledWindow({vexpand: true});
    scroll.add(entries);
    function render() {
      for (const row of entries.get_children()) row.destroy();
      for (const text of history) {
        const row = new Gtk.Button();
        const preview = new Gtk.Label({label: text.replace(/\s+/g, " ").slice(0, 140), xalign: 0, ellipsize: 3});
        row.add(preview);
        row.connect("clicked", () => {
          clipboard.set_text(text, -1);
          status.set_text("Copied to the clipboard.");
        });
        entries.add(row);
      }
      entries.show_all();
    }
    const save = button("Save current clipboard text", () => {
      const version = ++captureVersion;
      clipboard.request_text((_clipboard: any, text: string | null) => {
        if (view.window !== clipboardWindow || !clipboardEnabled || version !== captureVersion) return;
        if (!text || text.length > 8192) { status.set_text("Clipboard text is empty or exceeds 8,192 characters."); return; }
        history = [text, ...history.filter(item => item !== text)].slice(0, 12);
        status.set_text("Saved for this session.");
        render();
      });
    });
    save.set_sensitive(clipboardEnabled);
    optIn.connect("toggled", () => {
      clipboardEnabled = optIn.get_active();
      if (!clipboardEnabled) { captureVersion++; history = []; }
      save.set_sensitive(clipboardEnabled);
      render();
    });
    view.body.add(optIn);
    view.body.add(status);
    view.body.add(save);
    view.body.add(button("Clear history", () => { captureVersion++; history = []; render(); }));
    view.body.pack_start(scroll, true, true, 0);
    render();
    clipboardWindow.show_all();
    clipboardWindow.present();
  }

  async function screenshot() {
    if (screenshotBusy) return;
    screenshotBusy = true;
    let output: any;
    try {
      const slurp = executable("slurp"), grim = executable("grim"), timeout = executable("timeout");
      let geometry: string;
      try { geometry = (await subprocessText([timeout, "120", slurp])).trim(); }
      catch { return; } // Escape cancels the compositor's selection.
      if (!/^-?\d{1,6},-?\d{1,6} [1-9]\d{0,5}x[1-9]\d{0,5}$/.test(geometry)) throw Error("Screenshot selection was invalid");
      const pictures = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ?? GLib.build_filenamev([GLib.get_home_dir(), "Pictures"]);
      if (GLib.mkdir_with_parents(pictures, 0o700) !== 0) throw Error("Pictures folder unavailable");
      const directory = developerPath(pictures, true);
      output = Gio.File.new_for_path(GLib.build_filenamev([directory, "EL-Screenshot-" + GLib.uuid_string_random() + ".png"]));
      output.create(Gio.FileCreateFlags.PRIVATE, null).close(null);
      await subprocessText([timeout, "15", grim, "-g", geometry, output.get_path()]);
      message("Screenshot saved in " + output.get_path());
    } catch (error) {
      if (output) { try { output.delete(null); } catch {} }
      throw error;
    } finally { screenshotBusy = false; }
  }

  function lock() {
    if (locker) return;
    if (GLib.file_test("/run/live/medium", GLib.FileTest.EXISTS)) {
      message("Session lock requires an installed account with a private password. It is unavailable on the live ISO.");
      return;
    }
    history = []; clipboardEnabled = false; captureVersion++;
    clipboardWindow?.destroy();
    locker = Gio.Subprocess.new([executable("/usr/bin/swaylock"), "--color", "161616"], Gio.SubprocessFlags.NONE);
    locker.wait_async(null, (_child: any, result: any) => {
      const process = locker;
      locker = null;
      try {
        process.wait_finish(result);
        if (!process.get_successful()) message("The secure session lock could not start.");
      } catch { message("The secure session lock could not start."); }
    });
  }

  const actions = new Map<string, () => void | Promise<void>>(Object.entries(commands));
  actions.set("launcher", () => showLauncher(false));
  actions.set("search", () => showLauncher(true));
  actions.set("run", showRun);
  actions.set("clipboard", showClipboard);
  actions.set("screenshot", screenshot);
  actions.set("lock", lock);
  for (const action of ["desktop", "next", "previous", "left", "right", "maximize", "restore","minimize"]) {
    actions.set(action, () => windowAction(action));
  }

  const exported = Gio.DBusExportedObject.wrapJSObject(interfaceXml, {
    ShortcutAsync([action]: [string], invocation: any) {
      const handler = actions.get(action);
      if (!handler) {
        invocation.return_dbus_error(bus + ".UnknownAction", "Unknown shortcut action");
        return;
      }
      invocation.return_value(new GLib.Variant("()", []));
      Promise.resolve().then(handler).catch(error => message(String(error)));
    },
  });
  const nameId = options.register===false?0:Gio.bus_own_name(Gio.BusType.SESSION, bus, Gio.BusNameOwnerFlags.NONE,
    (connection: any) => exported.export(connection, path), null, null);
  return Object.assign(()=>{if(nameId){exported.unexport();Gio.bus_unown_name(nameId);}}, {showLauncher});
}
