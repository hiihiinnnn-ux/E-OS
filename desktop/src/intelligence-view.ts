/* SPDX-License-Identifier: Apache-2.0 */
import Gtk from "gi://Gtk?version=3.0";
import {loadEndpoint, saveEndpoint} from "./client-endpoints.js";
import type {ClientApp} from "./client-endpoints.js";
import {IntelligenceClient} from "./intelligence.js";
import {maxHistory, maxPromptChars} from "./intelligence-protocol.js";
import type {Turn} from "./intelligence-protocol.js";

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
  const endpoint = new Gtk.Entry({placeholder_text: "http://127.0.0.1:8787/el-os-test/v1", input_purpose: Gtk.InputPurpose.URL});
  endpoint.set_name("intelligence-endpoint");
  const token = new Gtk.Entry({visibility: false, input_purpose: Gtk.InputPurpose.PASSWORD});
  token.set_name("intelligence-token");
  const status = label("Offline", "intelligence-state");
  const info = label("Local test service only. Production sign-in is unavailable.", "intelligence-service");
  const feedback = label("", "intelligence-preferences-feedback");
  for (const widget of [info, feedback]) widget.get_style_context().add_class("el-muted");
  try {
    endpoint.set_text(loadEndpoint(app));
  } catch {
    feedback.set_text("The saved endpoint could not be read.");
  }

  const controls = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8});
  const save = button("Sa_ve endpoint", "intelligence-save", () => {
    try {
      saveEndpoint(app, endpoint.get_text());
      feedback.set_text(endpoint.get_text().trim() ? "Endpoint saved." : "Endpoint cleared.");
    } catch {
      feedback.set_text("Could not save. Use an HTTPS URL or loopback HTTP URL without credentials, queries, or fragments.");
    }
  });
  const connect = button("_Connect", "intelligence-connect", () => {
    const credential = token.get_text();
    token.set_text("");
    chat?.clear();
    void client.connect(endpoint.get_text(), credential);
  });
  const disconnect = button("_Disconnect", "intelligence-disconnect", () => {
    token.set_text("");
    client.disconnect();
  });
  disconnect.set_sensitive(false);
  for (const widget of [save, connect, disconnect]) controls.pack_start(widget, false, false, 0);
  for (const widget of [status, info, entryRow("Service _endpoint", endpoint), entryRow("Test access _token", token), controls, feedback]) {
    panel.pack_start(widget, false, false, 0);
  }
  let chat: ReturnType<typeof createChat> | undefined;
  const client = new IntelligenceClient(state => {
    status.set_text(state.kind === "Error" ? "Error — " + state.message : state.kind);
    const connected = state.kind === "Connected";
    const active = connected || state.kind === "Connecting";
    connect.set_sensitive(!active);
    disconnect.set_sensitive(active);
    token.set_sensitive(!active);
    info.set_text(connected
      ? `Local test service: ${state.service.service}\nAuthenticated as ${state.service.subject}. ${state.service.chat ? "Chat available." : "Chat unavailable."}`
      : "Local test service only. Production sign-in is unavailable.");
    chat?.setReady(connected && state.service.chat, connected && state.writing);
  });
  endpoint.connect("changed", () => {
    token.set_text("");
    client.disconnect();
    feedback.set_text("");
  });
  if (app === "ai") {
    chat = createChat(client);
    panel.pack_start(chat.view, true, true, 0);
  }
  panel.connect("destroy", () => client.disconnect(false));
  return panel;
}

function createChat(client: IntelligenceClient) {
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
    });
    if (current !== turn) return;
    append("\n\n");
    if (result === "complete" && reply.trim()) {
      history = [...messages, {role: "assistant", content: reply}];
    }
    feedback.set_text(result === "stopped" ? "Response stopped." : result === "failed" ? "Response interrupted." : "");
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
