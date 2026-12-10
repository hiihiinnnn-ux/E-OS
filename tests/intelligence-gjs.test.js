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
  await exerciseOllama();
  await exerciseWindows();
}

async function exerciseOllama() {
  let state;
  const client = new IntelligenceClient(value => { state = value; }, 250, 3000);
  const connect = id => client.connect(fixtures[id].endpoint, "unused-test-credential", "ollama");
  const send = (content, onDelta = () => {}, model = "fixture-a:latest") =>
    client.send([{role: "user", content}], onDelta, model);
  await client.connect("https://example.invalid", "", "ollama");
  check(state.kind === "Error" && state.message.includes("loopback"), "Ollama accepted a non-loopback host");
  await client.connect(fixtures.ollama.endpoint + "/api/tags", "", "ollama");
  check(state.kind === "Error", "Ollama accepted a base URL with a path");
  await connect("ollama");
  check(state.kind === "Connected" && state.service.provider === "ollama", "Ollama fixture did not connect");
  check(state.service.models.map(model => model.id).join(",") === "fixture-a:latest,fixture-b:latest", "Cloud or ambiguous models were accepted");
  check(state.service.models[0].size === 1234567890 && state.service.models[1].size === undefined, "Incorrect metadata");
  check(await send("Cloud must be rejected", () => {}, "fixture:cloud") === "failed", "An undiscovered model was accepted");
  const chunks = [];
  check(await send("Model reply", text => chunks.push(text)) === "complete", "Ollama stream did not complete");
  check(chunks.join("") === "Local fixture ✓ Model reply", "Ollama did not deliver UTF-8 or terminal content");
  check(await send("Stream error") === "failed" && state.kind === "Error" &&
    state.message === "Ollama interrupted the response.", "Ollama stream error was not sanitized");
  await connect("ollamaEmpty");
  check(state.kind === "Connected" && state.service.models.length === 0, "Empty inventory did not connect");
  check(await send("Empty inventory must stay idle") === "failed", "Empty catalog enabled a send");
  await connect("ollamaStale");
  check(await send("Model changed") === "failed" && state.kind === "Error" && state.message.includes("no longer installed"),
    "Changed digest did not block the prompt");
  for (const [id, expected] of [
    ["ollamaBad", "invalid response"],
    ["ollamaSlow", "timed out"],
    ["ollamaLarge", "size limit"],
    ["ollamaRedirect", "redirect"],
  ]) {
    await connect(id);
    check(state.kind === "Error" && state.message.includes(expected), "Unexpected Ollama error for " + id);
  }
  client.disconnect();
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

    aiWidget("provider").set_active_id("ollama");
    check(!aiWidget("token").get_mapped(), "Ollama displayed a test token field");
    aiWidget("endpoint").set_text(fixtures.ollama.endpoint);
    aiWidget("save").clicked();
    check(aiWidget("state").get_text() === "Offline", "Saving Ollama endpoint connected automatically");
    aiWidget("connect").clicked();
    await waitFor(() => aiWidget("state").get_text() === "Connected", "Native Ollama did not connect");
    check(!aiWidget("send").get_sensitive(), "Ollama enabled Send with no selected model");
    aiWidget("model").set_active_id("fixture-a:latest");
    check(!aiWidget("send").get_sensitive(), "Ollama enabled Send without local chat consent");
    aiWidget("local-consent").set_active(true);
    check(aiWidget("send").get_sensitive(), "Ollama chat did not become available after consent");
    aiWidget("composer").set_text("Local keyboard send");
    aiWidget("composer").emit("activate");
    await waitFor(() => transcript().includes("Local fixture ✓ Local keyboard send") &&
      aiWidget("send").get_sensitive(), "Ollama stream did not render in GTK");
    aiWidget("composer").set_text("Local follow-up");
    aiWidget("send").clicked();
    await waitFor(() => transcript().includes("Local fixture ✓ Local follow-up") &&
      aiWidget("send").get_sensitive(), "Ollama follow-up did not use chat history");
    aiWidget("model").set_active_id("fixture-b:latest");
    check(transcript() === "", "Model change retained conversation history");
    aiWidget("composer").set_text("Stop local reply");
    aiWidget("send").clicked();
    await waitFor(() => transcript().includes("Partial local reply") && aiWidget("stop").get_sensitive(),
      "Local stream did not enable Stop");
    aiWidget("stop").clicked();
    await waitFor(() => aiWidget("chat-feedback").get_text() === "Response stopped.", "Ollama Stop did not cancel");
    aiWidget("provider").set_active_id("test");
    check(aiWidget("state").get_text() === "Offline" && !aiWidget("send").get_sensitive() &&
      aiWidget("endpoint").get_text() === fixtures.primary.endpoint && transcript() === "",
      "Switching providers retained a session, endpoint, or conversation");

    engineWidget("provider").set_active_id("ollama");
    engineWidget("endpoint").set_text(fixtures.ollamaEngine.endpoint);
    engineWidget("save").clicked();
    engineWidget("connect").clicked();
    await waitFor(() => engineWidget("state").get_text() === "Connected", "EL Engine inventory did not connect");
    const inventory = engineWidget("inventory").get_buffer();
    const models = inventory.get_text(inventory.get_start_iter(), inventory.get_end_iter(), false);
    check(models.includes("fixture-a:latest") && models.includes("bytes") && models.includes("Q4_K_M") &&
      models.includes("fixture-b:latest") && !models.includes("cloud"), "EL Engine inventory omitted local metadata or displayed cloud data");
    engineWidget("refresh").clicked();
    await waitFor(() => engineWidget("service").get_text().includes("no usable local models"), "EL Engine refresh did not update the catalog");
    check(loadEndpoint("ai", "ollama") === fixtures.ollama.endpoint &&
      loadEndpoint("engine", "ollama") === fixtures.ollamaEngine.endpoint &&
      loadEndpoint("ai") === fixtures.primary.endpoint && loadEndpoint("engine") === fixtures.secondary.endpoint,
      "Applications or adapters overwrote each other's endpoint files");
    engineWidget("disconnect").clicked();
  } finally {
    win.destroy();
  }
  print("Native intelligence passed: GJS HTTP, TLS rejection, GTK chat, engine session, and cancellation");
  print("Mock Ollama passed: installed inventory and refresh, explicit consent, model selection, GTK streamed chat, and Stop");
}

const loop = new GLib.MainLoop(null, false);
let failure;
run().catch(error => { failure = error; }).finally(() => loop.quit());
loop.run();
if (failure) throw failure;
