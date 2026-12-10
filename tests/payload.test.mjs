import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
test("compiled payload retains native adapter and valid protocol", async t => {
  const dir=mkdtempSync(join(tmpdir(),"el-payload-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync(process.execPath,["scripts/build-payload.mjs",dir]);
  const mod=await import("file://"+join(dir,"runtime/src/native.js"));
  const snapshot=await mod.createNativeAdapter(join(dir,"build/el")).snapshot();
  assert.equal(snapshot.version,1);
  assert.ok(snapshot.cpuOnline>0);
  assert.match(readFileSync(join(dir,"build/desktop/files.js"),"utf8"),/EL Files/);
  const src=readFileSync(join(dir,"runtime/src/server.js"),"utf8");
  assert.ok(!/from\s+["'][^"']+\.ts["']/.test(src));
  assert.match(readFileSync(join(dir,"desktop/sway/config"),"utf8"),/exec \/usr\/local\/bin\/el-desktop/);
});
