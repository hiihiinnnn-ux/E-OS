/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {loadEndpoint, parseEndpoint, saveEndpoint} from "../build/desktop/client-endpoints.js";

const configDir = GLib.get_user_config_dir();
const runtimeDir = GLib.getenv("XDG_RUNTIME_DIR");
if (!runtimeDir || configDir !== GLib.build_filenamev([runtimeDir, "endpoint-test"]) ||
    GLib.file_test(configDir, GLib.FileTest.EXISTS)) {
  throw new Error("Use the test-desktop harness to obtain a fresh configuration directory");
}

function equal(actual, expected) {
  if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`);
}

function rejects(action) {
  try {
    action();
  } catch {
    return;
  }
  throw new Error("Expected invalid endpoint to be rejected");
}

const ai = "https://assistant.example/v1";
const engine = "http://127.0.0.1:11434";
equal(loadEndpoint("ai"), "");
equal(loadEndpoint("engine"), "");
equal(parseEndpoint("http://[::1]:11434"), "http://[::1]:11434");
equal(parseEndpoint(" http://localhost:11434 "), "http://localhost:11434");

saveEndpoint("ai", ai);
equal(loadEndpoint("engine"), "");
saveEndpoint("engine", engine);
equal(loadEndpoint("ai"), ai);
equal(loadEndpoint("engine"), engine);
for (const value of [
  "/v1",
  "file:///etc/hosts",
  "https:///v1",
  "https://example.org:70000",
  "https://example.org/a b",
  "https://example.org/" + "a".repeat(512),
  "https://name:password@example.org/",
  "https://@example.org/",
  "https://example.org/?",
  "https://example.org/#",
  "http://localhost.example.org",
  "http://192.168.1.1",
]) {
  rejects(() => saveEndpoint("ai", value));
}
equal(loadEndpoint("ai"), ai);

const aiFile = Gio.File.new_for_path(GLib.build_filenamev([configDir, "el-os", "ai.endpoint"]));
const info = aiFile.query_info("unix::mode", Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
equal(info.get_attribute_uint32("unix::mode") & 0o777, 0o600);
saveEndpoint("ai", "");
equal(loadEndpoint("ai"), "");
equal(loadEndpoint("engine"), engine);

aiFile.replace_contents("invalid persisted endpoint", null, false, Gio.FileCreateFlags.NONE, null);
rejects(() => loadEndpoint("ai"));
saveEndpoint("ai", ai);
equal(loadEndpoint("ai"), ai);

const noFollow = Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS;
aiFile.set_attribute_uint32("unix::mode", 0o644, noFollow, null);
rejects(() => loadEndpoint("ai"));
saveEndpoint("ai", ai);
equal(loadEndpoint("ai"), ai);

const directory = aiFile.get_parent();
const outside = directory.get_parent().get_child("outside");
aiFile.delete(null);
const engineFile = directory.get_child("engine.endpoint");
aiFile.make_symbolic_link(engineFile.get_path(), null);
rejects(() => loadEndpoint("ai"));
saveEndpoint("ai", ai);
equal(loadEndpoint("ai"), ai);
equal(loadEndpoint("engine"), engine);

directory.move(outside, Gio.FileCopyFlags.NONE, null, null);
directory.make_symbolic_link(outside.get_path(), null);
rejects(() => loadEndpoint("ai"));
rejects(() => saveEndpoint("ai", engine));
const [, bytes] = outside.get_child("ai.endpoint").load_contents(null);
equal(new TextDecoder().decode(bytes).trim(), ai);
print("EL client endpoint checks passed");
