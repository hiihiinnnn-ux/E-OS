# Native intelligence connectivity

EL AI and EL Engine use GTK3, GJS and libsoup 3. Each window starts offline. Saving changes the current Linux user's endpoint preference. Preferences are separate for each app and adapter. Editing the endpoint, switching adapters, disconnecting, closing the window or encountering a request failure cancels active work and discards the session. Starting a new connection also clears the chat.

## Local Ollama

In the native window, choose **Ollama (local)**, enter the origin of an already-running local Ollama service, and select **Connect**. For example, use `http://127.0.0.1:11434`. A literal IPv4 or IPv6 loopback address is required. HTTPS, when used, verifies the server certificate against the system trust store. The connection bypasses proxies, refuses redirects, and sends no authorization header or cookie.

EL Engine displays a read-only inventory with **Refresh models**. Names, sizes in bytes, format, family, parameter count, quantization and digest appear when the server supplies valid values. EL AI requires the user to choose a model and confirm that cloud features are disabled before sending a prompt. The confirmation is specific to the connection and is cleared on disconnect. See [Ollama's local-only settings](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features).

| User action | Documented request |
| --- | --- |
| Connect or refresh | [`GET /api/tags`](https://docs.ollama.com/api/tags) |
| Send | Recheck the selected tag and its digest when available with `GET /api/tags`, then [`POST /api/chat`](https://docs.ollama.com/api/chat) with `model`, `messages`, and `stream: true` |
| Stop | Cancel the current HTTP request and discard any partial reply from future conversation history |

The catalog filters entries with remote-model metadata, cloud tags, and ambiguous duplicate IDs. A loopback URL does not attest to how a server handles its own outbound traffic. Use a trusted local server with Ollama's cloud features disabled. EL-OS does not read or modify the server configuration, install or start Ollama, or make model pull, delete, or other management requests.

Chat uses the same [NDJSON framing](https://docs.ollama.com/api/streaming), requires a terminal `done: true` frame, and renders assistant text as plain GTK text. Thinking and tool-call fields are ignored. The catalog is limited to 512 KiB and 1,024 records. Chat retains the existing 128 KiB stream, 8 KiB frame and 16,000-character reply bounds. Catalog requests have a 15-second deadline. Ollama chat allows up to 180 seconds with a 60-second socket I/O timeout so a local model can load. Saving, selecting a model, and opening an app send no prompts. Switching models clears the previous conversation.

## Local test protocol v1

Run the fixture on an isolated Linux desktop with Node 24.

```sh
node scripts/mock-intelligence.mjs /path/to/new-private-directory
```

The fixture binds an ephemeral port on `127.0.0.1`. It displays its endpoint and writes a generated synthetic token to the mode-`0600` file `access-token` in the new directory. Open that file privately and enter the token in the native app. Use fixture text only. Stopping the fixture ends its sessions.

The adapter accepts literal loopback IPs and requires `/el-os-test/v1` as the URL path. HTTP is available for the loopback fixture. HTTPS uses the system trust store. Connections reject redirects and bypass proxies. Requests use an explicit `Authorization: Bearer <test-token>` header scoped to the chosen endpoint. The token stays in memory for the session. The client uses a separate libsoup session for every connection, with no cookie jar or HTTP authentication cache. Error messages omit remote response bodies, URLs and credentials.

| Operation | Request | Expected response |
| --- | --- | --- |
| Authenticate and read service info | `GET /el-os-test/v1/session` | HTTP 200 with `application/json` and `{"version":1,"subject":"fixture-user","service":"EL-OS Test Fixture","chat":true}` |
| Send chat | `POST /el-os-test/v1/chat` with `application/json` and `{"version":1,"messages":[{"role":"user","content":"Hello"}]}` | HTTP 200 with `application/x-ndjson`. UTF-8 frames end with LF. |

The authenticated session response supplies a bounded subject, service label and Boolean chat capability. HTTP 401 and 403 report authorization errors. No model or usage fields are displayed. A chat request carries up to nine alternating turns, ending with a user turn. Chat requests begin only when the user sends a message. Complete replies may be included in later turns of the same session.

Streaming emits `{"type":"delta","text":"Hello"}` followed by `{"type":"done"}` and EOF. The client requires the terminal frame and rejects bytes after it. The framing parser handles UTF-8 and JSON split across reads. Responses are capped at 4 KiB for session info, 128 KiB for chat, 8 KiB per frame and 16,000 UTF-16 code units per reply. Connection and chat have 15-second and 60-second deadlines respectively, plus a 10-second socket I/O timeout. Stop cancels the active reply and leaves its partial text visible without adding it to future requests. The client never retries a chat automatically.

## Production integration

The reviewed EL.ai Al-Saf partner OpenAPI contract describes a backend bearer key for its stateless SSE assistant. The Alsaf AI Engine public API specifies a mini-app bearer key for capabilities and completions and a separate browser console session. Both integrations assume credentials or authorities beyond an individual EL-OS user.

Production adapters are disabled. Enabling one requires a documented native-client enrollment and login flow, per-user grants and consent, scoped token issuance and revocation, service discovery and response schemas, and verified streaming and cancellation behavior. The loopback fixture uses its own routes and does not call EL.ai, Alsaf AI Engine or a provider.

## Verification

`bash scripts/test-desktop.sh preview` runs the native GTK tests and a loopback-only HTTP/TLS fixture. It checks explicit connection, authentication rejection, bounded responses, redirect refusal, TLS trust failure, timeout, incomplete streams, cancellation, endpoint isolation, offline request accounting, keyboard submit, clearing a conversation and service status. Wayland smoke and BIOS/UEFI guest CI cover packaging and the normal offline desktop. The fixture generates no billable inference.

The same test also runs a separate mock Ollama API fixture. It checks model metadata, refresh, selection, chat history, cloud model filtering, stale digest rejection, cancellation and request accounting. The Ollama reply and model data are synthetic. Real inference requires an existing isolated, local-only Ollama instance with an installed model.
