/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Vte from "gi://Vte?version=2.91";
import {developerPath, executable} from "./developer-paths.js";
import {elI} from "./tokens.js";

type Pane = {widget: any; terminal: any; cwd: string; pid: number; running: boolean};
type Tab = {widget: any; title: any; panes: Pane[]; active: Pane};

export function createTerminalPanel(initialDirectory: string, argv: string[] = ["/bin/bash", "-i"]) {
  initialDirectory = developerPath(initialDirectory, true);
  const body = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6});
  body.get_style_context().add_class("el-terminal");
  const css = new Gtk.CssProvider();
  css.load_from_data(`.el-terminal, .el-terminal notebook, .el-terminal header, .el-terminal entry, .el-terminal button, .el-terminal trough, .el-terminal-font-menu {
    background-color: ${elI.colors.surface}; color: ${elI.colors.text}; }
    .el-terminal label, .el-terminal-font-menu menuitem { color: ${elI.colors.text}; }
    .el-terminal button { border: 1px solid #555; border-radius: 7px; background-image: none; padding: 5px 9px; }
    .el-terminal tab { border-color: #555; box-shadow: none; }
    .el-terminal button:hover, .el-terminal tab:checked, .el-terminal-font-menu menuitem:hover { background-color: #424242; }
    .el-terminal tab:checked { box-shadow: inset 0 -2px #b8b8b8; }
    .el-terminal button:focus { border-color: #eee; }`);
  Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
  const commands = new Gtk.Box({spacing: 4});
  const notebook = new Gtk.Notebook({scrollable: true, hexpand: true, vexpand: true});
  const cwdLabel = new Gtk.Label({xalign: 0, ellipsize: 1});
  const status = new Gtk.Label({xalign: 0, ellipsize: 3});
  const search = new Gtk.SearchEntry({placeholder_text: "Find text in terminal", hexpand: true});
  search.get_accessible().set_name("Find text in terminal");
  const tabs: Tab[] = [];
  let scale = 1;
  let destroyed = false;

  function current() {
    const page = notebook.get_nth_page(notebook.get_current_page());
    return tabs.find(tab => tab.widget === page);
  }

  function workingDirectory(pane: Pane) {
    if (pane.pid > 0 && pane.running) {
      try {
        const path = GLib.file_read_link("/proc/" + pane.pid + "/cwd");
        pane.cwd = developerPath(path, true);
      } catch { /* keep the last validated directory if the process has exited */ }
    }
    return pane.cwd;
  }

  function updateDirectory(tab = current()) {
    if (!tab || destroyed) return;
    const cwd = workingDirectory(tab.active);
    tab.title.set_text(GLib.path_get_basename(cwd));
    cwdLabel.set_text(cwd);
    cwdLabel.set_tooltip_text(cwd);
  }

  function newPane(cwd: string, args: string[]): Pane {
    const terminal = new Vte.Terminal({hexpand: true, vexpand: true, scrollback_lines: 10000, audible_bell: false});
    terminal.get_accessible().set_name("Terminal");
    bind(terminal);
    terminal.set_font_scale(scale);
    const fg = new Gdk.RGBA(), bg = new Gdk.RGBA();
    fg.parse(elI.colors.text); bg.parse(elI.colors.canvas);
    terminal.set_color_foreground(fg); terminal.set_color_background(bg);
    terminal.set_scroll_on_keystroke(true);
    const widget = new Gtk.Box();
    widget.pack_start(terminal, true, true, 0);
    widget.pack_end(new Gtk.Scrollbar({orientation: Gtk.Orientation.VERTICAL, adjustment: terminal.get_vadjustment()}), false, false, 0);
    const pane: Pane = {widget, terminal, cwd, pid: 0, running: true};
    const cancel = new Gio.Cancellable();
    let disposed = false;
    terminal.connect("destroy", () => { disposed = true; cancel.cancel(); });
    terminal.connect("child-exited", (_term: any, code: number) => {
      pane.running = false;
      if (!disposed) {
        status.set_text("Session ended (wait status " + code + "). Open a new tab to continue.");
      }
    });
    terminal.spawn_async(Vte.PtyFlags.DEFAULT, cwd, args, null, GLib.SpawnFlags.DEFAULT, null, 5000, cancel,
      (_term: any, pid: number, error: unknown) => {
        if (disposed) return;
        if (error || pid <= 0) {
          pane.running = false;
          status.set_text("Could not start terminal: " + String(error ?? "process unavailable"));
          return;
        }
        pane.pid = pid;
        updateDirectory();
      });
    return pane;
  }

  function attach(tab: Tab, pane: Pane) {
    pane.terminal.connect("focus-in-event", () => {
      tab.active = pane;
      if (current() === tab) updateDirectory(tab);
      return false;
    });
  }

  function addTab(directory: string, args = ["/bin/bash", "-i"]) {
    const cwd = developerPath(directory, true);
    const pane = newPane(cwd, args);
    const widget = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
    const title = new Gtk.Label({label: GLib.path_get_basename(cwd), ellipsize: 3, width_chars: 12, max_width_chars: 24});
    const tab = {widget, title, panes: [pane], active: pane};
    tabs.push(tab);
    attach(tab, pane);
    widget.pack_start(pane.widget, true, true, 0);
    notebook.append_page(widget, title);
    notebook.set_tab_reorderable(widget, true);
    widget.show_all();
    notebook.set_current_page(notebook.page_num(widget));
    pane.terminal.grab_focus();
    updateDirectory(tab);
    return pane.terminal;
  }

  function split() {
    const tab = current();
    if (!tab || tab.panes.length > 1) return;
    const pane = newPane(workingDirectory(tab.active), ["/bin/bash", "-i"]);
    const first = tab.active.widget;
    tab.widget.remove(first);
    const paned = new Gtk.Paned({orientation: Gtk.Orientation.HORIZONTAL, wide_handle: true});
    paned.pack1(first, true, false);
    paned.pack2(pane.widget, true, false);
    const allocation = paned.connect("size-allocate", (_paned: any, rect: any) => {
      if (rect.width < 100) return;
      paned.disconnect(allocation);
      paned.set_position(Math.floor(rect.width / 2));
    });
    tab.widget.pack_start(paned, true, true, 0);
    tab.panes.push(pane);
    attach(tab, pane);
    pane.widget.show_all();
    paned.show();
    tab.active = pane;
    pane.terminal.grab_focus();
    return pane.terminal;
  }

  function closeTab() {
    const tab = current();
    if (!tab) return;
    const close = () => {
      body.get_toplevel().set_focus(null);
      tabs.splice(tabs.indexOf(tab), 1);
      tab.widget.destroy();
      if (!tabs.length && !destroyed) addTab(initialDirectory);
      current()?.active.terminal.grab_focus();
    };
    if (!tab.panes.some(pane => pane.running)) { close(); return; }
    const dialog = new Gtk.MessageDialog({
      transient_for: body.get_toplevel(), modal: true, buttons: Gtk.ButtonsType.CANCEL,
      message_type: Gtk.MessageType.QUESTION, text: "Close this tab and end its terminal sessions?",
    });
    dialog.add_button("Close tab", Gtk.ResponseType.ACCEPT);
    dialog.connect("response", (_dialog: any, response: number) => {
      dialog.destroy();
      if (response === Gtk.ResponseType.ACCEPT) close();
    });
    dialog.show_all();
  }

  function font(delta: number) {
    scale = delta === 0 ? 1 : Math.max(0.65, Math.min(2.5, scale + delta));
    for (const tab of tabs) for (const pane of tab.panes) pane.terminal.set_font_scale(scale);
  }

  function find() {
    const terminal = current()?.active.terminal;
    const value = search.get_text();
    if (!terminal || !value) return;
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = Vte.Regex.new_for_search(escaped, -1, 1024); // PCRE2_MULTILINE
    terminal.search_set_regex(regex, 0);
    terminal.search_set_wrap_around(true);
    status.set_text(terminal.search_find_next() ? "Match selected" : "No matches");
  }

  function action(label: string, fn: () => void) {
    const button = new Gtk.Button({label});
    button.connect("clicked", () => {
      try { fn(); } catch (error) { status.set_text(String(error)); }
    });
    commands.add(button);
  }

  action("New tab", () => addTab(current() ? workingDirectory(current()!.active) : initialDirectory));
  action("Split", split);
  action("Close tab", closeTab);
  action("Copy", () => current()?.active.terminal.copy_clipboard_format(Vte.Format.TEXT));
  action("Paste", () => current()?.active.terminal.paste_clipboard());
  const fontMenu = new Gtk.Menu();
  fontMenu.get_style_context().add_class("el-terminal-font-menu");
  for (const [label, delta] of [["Increase text size", 0.1], ["Decrease text size", -0.1], ["Reset text size", 0]] as const) {
    const item = new Gtk.MenuItem({label});
    item.connect("activate", () => font(delta));
    fontMenu.append(item);
  }
  fontMenu.show_all();
  const textSize = new Gtk.MenuButton({label: "Text size"});
  textSize.set_popup(fontMenu);
  commands.add(textSize);
  const tools = new Gtk.Menu();
  tools.get_style_context().add_class("el-terminal-font-menu");
  const launchers = [
    ["EL.ai chat", "elai"],
    ["EL Agent · read only", "elai", "agent"],
    ["Codex", "codex"],
    ["GitHub · sign in", "gh", "auth", "login"],
    ["Git · status", "git", "status"],
    ["tmux", "tmux"],
    ["Check tools", "elai", "doctor"],
  ];
  for (const [label, tool, ...args] of launchers) {
    const item = new Gtk.MenuItem({label});
    item.connect("activate", () => {
      const tab = current();
      if (!tab) return;
      const cwd = workingDirectory(tab.active);
      const dialog = new Gtk.MessageDialog({
        transient_for: body.get_toplevel(), modal: true, buttons: Gtk.ButtonsType.CANCEL,
        message_type: Gtk.MessageType.QUESTION, text: "Open " + label + " in a new tab?",
        secondary_text: cwd + "\nOnly use trusted folders. Online tools may save account data.",
      });
      dialog.add_button("Open", Gtk.ResponseType.ACCEPT);
      dialog.connect("response", (_dialog: any, response: number) => {
        dialog.destroy();
        if (destroyed || response !== Gtk.ResponseType.ACCEPT) return;
        try { addTab(cwd, [executable(tool), ...args]); }
        catch (error) { status.set_text(String(error)); }
      });
      dialog.show_all();
    });
    tools.append(item);
  }
  tools.show_all();
  const toolsButton = new Gtk.MenuButton({label: "Tools"});
  toolsButton.set_popup(tools);
  commands.add(toolsButton);
  search.connect("activate", find);
  notebook.connect("switch-page", (_notebook: any, page: any) => updateDirectory(tabs.find(tab => tab.widget === page)));
  const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => { updateDirectory(); return GLib.SOURCE_CONTINUE; });
  body.connect("destroy", () => {
    destroyed = true;
    GLib.source_remove(timer);
    Gtk.StyleContext.remove_provider_for_screen(Gdk.Screen.get_default(), css);
  });
  body.pack_start(commands, false, false, 0);
  body.pack_start(search, false, false, 0);
  body.pack_start(cwdLabel, false, false, 0);
  body.pack_start(notebook, true, true, 0);
  body.pack_start(status, false, false, 0);

  // Install on a terminal widget so application entries retain their own GTK shortcuts.
  function bind(terminal: any) {
    terminal.connect("key-press-event", (_terminal: any, event: any) => {
      const [, key] = event.get_keyval(), [, state] = event.get_state();
      const modifiers = state & Gtk.accelerator_get_default_mod_mask();
      const ctrl = Gdk.ModifierType.CONTROL_MASK, shift = Gdk.ModifierType.SHIFT_MASK;
      if (modifiers === (ctrl | shift)) {
        switch (Gdk.keyval_to_lower(key)) {
          case Gdk.KEY_c: terminal.copy_clipboard_format(Vte.Format.TEXT); return true;
          case Gdk.KEY_v: terminal.paste_clipboard(); return true;
          case Gdk.KEY_f: search.grab_focus(); return true;
          case Gdk.KEY_t: addTab(workingDirectory(current()!.active)); return true;
          case Gdk.KEY_w: closeTab(); return true;
          case Gdk.KEY_plus: font(0.1); return true;
        }
      }
      if (modifiers === ctrl) {
        if (key === Gdk.KEY_plus || key === Gdk.KEY_equal) { font(0.1); return true; }
        if (key === Gdk.KEY_minus) { font(-0.1); return true; }
        if (key === Gdk.KEY_0) { font(0); return true; }
      }
      return false;
    });
  }

  const initial = addTab(initialDirectory, argv);
  return {body, initial, addTab, split, get hasRunningSessions() {
    return tabs.some(tab => tab.panes.some(pane => pane.running));
  }};
}
