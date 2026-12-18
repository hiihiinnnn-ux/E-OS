/* SPDX-License-Identifier: Apache-2.0 */
import {stripTypeScriptTypes} from "node:module";
import {mkdirSync, readFileSync, writeFileSync, readdirSync, copyFileSync, cpSync} from "node:fs";
import {join, dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(process.argv[2] || join(root,"build/payload"));
if (process.argv.length > 3) throw Error("Usage: node scripts/build-payload.mjs [output]");
function write(path, data) {
  const dest = join(output,path);
  mkdirSync(dirname(dest),{recursive:true});
  writeFileSync(dest,data);
}
function compile(dir) {
  for (const entry of readdirSync(join(root,dir),{withFileTypes:true})) {
    const path = join(dir,entry.name);
    if (entry.isDirectory()) compile(path);
    else if (entry.isFile() && path.endsWith(".ts")) {
      const js = stripTypeScriptTypes(readFileSync(join(root,path),"utf8"))
        .replace(/(from\s+["']\.{1,2}\/[^"'\n]+)\.ts(["'])/g,"$1.js$2");
      write(path.replace(/\.ts$/,".js"),js);
    }
  }
}
for (const dir of ["runtime/src","packages/el-protocol/src","packages/el-ui/src","apps","desktop/src"]) compile(dir);
for (const name of [
  "notepad", "notepad-view", "notepad-storage", "notepad-document",
  "window-state", "application-registry", "native-applications", "window-ui", "display-settings",
  "shell", "browser", "settings", "files", "quick-settings", "system-apps", "app-icons",
  "client-endpoints", "intelligence", "intelligence-protocol", "intelligence-view", "ollama-protocol", "update-protocol", "update-manager",
  "developer-paths", "terminal-panel", "terminal", "sway-shortcuts", "shortcut-config", "keyboard", "performance", "performance-view",
]) {
  write("build/desktop/" + name + ".js", stripTypeScriptTypes(readFileSync(join(root, "desktop/src/" + name + ".ts"), "utf8")));
}
write("build/desktop/tokens.js",stripTypeScriptTypes(readFileSync(join(root,"packages/el-ui/src/tokens.ts"),"utf8")));
write("package.json",JSON.stringify({name:"el-os-runtime",private:true,type:"module"})+"\n");
write("desktop/sway/config",readFileSync(join(root,"desktop/sway/config"),"utf8")+"\nexec /usr/local/bin/el-desktop\n");
for (const path of ["LICENSE","NOTICE","THIRD_PARTY_NOTICES.md"]) write(path,readFileSync(join(root,path)));
cpSync(join(root,"assets/branding"),join(output,"assets/branding"),{recursive:true});
cpSync(join(root,"assets/icons"),join(output,"assets/icons"),{recursive:true});
mkdirSync(join(output,"build"),{recursive:true});
copyFileSync(join(root,"build/el"),join(output,"build/el"));
console.log("EL-OS payload staged at",output);
