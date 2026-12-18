/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {createTerminalPanel} from "../build/desktop/terminal-panel.js";
import {commandArguments, developerPath, executable} from "../build/desktop/developer-paths.js";

Gtk.init(null);
const root = GLib.getenv("EL_TERMINAL_TEST_ROOT");
if (!root) throw Error("Use the isolated native desktop harness");
const cwd = GLib.build_filenamev([root, "EL project بغداد"]);
const file = name => GLib.build_filenamev([cwd, name]);
function assert(value, message) { if (!value) throw Error(message); }
assert(developerPath(cwd, true) === cwd, "Unicode working directory was lost");
try {
  developerPath(GLib.build_filenamev([root, "link"]), true);
  throw Error("Symbolic link accepted");
} catch (error) { assert(String(error).includes("symbolic link") && !String(error).includes("accepted"), String(error)); }
try {
  executable("el-test-missing-executable");
  throw Error("Missing executable accepted");
} catch (error) { assert(String(error).includes("unavailable"), String(error)); }
const [program, literal] = commandArguments("printf 'spaces;$(false)'");
assert(program.endsWith("/printf") && literal === "spaces;$(false)", "Command text changed meaning");

const window = new Gtk.Window({title: "EL Terminal — native PTY test", default_width: 920, default_height: 540});
const panel = createTerminalPanel(cwd, ["/bin/bash", "--noprofile", "--norc", "-i"]);
const term = panel.initial;
window.add(panel.body);
window.show_all();
const read = name => new TextDecoder().decode(GLib.file_get_contents(file(name))[1]).trim();
const feed = (terminal, value) => terminal.feed_child(new TextEncoder().encode(value));
const exists = name => GLib.file_test(file(name), GLib.FileTest.EXISTS);
const capture = GLib.getenv("EL_TERMINAL_TEST_PNG");
let stage = 0, ticks = 0, passed = false, second, split;
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
  try {
    assert(++ticks < 200, "PTY test timed out at stage " + stage);
    if (stage === 0 && term.get_pty()) {
      feed(term, '[[ -t 0 && -t 1 && $- == *m* ]] && pwd > started; stty size > first-size\n');
      stage++;
    } else if (stage === 1 && exists("first-size")) {
      assert(read("started") === cwd, "Bash did not start with job control in the selected directory");
      window.resize(1140, 650);
      stage++;
    } else if (stage === 2) {
      const [, cols] = read("first-size").split(" ").map(Number);
      if (term.get_column_count() === cols) return GLib.SOURCE_CONTINUE;
      feed(term, 'stty size > new-size; printf "\\033[32mNative UTF-8: بغداد ✓\\033[0m\\n"; printf started > sleeping; sleep 60; printf "%s" "$?" > interrupted\n');
      stage++;
    } else if (stage === 3 && exists("sleeping")) {
      assert(read("first-size") !== read("new-size"), "PTY dimensions did not follow GTK resize");
      feed(term, "\x03");
      stage++;
    } else if (stage === 4) {
      // Interactive Bash may abandon the rest of the command line after SIGINT.
      feed(term, 'printf "%s" "$?" > interrupt-code; printf "Bash PTY ready\\n"\n');
      stage++;
    } else if (stage === 5 && exists("interrupt-code")) {
      assert(read("interrupt-code") === "130", "Foreground job did not receive SIGINT");
      const contents = Gio.MemoryOutputStream.new_resizable();
      term.write_contents_sync(contents, 0, null);
      contents.close(null);
      const text = new TextDecoder().decode(contents.steal_as_bytes().get_data());
      assert(text.includes("Native UTF-8: بغداد ✓"), "Actual VTE output lost Unicode or ANSI rendering");
      second = panel.addTab(cwd, ["/bin/bash", "--noprofile", "--norc", "-i"]);
      split = panel.split();
      assert(second !== term && split !== second, "Tabs and split did not create distinct terminals");
      stage++;
    } else if (stage === 6 && second.get_pty() && split.get_pty()) {
      assert(second.get_column_count() > 30 && split.get_column_count() > 30, "Split panes did not divide available width");
      feed(second, 'elai agent --help > agent-help && elai git --version > git-version; printf "\\033[32mPTY active\\033[0m\\n"; pwd > left-pane\n');
      feed(split, 'printf "Separate Bash PTY\\n"; pwd > right-pane\n');
      stage++;
    } else if (stage === 7 && exists("left-pane") && exists("right-pane")) {
      assert(read("left-pane") === cwd && read("right-pane") === cwd, "Separate panes did not inherit working directory");
      assert(read("agent-help").includes("Read-only agent"), "EL Agent did not start in VTE");
      assert(read("git-version").includes("git version"), "Git handoff failed in VTE");
      if (capture) {
        const pixbuf = Gdk.pixbuf_get_from_window(window.get_window(), 0, 0, window.get_allocated_width(), window.get_allocated_height());
        assert(pixbuf, "Could not read native window pixels");
        pixbuf.savev(capture, "png", [], []);
      }
      passed = true;
      print("EL_TERMINAL_PTY_PASS");
      window.destroy();
      Gtk.main_quit();
      return GLib.SOURCE_REMOVE;
    }
    return GLib.SOURCE_CONTINUE;
  } catch (error) {
    printerr(String(error));
    window.destroy();
    Gtk.main_quit();
    return GLib.SOURCE_REMOVE;
  }
});
Gtk.main();
if (!passed) throw Error("Native terminal test failed");
