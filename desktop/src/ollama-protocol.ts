/* SPDX-License-Identifier: Apache-2.0 */
import {decode, IntelligenceError, invalid, parseObject, validateTurns} from "./intelligence-protocol.js";
import type {Frame, Turn} from "./intelligence-protocol.js";

export const ollamaModelsPath = "/api/tags";
export const ollamaChatPath = "/api/chat";
export const maxModelListBytes = 512 * 1024;
const maxModels = 1024;

export type OllamaModel = {
  id: string;
  name: string;
  size?: number;
  digest?: string;
  format?: string;
  family?: string;
  parameters?: string;
  quantization?: string;
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function modelName(value: unknown): value is string {
  return typeof value === "string" && value.length <= 256 &&
    /^(?:[a-z0-9][a-z0-9_.:-]*\/)*[a-z0-9][a-z0-9_.-]*(?::[a-z0-9][a-z0-9_.-]*)?$/i.test(value);
}

function label(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= 64 && /^[A-Za-z0-9][A-Za-z0-9 ._+-]*$/.test(value)
    ? value : undefined;
}

function cloudName(name: string): boolean {
  return /(?:^|[:_-])cloud(?:$|[:_-])/i.test(name.split("/").at(-1)!);
}

export function parseOllamaModels(text: string): OllamaModel[] {
  const {models} = parseObject(text);
  // Ollama's list handler can marshal a nil model list as null.
  if (models === null) return [];
  if (!Array.isArray(models) || models.length > maxModels) throw invalid();
  const installed = new Map<string, OllamaModel | null>();
  for (const row of models) {
    if (!record(row)) throw invalid();
    const id = row.model ?? row.name;
    const name = row.name ?? id;
    if (!modelName(id) || !modelName(name)) throw invalid();
    // Some releases list more than one manifest for the same tag. Keep only
    // references that unambiguously identify the selected model.
    const key = id.toLowerCase();
    if (installed.has(key) || cloudName(id) || cloudName(name) ||
        [row.remote_model, row.remote_host].some(value => value !== undefined && value !== null && value !== "")) {
      installed.set(key, null);
      continue;
    }
    const details = record(row.details) ? row.details : {};
    installed.set(key, {
      id, name,
      size: typeof row.size === "number" && Number.isSafeInteger(row.size) && row.size >= 0 ? row.size : undefined,
      digest: typeof row.digest === "string" && /^(?:sha256:)?[a-f0-9]{64}$/i.test(row.digest) ? row.digest : undefined,
      format: label(details.format), family: label(details.family),
      parameters: label(details.parameter_size), quantization: label(details.quantization_level),
    });
  }
  return Array.from(installed.values()).filter(model => model !== null);
}

export function ollamaChatBody(model: OllamaModel, messages: Turn[]): string {
  validateTurns(messages);
  return JSON.stringify({model: model.id, messages, stream: true});
}

export function parseOllamaFrame(bytes: Uint8Array, model: OllamaModel): Frame {
  const value = parseObject(decode(bytes));
  if (typeof value.error === "string") throw new IntelligenceError("Ollama interrupted the response.");
  if (typeof value.done !== "boolean" || value.model !== model.id || !record(value.message) ||
      value.message.role !== "assistant" || typeof value.message.content !== "string" ||
      /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value.message.content)) throw invalid();
  const text = value.message.content;
  return value.done ? {type: "done", text} : {type: "delta", text};
}
