import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {shortcutConflicts} from "../desktop/src/shortcut-config.ts";

test("shipped Sway shortcuts have no duplicate bindings", () => {
  const config = readFileSync(new URL("../desktop/sway/config", import.meta.url), "utf8");
  assert.deepEqual(shortcutConflicts(config), []);
  assert.match(config, /^bindsym Alt\+F4 kill$/m);
  assert.match(config, /^bindsym --release Super_L /m);
});

test("duplicate detection normalizes modifiers and differentiates modes and release bindings", () => {
  assert.deepEqual(shortcutConflicts(`
    set $mod Mod4
    bindsym --no-repeat Ctrl+$mod+e exec first
    bindsym Control+Super+E exec second
    bindsym --release Ctrl+Super+e exec on-release
    mode "resize" {
      bindsym Ctrl+Super+e exec only-in-mode
    }
  `), ["ctrl+e+super"]);
});
