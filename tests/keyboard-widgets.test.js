/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import GLib from "gi://GLib";
import {installShortcutService} from "../build/desktop/keyboard.js";

Gtk.init(null);
const fixture = GLib.getenv("EL_KEYBOARD_TEST_ROOT");
if (!fixture) throw Error("Use the isolated keyboard widget harness");
const stop = installShortcutService([
  {name: "Other app", launch: () => { throw Error("Search opened the wrong application"); }},
  {name: "Settings", launch: () => GLib.file_set_contents(fixture + "/search-proof", "Settings")},
], {});
function assert(value, message) { if (!value) throw Error(message); }
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
  const window = Gtk.Window.list_toplevels().find(win => win.get_title() === "Clipboard History — EL-OS");
  if (!window?.get_mapped()) return GLib.SOURCE_CONTINUE;
  const [optIn, status, save, clear, scroll] = window.get_child().get_children();
  assert(!save.get_sensitive(), "Clipboard history was enabled without consent");
  optIn.set_active(true);
  assert(save.get_sensitive(), "Opt-in did not enable manual saving");
  Gtk.Clipboard.get_default(Gdk.Display.get_default()).set_text("EL clipboard fixture", -1);
  save.clicked();
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
    if (status.get_text() !== "Saved for this session.") return GLib.SOURCE_CONTINUE;
    const rows = scroll.get_child().get_child();
    assert(rows.get_children()[0]?.get_child().get_text() === "EL clipboard fixture", "Clipboard text was not saved");
    clear.clicked();
    assert(rows.get_children().length === 0, "Clear history left saved items");
    optIn.set_active(false);
    assert(!save.get_sensitive(), "Disabling history left capture enabled");
    window.destroy();
    GLib.file_set_contents(fixture + "/clipboard-proof", "cleared");
    return GLib.SOURCE_REMOVE;
  });
  return GLib.SOURCE_REMOVE;
});
GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 18, () => {
  Gtk.main_quit();
  return GLib.SOURCE_REMOVE;
});
Gtk.main();
stop();
