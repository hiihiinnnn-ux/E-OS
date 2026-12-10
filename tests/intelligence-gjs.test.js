/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk?version=3.0";
import {IntelligenceClient} from "../build/desktop/intelligence.js";
import {createIntelligenceView} from "../build/desktop/intelligence-view.js";
import {loadEndpoint} from "../build/desktop/client-endpoints.js";

const [, contents] = Gio.File.new_for_path(ARGV[0]).load_contents(null);
const fixtures = JSON.parse(new TextDecoder().decode(contents));
const prompt = [{role: "user", content: "Hello, EL"}];

function check(condition, description) {
  if (!condition) throw new Error(description);
}

function waitFor(ready, description) {
  return new Promise((resolve, reject) => {
    const deadline = GLib.get_monotonic_time() + 5000000;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 15, () => {
      if (ready()) {
        resolve();
        return GLib.SOURCE_REMOVE;
      }
      if (GLib.get_monotonic_time() > deadline) {
        reject(new Error(description));
        return GLib.SOURCE_REMOVE;
      }
      return GLib.SOURCE_CONTINUE;
    });
  });
}

async function run() {
  let state;
  const client = new IntelligenceClient(value => { state = value; }, 3000, 5000);
  const connect = (id, token = fixtures[id].token) => client.connect(fixtures[id].endpoint, token);
  check(await client.send(prompt, () => {}) === "failed", "Offline sending should fail");
  await client.connect("https://production.example/el-os-test/v1", "valid-test-token");
  check(state.kind === "Error" && state.message.includes("loopback"), "Public endpoint must be disabled");
  await connect("primary", "fixture-invalid");
  check(state.kind === "Error" && state.message.includes("rejected authorization"), "Authentication rejection was not surfaced");

  const opening = connect("primary");
  check(state.kind === "Connecting", "Connection must enter Connecting");
  await opening;
  check(state.kind === "Connected" && state.service.subject === "fixture-user", "Valid fixture session did not connect");
  const deltas = [];
  check(await client.send(prompt, text => {
    check(state.writing, "Expected an incremental delta while writing");
    deltas.push(text);
  }) === "complete", "Valid stream did not complete");
  check(deltas.length === 2 && deltas.join("") === "Fixture response ✓ Hello, EL", "Incorrect streamed text");
  client.disconnect();
  check(state.kind === "Offline", "Disconnect did not clear the session");

  for (const [id, expected] of [
    ["badSession", "invalid response"],
    ["redirect", "redirect"],
    ["large", "size limit"],
    ["untrusted", "connection failed"],
  ]) {
    await connect(id);
    check(state.kind === "Error" && state.message.includes(expected), "Unexpected error for " + id);
  }
  const fast = new IntelligenceClient(value => { state = value; }, 250);
  await fast.connect(fixtures.slow.endpoint, fixtures.slow.token);
  check(state.kind === "Error" && state.message.includes("timed out"), "Expected a bounded request deadline");
  await connect("partial");
  check(await client.send(prompt, () => {}) === "failed" && state.kind === "Error", "Missing terminal frame was accepted");
  await exerciseWindows();
}

async function exerciseWindows() {
  Gtk.init(null);
  const win = new Gtk.Window({title: "EL intelligence test"});
  const root = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
  const ai = createIntelligenceView("ai");
  const engine = createIntelligenceView("engine");
  root.pack_start(ai, true, true, 0);
  root.pack_start(engine, false, false, 0);
  win.add(root);
  win.show_all();
  const find = (widget, name) => {
    if (widget.get_name() === "intelligence-" + name) return widget;
    for (const child of widget.get_children?.() ?? []) {
      const match = find(child, name);
      if (match) return match;
    }
    return null;
  };
  const aiWidget = name => find(ai, name);
  const engineWidget = name => find(engine, name);
  const transcript = () => {
    const buffer = aiWidget("transcript").get_buffer();
    return buffer.get_text(buffer.get_start_iter(), buffer.get_end_iter(), false);
  };
  try {
    aiWidget("endpoint").set_text(fixtures.primary.endpoint);
    aiWidget("save").clicked();
    check(aiWidget("state").get_text() === "Offline" && !aiWidget("send").get_sensitive(), "Save must leave chat offline");
    check(loadEndpoint("ai") === fixtures.primary.endpoint && loadEndpoint("engine") === "", "Preferences are not independent");
    check(!aiWidget("token").get_visibility(), "Access token is visible");
    aiWidget("token").set_text(fixtures.primary.token);
    aiWidget("connect").clicked();
    await waitFor(() => aiWidget("state").get_text() === "Connected", "Native EL AI did not connect");
    check(aiWidget("token").get_text() === "", "Access token was retained in the entry");
    aiWidget("composer").set_text("Native keyboard send");
    aiWidget("composer").emit("activate");
    await waitFor(() => transcript().includes("Fixture response ✓ Native keyboard send") &&
      aiWidget("send").get_sensitive(), "Native chat did not render a streamed response");
    aiWidget("clear").clicked();
    check(transcript() === "", "Clear Conversation did not clear the transcript");

    aiWidget("endpoint").set_text(fixtures.stop.endpoint);
    check(aiWidget("state").get_text() === "Offline", "Endpoint edits must disconnect");
    aiWidget("token").set_text(fixtures.stop.token);
    aiWidget("connect").clicked();
    await waitFor(() => aiWidget("state").get_text() === "Connected", "Stop fixture did not connect");
    aiWidget("composer").set_text("Stop this response");
    aiWidget("send").clicked();
    await waitFor(() => transcript().includes("First fragment") && aiWidget("stop").get_sensitive(), "Stop was unavailable while streaming");
    aiWidget("stop").clicked();
    await waitFor(() => aiWidget("chat-feedback").get_text() === "Response stopped.", "Stop did not cancel the stream");
    aiWidget("disconnect").clicked();
    check(aiWidget("state").get_text() === "Offline", "Native Disconnect did not set Offline");

    engineWidget("endpoint").set_text(fixtures.secondary.endpoint);
    engineWidget("save").clicked();
    engineWidget("token").set_text(fixtures.secondary.token);
    engineWidget("connect").clicked();
    await waitFor(() => engineWidget("state").get_text() === "Connected", "Native EL Engine did not connect");
    const service = engineWidget("service").get_text();
    check(service.includes("engine-fixture") && service.includes("Chat unavailable"), "EL Engine did not show validated service information");
    check(loadEndpoint("ai") === fixtures.primary.endpoint &&
      loadEndpoint("engine") === fixtures.secondary.endpoint, "Native apps overwrote each other's preferences");
    engineWidget("disconnect").clicked();
  } finally {
    win.destroy();
  }
  print("Native intelligence passed: GJS HTTP, TLS rejection, GTK chat, engine session, and cancellation");
}

const loop = new GLib.MainLoop(null, false);
let failure;
run().catch(error => { failure = error; }).finally(() => loop.quit());
loop.run();
if (failure) throw failure;
