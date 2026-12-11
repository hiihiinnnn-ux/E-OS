import Gtk from "gi://Gtk?version=3.0";
import GLib from "gi://GLib";
import {createUpdateManager} from "../build/desktop/update-manager.js";
Gtk.init(null);
const base="https://github.com/hiihiinnnn-ux/E-OS/releases/",tag="v0.0.3-genesis";
const record={tag_name:tag,draft:false,prerelease:true,html_url:base+"tag/"+tag,published_at:"2026-12-10T00:00:00Z",assets:["EL-OS-Genesis-amd64.iso","SHA256SUMS"].map(name=>({name,state:"uploaded",size:100,browser_download_url:base+"download/"+tag+"/"+name}))};
let network=0,plans=0,launches=0,fail=false;
const app=createUpdateManager("/test",{current:"0.0.2",installed:false,fetch:async()=>{network++;if(fail)throw Error("offline");return JSON.stringify([record]);},plan:async()=>{plans++;return "2 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.";},launch:()=>{launches++;}});
const win=new Gtk.Window();win.add(app.body);win.show_all();
let done=false,error=null;
function check(v){if(!v)throw Error("Update manager test failed");}
async function test(){
 check(network===0&&plans===0&&launches===0&&!app.refresh.get_sensitive()&&!app.upgrade.get_sensitive());
 await app.checkReleases();check(network===1&&app.status.get_text().includes("Newer release available")&&app.copy.get_sensitive()&&!app.lastChecked.get_text().includes("not yet checked"));
 fail=true;await app.checkReleases();check(!app.copy.get_sensitive()&&app.status.get_text().includes("failed"));
 await app.inspectPackages();check(plans===1&&app.aptStatus.get_text().includes("2 upgrades")&&!app.upgrade.get_sensitive()&&launches===0);
 app.auto.set_active(true);await new Promise(resolve=>GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,()=>{resolve();return GLib.SOURCE_REMOVE;}));check(network===3);app.auto.set_active(false);
 print("EL_UPDATE_MANAGER_PASS");
}
GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE,()=>{test().then(()=>{done=true;Gtk.main_quit();}).catch(e=>{error=e;Gtk.main_quit();});return GLib.SOURCE_REMOVE;});
Gtk.main();win.destroy();if(!done)throw error||Error("Update manager failed");
