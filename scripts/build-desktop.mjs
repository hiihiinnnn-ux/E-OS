import {stripTypeScriptTypes} from "node:module";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const root = new URL("../", import.meta.url);
const out = new URL("build/desktop/", root);
mkdirSync(out, {recursive: true});
for (const [source, dest] of [["desktop/src/shell.ts","shell.js"],["packages/el-ui/src/tokens.ts","tokens.js"]]) {
  writeFileSync(new URL(dest,out), stripTypeScriptTypes(readFileSync(new URL(source,root),"utf8")));
}
console.log("Native desktop modules:", fileURLToPath(out));
