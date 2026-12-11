/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import GLib from "gi://GLib";
import {installShortcutService} from "../build/desktop/keyboard.js";

Gtk.init(null);
const fixture = GLib.getenv("EL_KEYBOARD_TEST_ROOT");
if (!fixture) throw Error("Use the isolated keyboard widget harness");
const stop = installShortcutService([
  {name: "Other app", launch: () => { throw Error("Search opened the wrong application"); }},
  {name: "Settings", launch: () => GLib.file_set_contents(fixture + "/search-proof", "Settings")},
], {});
GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 18, () => {
  Gtk.main_quit();
  return GLib.SOURCE_REMOVE;
});
Gtk.main();
stop();
