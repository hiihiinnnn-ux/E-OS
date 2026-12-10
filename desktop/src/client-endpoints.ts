/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";

export type ClientApp = "ai" | "engine";
export type IntelligenceProvider = "test" | "ollama";
const endpointLimit = 512;
const storedEndpointLimit = endpointLimit + 1; // The file ends with a newline.

export function parseEndpoint(value: string): string {
  const input = value.trim();
  if (!input) return "";
  if (input.length > endpointLimit || /[^!-~]|\\/.test(input) || !/^https?:\/\//i.test(input)) {
    throw new Error("Invalid endpoint URL");
  }
  const uri = GLib.Uri.parse(input, GLib.UriFlags.ENCODED);
  const host = uri.get_host();
  if (!host || uri.get_port() === 0 || uri.get_userinfo() !== null ||
      uri.get_query() !== null || uri.get_fragment() !== null) {
    throw new Error("Invalid endpoint URL");
  }
  const loopback = host.toLowerCase() === "localhost" ||
    Gio.InetAddress.new_from_string(host)?.get_is_loopback();
  if (uri.get_scheme() === "http" && !loopback) throw new Error("HTTPS required");
  return input;
}

const configAttributes = "standard::type,standard::size,unix::uid,unix::mode";

function configInfo(file: any) {
  try {
    return file.query_info(configAttributes, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
  } catch (error) {
    if (error instanceof GLib.Error && error.matches(Gio.io_error_quark(), Gio.IOErrorEnum.NOT_FOUND)) return null;
    throw error;
  }
}

function endpointDirectory() {
  return Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_config_dir(), "el-os"]));
}

function isPrivate(info: any, type: number): boolean {
  return info.get_file_type() === type &&
    info.has_attribute("unix::uid") && info.has_attribute("unix::mode") &&
    info.get_attribute_uint32("unix::uid") === Gio.Credentials.new().get_unix_user() &&
    (info.get_attribute_uint32("unix::mode") & 0o077) === 0;
}

export function loadEndpoint(app: ClientApp, provider: IntelligenceProvider = "test"): string {
  const directory = endpointDirectory();
  const directoryInfo = configInfo(directory);
  if (!directoryInfo) return "";
  if (!isPrivate(directoryInfo, Gio.FileType.DIRECTORY)) throw new Error("Invalid endpoint directory");
  const file = directory.get_child(app + (provider === "ollama" ? ".ollama" : "") + ".endpoint");
  const info = configInfo(file);
  if (!info) return "";
  if (!isPrivate(info, Gio.FileType.REGULAR) || info.get_size() > storedEndpointLimit) {
    throw new Error("Invalid endpoint file");
  }
  const stream = file.read(null);
  try {
    const bytes = stream.read_bytes(storedEndpointLimit + 1, null).get_data();
    if (!bytes?.length) return "";
    if (bytes.length > storedEndpointLimit) throw new Error("Invalid endpoint file");
    return parseEndpoint(new TextDecoder().decode(bytes));
  } finally {
    stream.close(null);
  }
}

export function saveEndpoint(app: ClientApp, value: string, provider: IntelligenceProvider = "test"): void {
  const endpoint = parseEndpoint(value);
  const directory = endpointDirectory();
  if (GLib.mkdir_with_parents(directory.get_path(), 0o700) !== 0) throw new Error("Endpoint directory unavailable");
  const info = configInfo(directory);
  if (!info || !isPrivate(info, Gio.FileType.DIRECTORY)) {
    throw new Error("Endpoint directory unavailable");
  }
  const file = directory.get_child(app + (provider === "ollama" ? ".ollama" : "") + ".endpoint");
  const [saved] = file.replace_contents(endpoint + "\n", null, false,
    Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
  if (!saved) throw new Error("Endpoint could not be written");
}
