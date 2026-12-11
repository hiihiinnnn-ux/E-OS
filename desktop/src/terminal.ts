/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {createTerminalPanel} from "./terminal-panel.js";
import {setAppWindowIcon} from "./app-icons.js";
import {elI} from "./tokens.js";

declare const ARGV: string[];

if (new Gio.Credentials().get_unix_user() === 0) throw Error("Refusing root terminal");
if (ARGV.length && (ARGV.length !== 2 || ARGV[0] !== "--cwd")) throw Error("Usage: EL Terminal [--cwd DIRECTORY]");
Gtk.init(null);
const css = new Gtk.CssProvider();
css.load_from_data(`window, notebook, header, entry, button, label { background-color: ${elI.colors.surface}; color: ${elI.colors.text}; }
button { border: 1px solid #555; border-radius: 7px; background-image: none; padding: 5px 9px; }
button:hover, tab:checked { background-color: #424242; } button:focus { border-color: #eee; }`);
Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

const window = new Gtk.Window({title: "EL Terminal — EL-OS", default_width: 840, default_height: 510});
setAppWindowIcon(window, GLib.getenv("EL_OS_ROOT"), "terminal");
const body = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6, margin: 12});
let panel: ReturnType<typeof createTerminalPanel> | undefined;
try {
  panel = createTerminalPanel(ARGV[1] ?? GLib.get_home_dir());
  body.add(panel.body);
} catch (error) {
  body.add(new Gtk.Label({label: String(error), wrap: true}));
}
window.add(body);
window.connect("delete-event", () => {
  if (!panel?.hasRunningSessions) return false;
  const dialog = new Gtk.MessageDialog({
    transient_for: window, modal: true, buttons: Gtk.ButtonsType.CANCEL,
    message_type: Gtk.MessageType.QUESTION, text: "Close EL Terminal and end its terminal sessions?",
  });
  dialog.add_button("Close window", Gtk.ResponseType.ACCEPT);
  dialog.connect("response", (_dialog: any, response: number) => {
    dialog.destroy();
    if (response === Gtk.ResponseType.ACCEPT) window.destroy();
  });
  dialog.show_all();
  return true;
});
window.connect("destroy", () => Gtk.main_quit());
window.show_all();
panel?.initial.grab_focus();
Gtk.main();
