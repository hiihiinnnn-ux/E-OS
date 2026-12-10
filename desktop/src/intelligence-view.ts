/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import {loadEndpoint, saveEndpoint} from "./client-endpoints.js";
import type {ClientApp, IntelligenceProvider} from "./client-endpoints.js";
import {IntelligenceClient} from "./intelligence.js";
import {maxHistory, maxPromptChars} from "./intelligence-protocol.js";
import type {Turn} from "./intelligence-protocol.js";
import type {OllamaModel} from "./ollama-protocol.js";

function label(text: string, name = "") {
  const widget = new Gtk.Label({label: text, xalign: 0, wrap: true, use_markup: false});
  if (name) widget.set_name(name);
  return widget;
}

function button(text: string, name: string, action: () => void) {
  const widget = Gtk.Button.new_with_mnemonic(text);
  widget.set_name(name);
  widget.connect("clicked", action);
  return widget;
}

function entryRow(caption: string, entry: any) {
  const row = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 10});
  const title = new Gtk.Label({label: caption, use_underline: true, mnemonic_widget: entry, xalign: 0});
  row.pack_start(title, false, false, 0);
  row.pack_start(entry, true, true, 0);
  return row;
}

export function createIntelligenceView(app: ClientApp) {
  const panel = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 8});
  panel.get_style_context().add_class("el-card");
  const providerField = new Gtk.ComboBoxText();
  providerField.set_name("intelligence-provider");
  providerField.append("test", "EL local test service");
  providerField.append("ollama", "Ollama (local)");
  const endpoint = new Gtk.Entry({input_purpose: Gtk.InputPurpose.URL});
  endpoint.set_name("intelligence-endpoint");
  const token = new Gtk.Entry({visibility: false, input_purpose: Gtk.InputPurpose.PASSWORD});
  token.set_name("intelligence-token");
  const status = label("Offline", "intelligence-state");
  const info = label("Local test service only. Production sign-in is unavailable.", "intelligence-service");
  const feedback = label("", "intelligence-preferences-feedback");
  for (const widget of [info, feedback]) widget.get_style_context().add_class("el-muted");
  let provider: IntelligenceProvider = "test";
  try {
    if (loadEndpoint(app, "ollama")) provider = "ollama";
  } catch { /* Loading the selected provider below reports its own error. */ }
  providerField.set_active_id(provider);

  const tokenRow = entryRow("Test access _token", token);
  const picker = new Gtk.ComboBoxText();
  picker.set_name("intelligence-model");
  const modelRow = entryRow("_Model", picker);
  const consent = Gtk.CheckButton.new_with_mnemonic("Ollama _cloud features are disabled");
  consent.set_name("intelligence-local-consent");
  const inventory = new Gtk.TextView({editable: false, cursor_visible: false, wrap_mode: Gtk.WrapMode.WORD_CHAR});
  inventory.set_name("intelligence-inventory");
  inventory.get_accessible().set_name("Installed models");
  const modelList = new Gtk.ScrolledWindow({min_content_height: 125, vexpand: true});
  modelList.add(inventory);
  for (const widget of [tokenRow, modelRow, consent, modelList]) {
    widget.show_all();
    widget.set_no_show_all(true);
  }

  const controls = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8});
  const save = button("Sa_ve endpoint", "intelligence-save", () => {
    try {
      saveEndpoint(app, endpoint.get_text(), provider);
      feedback.set_text(endpoint.get_text().trim() ? "Endpoint saved." : "Endpoint cleared.");
    } catch {
      feedback.set_text("Could not save. Use an HTTPS URL or loopback HTTP URL without credentials, queries, or fragments.");
    }
  });
  const connect = button("_Connect", "intelligence-connect", () => {
    const credential = token.get_text();
    token.set_text("");
    chat?.clear();
    void client.connect(endpoint.get_text(), credential, provider);
  });
  const disconnect = button("_Disconnect", "intelligence-disconnect", () => {
    token.set_text("");
    client.disconnect();
  });
  disconnect.set_sensitive(false);
  for (const widget of [save, connect, disconnect]) controls.pack_start(widget, false, false, 0);
  const refresh = button("_Refresh models", "intelligence-refresh", () => {
    if (provider === "ollama" && connected) void client.connect(endpoint.get_text(), "", provider);
  });
  refresh.show();
  refresh.set_no_show_all(true);
  if (app === "engine") controls.pack_start(refresh, false, false, 0);
  for (const widget of [status, info, entryRow("Service _type", providerField), entryRow("Service _endpoint", endpoint), tokenRow, controls, feedback]) {
    panel.pack_start(widget, false, false, 0);
  }
  let chat: ReturnType<typeof createChat> | undefined;
  const emptyModels: OllamaModel[] = [];
  let models = emptyModels;
  let updatingModels = false;
  let connected = false;
  let writing = false;
  let canTestChat = false;

  function renderAvailability() {
    const ollama = provider === "ollama";
    const selected = ollama ? picker.get_active_id() : null;
    picker.set_sensitive(connected && models.length > 0 && !writing);
    consent.set_sensitive(connected && models.length > 0 && !writing);
    chat?.setReady(connected && (ollama ? !!selected && consent.get_active() : canTestChat), writing);
  }

  const client = new IntelligenceClient(state => {
    status.set_text(state.kind === "Error" ? "Error — " + state.message : state.kind);
    connected = state.kind === "Connected";
    writing = state.kind === "Connected" && state.writing;
    const active = connected || state.kind === "Connecting";
    connect.set_sensitive(!active);
    disconnect.set_sensitive(active);
    token.set_sensitive(!active);
    refresh.set_sensitive(connected && provider === "ollama");
    const service = state.kind === "Connected" ? state.service : null;
    canTestChat = service?.provider === "test" && service.chat;
    const currentModels = service?.provider === "ollama" ? service.models : emptyModels;
    if (currentModels !== models) {
      models = currentModels;
      if (app === "ai") {
        updatingModels = true;
        picker.remove_all();
        for (const model of models) picker.append(model.id, model.name);
        updatingModels = false;
      } else {
        inventory.get_buffer().set_text(models.map(formatModel).join("\n\n"), -1);
      }
    }
    if (!connected) consent.set_active(false);
    if (service?.provider === "test") {
      info.set_text(`Local test service: ${service.service}\nAuthenticated as ${service.subject}. ${service.chat ? "Chat available." : "Chat unavailable."}`);
    } else if (service?.provider === "ollama") {
      info.set_text(models.length ? `${models.length} local model(s) reported by Ollama.` : "Ollama reported no usable local models.");
    } else {
      info.set_text(provider === "ollama" ? "Connect to a running Ollama server on this machine." : "Local test service. Production sign-in is unavailable.");
    }
    renderAvailability();
  });
  endpoint.connect("changed", () => {
    token.set_text("");
    client.disconnect();
    feedback.set_text("");
  });
  function showProvider() {
    const ollama = provider === "ollama";
    tokenRow.set_visible(!ollama);
    modelRow.set_visible(ollama && app === "ai");
    consent.set_visible(ollama && app === "ai");
    modelList.set_visible(ollama && app === "engine");
    refresh.set_visible(ollama && app === "engine");
    endpoint.set_placeholder_text(ollama ? "http://127.0.0.1:11434" : "http://127.0.0.1:8787/el-os-test/v1");
    let saved = "";
    let message = "";
    try {
      saved = loadEndpoint(app, provider);
    } catch {
      message = "The saved endpoint could not be read.";
    }
    endpoint.set_text(saved);
    client.disconnect();
    feedback.set_text(message);
  }
  providerField.connect("changed", () => {
    provider = providerField.get_active_id() === "ollama" ? "ollama" : "test";
    token.set_text("");
    chat?.clear();
    showProvider();
  });
  if (app === "ai") {
    chat = createChat(client, () => provider === "ollama" ? picker.get_active_id() ?? undefined : undefined);
    picker.connect("changed", () => {
      if (updatingModels) return;
      chat?.clear();
      renderAvailability();
    });
    consent.connect("toggled", renderAvailability);
    panel.pack_start(modelRow, false, false, 0);
    panel.pack_start(consent, false, false, 0);
    panel.pack_start(chat.view, true, true, 0);
  } else {
    panel.pack_start(modelList, true, true, 0);
  }
  showProvider();
  panel.connect("destroy", () => client.disconnect(false));
  return panel;
}

function formatModel(model: OllamaModel): string {
  const lines = [model.name];
  if (model.name !== model.id) lines.push("Tag " + model.id);
  if (model.size !== undefined) lines.push("Size " + model.size.toLocaleString() + " bytes");
  if (model.format) lines.push("Format " + model.format);
  if (model.family) lines.push("Family " + model.family);
  if (model.parameters) lines.push("Parameters " + model.parameters);
  if (model.quantization) lines.push("Quantization " + model.quantization);
  if (model.digest) lines.push("Digest " + model.digest);
  return lines.join("\n");
}

function createChat(client: IntelligenceClient, getModel: () => string | undefined) {
  const view = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 8});
  const transcript = new Gtk.TextView({editable: false, cursor_visible: false, wrap_mode: Gtk.WrapMode.WORD_CHAR});
  transcript.set_name("intelligence-transcript");
  transcript.get_accessible().set_name("Conversation");
  const scroll = new Gtk.ScrolledWindow({min_content_height: 145, vexpand: true});
  scroll.add(transcript);
  const buffer = transcript.get_buffer();
  const composer = new Gtk.Entry({max_length: maxPromptChars});
  composer.set_name("intelligence-composer");
  const feedback = label("", "intelligence-chat-feedback");
  feedback.get_style_context().add_class("el-muted");
  let history: Turn[] = [];
  let ready = false;
  let streaming = false;
  let turn = 0;
  let displayedTurns = 0;

  function append(text: string) {
    buffer.insert(buffer.get_end_iter(), text, -1);
    transcript.scroll_to_iter(buffer.get_end_iter(), 0, false, 0, 0);
  }

  function clear() {
    turn++;
    history = [];
    displayedTurns = 0;
    buffer.set_text("", -1);
    composer.set_text("");
    feedback.set_text("");
  }

  async function submit() {
    const content = composer.get_text().trim();
    if (!ready || streaming || !content) return;
    const current = ++turn;
    if (++displayedTurns > 20) {
      buffer.set_text("", -1);
      displayedTurns = 1;
    }
    const user: Turn = {role: "user", content};
    const messages = [...history, user].slice(-maxHistory);
    composer.set_text("");
    append(`You\n${content}\n\nEL AI\n`);
    let reply = "";
    const result = await client.send(messages, delta => {
      if (current !== turn) return;
      reply += delta;
      append(delta);
      feedback.set_text("Receiving response…");
    }, getModel());
    if (current !== turn) return;
    append("\n\n");
    if (result === "complete" && reply.trim()) {
      history = [...messages, {role: "assistant", content: reply}];
    }
    feedback.set_text(result === "stopped" ? "Response stopped." : result === "failed" ? "Response interrupted." :
      reply.trim() ? "" : "No text was returned.");
  }

  const send = button("_Send", "intelligence-send", () => { void submit(); });
  const stop = button("S_top", "intelligence-stop", () => client.stop());
  const reset = button("C_lear conversation", "intelligence-clear", clear);
  composer.connect("activate", () => send.clicked());
  function setReady(enabled: boolean, writing: boolean) {
    ready = enabled;
    streaming = writing;
    composer.set_sensitive(ready && !streaming);
    send.set_sensitive(ready && !streaming);
    stop.set_sensitive(streaming);
    reset.set_sensitive(!streaming);
    if (streaming) feedback.set_text("Waiting for response…");
  }
  setReady(false, false);
  const actions = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8});
  for (const widget of [send, stop, reset]) actions.pack_start(widget, false, false, 0);
  view.pack_start(scroll, true, true, 0);
  for (const widget of [entryRow("_Message", composer), actions, feedback]) view.pack_start(widget, false, false, 0);
  view.connect("destroy", () => { turn++; });
  return {view, setReady, clear};
}
