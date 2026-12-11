/* SPDX-License-Identifier: Apache-2.0 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import {executable} from "./developer-paths.js";

export function subprocessText(argv: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    child.communicate_utf8_async(null, null, (_child: any, result: any) => {
      try {
        const [, out] = child.communicate_utf8_finish(result);
        if (!child.get_successful()) throw Error(GLib.path_get_basename(argv[0]) + " did not complete");
        resolve(out ?? "");
      } catch (error) { reject(error); }
    });
  });
}

export async function swayMessage(...args: string[]) {
  const reply = await subprocessText([executable("timeout"), "3", executable("swaymsg"), "-r", ...args]);
  return JSON.parse(reply);
}

type Rect = {x: number; y: number; width: number; height: number};
type Tree = {id: number; name: string; type: string; pid?: number; window?: number; app_id?: string;
  focused: boolean; fullscreen_mode: number; rect: Rect; focus: number[]; nodes: Tree[]; floating_nodes: Tree[]};
type Window = {node: Tree; workspace: Tree; floating: boolean};
const reserved = "EL-Desktop";
const validId = (id: number) => Number.isSafeInteger(id) && id > 0;
const validRect = (rect: Rect) => [rect.x, rect.y, rect.width, rect.height].every(Number.isSafeInteger) && rect.width > 0 && rect.height > 0;

export function createSwayShortcuts() {
  let previous: {id: number; name: string} | undefined;
  let cycle: number[] = [];
  let cycleTime = 0;
  let cycleFocus = 0;
  let queue = Promise.resolve();
  const restore = new Map<number, {rect: Rect; floating: boolean}>();

  async function dispatch(action: string) {
    const root: Tree = await swayMessage("-t", "get_tree");
    const windows: Window[] = [];
    let workspace: Tree | undefined;
    function visit(node: Tree, ws?: Tree, floating = false) {
      if (node.name === "__i3" || node.name === "__i3_scratch") return;
      if (node.type === "workspace") ws = node;
      if (node.focused) workspace = ws;
      if (ws && validId(node.id) && (node.app_id || node.window || node.pid)) windows.push({node, workspace: ws, floating});
      const children = [...node.nodes, ...node.floating_nodes];
      const ordered = node.focus.map(id => children.find(child => child.id === id)).filter(Boolean) as Tree[];
      for (const child of [...ordered, ...children.filter(child => !node.focus.includes(child.id))]) {
        visit(child, ws, floating || node.floating_nodes.includes(child));
      }
    }
    visit(root);
    for (const id of restore.keys()) if (!windows.some(win => win.node.id === id)) restore.delete(id);

    if (action === "desktop") {
      if (!workspace) return;
      if (workspace.name === reserved) {
        const earlier = previous && windows.find(win => win.workspace.id === previous!.id);
        if (earlier) await swayMessage(`[con_id=${earlier.node.id}] focus`);
        else await swayMessage("workspace back_and_forth");
        previous = undefined;
      } else if (windows.some(win => win.workspace.id === workspace!.id) && !windows.some(win => win.workspace.name === reserved)) {
        previous = {id: workspace.id, name: workspace.name};
        await swayMessage("workspace --no-auto-back-and-forth " + reserved);
      }
      return;
    }

    const active = windows.find(win => win.node.focused);
    if (action === "next" || action === "previous") {
      if (!windows.length) return;
      const now = GLib.get_monotonic_time();
      if (now - cycleTime > 1_600_000 || active?.node.id !== cycleFocus) cycle = windows.map(win => win.node.id);
      else cycle = cycle.filter(id => windows.some(win => win.node.id === id));
      if (!cycle.length) return;
      const from = cycle.indexOf(active?.node.id ?? 0);
      const shift = action === "next" ? 1 : -1;
      const target = cycle[from < 0 ? (shift > 0 ? 0 : cycle.length - 1) : (from + shift + cycle.length) % cycle.length];
      await swayMessage(`[con_id=${target}] focus`);
      cycleTime = now;
      cycleFocus = target;
      return;
    }

    if (!active) return;
    const {node, workspace: owner, floating} = active;
    const criterion = `[con_id=${node.id}]`;
    if (action === "restore") {
      const original = restore.get(node.id);
      if (node.fullscreen_mode) await swayMessage(criterion + " fullscreen disable");
      if (!original) return;
      if (original.floating) {
        const {x, y, width, height} = original.rect;
        await swayMessage(`${criterion} resize set ${width} px ${height} px, move position ${x} px ${y} px`);
      } else await swayMessage(criterion + " floating disable");
      restore.delete(node.id);
      return;
    }
    if (!["left", "right", "maximize"].includes(action) || !validRect(owner.rect) || !validRect(node.rect)) return;
    if (!restore.has(node.id)) restore.set(node.id, {rect: node.rect, floating});
    const {x, y, width, height} = owner.rect;
    const half = Math.floor(width / 2);
    const right = action === "right";
    const targetWidth = action === "maximize" ? width : right ? width - half : half;
    await swayMessage(`${criterion} fullscreen disable, floating enable, resize set ${targetWidth} px ${height} px, move position ${x + (right ? half : 0)} px ${y} px`);
  }

  return (action: string) => {
    const task = queue.then(() => dispatch(action));
    queue = task.catch(() => {});
    return task;
  };
}
