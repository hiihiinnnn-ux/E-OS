/* SPDX-License-Identifier: Apache-2.0 */
import GLib from "gi://GLib";
import Gio from "gi://Gio";
import {fetchReleases} from "../build/desktop/update-manager.js";
import {parseReleaseList,compare} from "../build/desktop/update-protocol.js";
const loop=new GLib.MainLoop(null,false);
let result=null,error=null;
async function probe(){
  try{return await fetchReleases(new Gio.Cancellable());}
  catch(e){
    const token=GLib.getenv("EL_CI_GITHUB_TOKEN");
    if(!String(e).includes("rate limited")||!token)throw e;
    print("EL_UPDATE_ANONYMOUS_RATE_LIMITED — retrying real HTTPS with temporary CI credential");
    return await fetchReleases(new Gio.Cancellable(),token);
  }
}
probe().then(raw=>{
  const releases=parseReleaseList(raw);
  if(!releases.length||compare(releases[0].version,"0.0.2")<0)throw Error("Expected published 0.0.2 or later");
  result=releases[0];
}).catch(e=>{error=e;}).finally(()=>loop.quit());
loop.run();
if(error||!result)throw error||Error("No verified published metadata");
print("EL_UPDATE_ONLINE_PASS "+result.version+" "+result.link);
