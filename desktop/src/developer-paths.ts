/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";

export function developerPath(path: string, directory: boolean): string {
  if (!GLib.path_is_absolute(path) || path.includes("\0")) throw Error("Use an absolute local path");
  const canonical = GLib.canonicalize_filename(path, null);
  const parts = canonical.split("/").filter(Boolean);
  let file = Gio.File.new_for_path("/");
  for (const [index, part] of parts.entries()) {
    file = file.get_child(part);
    const type = index === parts.length - 1 && !directory ? Gio.FileType.REGULAR : Gio.FileType.DIRECTORY;
    if (file.query_file_type(Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null) !== type) {
      throw Error("The path is unavailable or contains a symbolic link");
    }
  }
  if (!directory && !parts.length) throw Error("Select a regular file");
  return canonical;
}

export function executable(tool: string): string {
  const program = GLib.find_program_in_path(tool);
  if (!program || !GLib.path_is_absolute(program)) throw Error("Executable unavailable: " + tool);
  return program;
}

export function commandArguments(command: string): string[] {
  if (!command.trim() || command.includes("\0")) throw Error("Enter a command");
  const [, argv] = GLib.shell_parse_argv(command);
  return [executable(argv[0]), ...argv.slice(1)];
}
