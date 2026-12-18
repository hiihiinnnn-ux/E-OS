import {stripTypeScriptTypes} from "node:module";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const root = new URL("../", import.meta.url);
const out = new URL("build/desktop/", root);
mkdirSync(out, {recursive: true});
const desktopModules = [
  "notepad", "notepad-view", "notepad-storage", "notepad-document",
  "window-state", "application-registry", "native-applications", "window-ui", "display-settings",
  "shell", "browser", "settings", "files", "quick-settings", "system-apps", "app-icons",
  "client-endpoints", "intelligence", "intelligence-protocol", "intelligence-view", "ollama-protocol", "update-protocol", "update-manager",
  "developer-paths", "terminal-panel", "terminal", "sway-shortcuts", "shortcut-config", "keyboard", "performance", "performance-view",
];
const sources = desktopModules.map(name => ["desktop/src/" + name + ".ts", name + ".js"]);
sources.push(["packages/el-ui/src/tokens.ts", "tokens.js"]);
for (const [source, dest] of sources) {
  writeFileSync(new URL(dest,out), stripTypeScriptTypes(readFileSync(new URL(source,root),"utf8")));
}
console.log("Native desktop modules:", fileURLToPath(out));
