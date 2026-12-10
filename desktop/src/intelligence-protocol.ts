/* SPDX-License-Identifier: Apache-2.0 */
export const testPath = "/el-os-test/v1";
export const maxPromptChars = 2000;
export const maxHistory = 9;
export const maxReplyChars = 16000;
export const maxFrameBytes = 8192;
export const maxStreamBytes = 128 * 1024;
export const maxSessionBytes = 4096;

export type Turn = {role: "user" | "assistant"; content: string};
export type ServiceInfo = {subject: string; service: string; chat: boolean};
export type Frame = {type: "delta"; text: string} | {type: "done"; text?: string};

export class IntelligenceError extends Error {}

export function parseObject(text: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw invalid();
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}

export function invalid() {
  return new IntelligenceError("The service returned an invalid response.");
}

export function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", {fatal: true}).decode(bytes);
  } catch {
    throw invalid();
  }
}

export function parseSession(text: string): ServiceInfo {
  const {version, subject, service, chat} = parseObject(text);
  if (version !== 1 || typeof subject !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(subject) ||
      typeof service !== "string" || !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/.test(service) || typeof chat !== "boolean") {
    throw invalid();
  }
  return {subject, service, chat};
}

export function parseFrame(bytes: Uint8Array): Frame {
  const value = parseObject(decode(bytes));
  if (value.type === "done") return {type: "done"};
  if (value.type !== "delta" || typeof value.text !== "string" || !value.text ||
      /[\x00-\x08\x0B-\x1F\x7F]/.test(value.text)) {
    throw invalid();
  }
  return {type: "delta", text: value.text};
}

export function validateTurns(messages: Turn[]): void {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > maxHistory ||
      messages.length % 2 !== 1 || messages.some((message, index) => {
        const user = index % 2 === 0;
        return message.role !== (user ? "user" : "assistant") ||
          typeof message.content !== "string" || !message.content.trim() ||
          message.content.length > (user ? maxPromptChars : maxReplyChars);
      })) {
    throw new IntelligenceError("The conversation exceeds the chat limits.");
  }
}

export function chatBody(messages: Turn[]): string {
  validateTurns(messages);
  return JSON.stringify({version: 1, messages});
}
