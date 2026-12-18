/* SPDX-License-Identifier: Apache-2.0 */
/* Separate, unprivileged WebKitGTK process. No Runtime or privileged bridge. */
import Gtk from "gi://Gtk?version=3.0";
import Gdk from "gi://Gdk?version=3.0";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import WebKit from "gi://WebKit2?version=4.1";
import {elI} from "./tokens.js";
import {setAppWindowIcon} from "./app-icons.js";
declare const ARGV: string[];
declare function print(text: string): void;
const smoke = ARGV.length === 1 && ARGV[0] === "--smoke";
if (ARGV.length && !smoke) throw new Error("Unsupported browser options");
if (new Gio.Credentials().get_unix_user() === 0) throw new Error("Refusing root browser");
GLib.set_prgname("el-os-browser");
Gtk.init(null);
const context = WebKit.WebContext.new_ephemeral();
context.set_sandbox_enabled(true);
context.set_tls_errors_policy(WebKit.TLSErrorsPolicy.FAIL);
if (!context.get_sandbox_enabled() || !context.is_ephemeral()) throw new Error("Browser security context unavailable");
context.connect("download-started", (_context: unknown, download: any) => download.cancel());
const colors = elI.colors;
const css = new Gtk.CssProvider();
css.load_from_data("window, notebook, notebook header {background:"+colors.canvas+";color:"+colors.text+"} button, entry {background-image:none;background:"+colors.surface+";color:"+colors.text+";border:1px solid #555;border-radius:8px;padding:6px} button:hover {background:#414141}");
Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(),css,Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
const win = new Gtk.Window({title:"EL Browser",default_width:1000,default_height:640});
setAppWindowIcon(win,GLib.getenv("EL_OS_ROOT"),"browser");
const body = new Gtk.Box({orientation:Gtk.Orientation.VERTICAL,spacing:6});
const bar = new Gtk.Box({orientation:Gtk.Orientation.HORIZONTAL,spacing:6});
bar.set_border_width(6);
const address = new Gtk.Entry({hexpand:true,placeholder_text:"Search or enter an HTTPS address"});
const status = new Gtk.Label({label:"Private session · Downloads and site permissions disabled",xalign:0});
const tabs = new Gtk.Notebook({scrollable:true});
function allowed(uri: string) {
  if (uri === "about:blank") return true;
  try {
    const parsed=GLib.Uri.parse(uri,GLib.UriFlags.NONE);
    return ["https","http"].includes(parsed.get_scheme()) && !!parsed.get_host() && !parsed.get_userinfo();
  } catch {return false;}
}
function current() {return tabs.get_nth_page(tabs.get_current_page());}
function refresh(view: any) {if (view === current()) address.set_text(view.get_uri() || "");}
function button(label: string, action: ()=>void) {
  const b=new Gtk.Button({label}); b.connect("clicked",action); bar.pack_start(b,false,false,0); return b;
}
button("‹",()=>current()?.go_back());
button("›",()=>current()?.go_forward());
button("Reload",()=>current()?.reload());
button("+ Tab",()=>addTab());
bar.pack_start(address,true,true,0);
function navigate() {
  const input=address.get_text().trim();
  if (!input || input.length>2048) {status.set_text("Enter a shorter address or search");return;}
  if (/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^https?:\/\//i.test(input)) {status.set_text("Unsupported address scheme");return;}
  const uri=/^https?:\/\//i.test(input) ? input : /^[^\s/]+\.[^\s/]+(?:\/\S*)?$/.test(input) ? "https://"+input : "https://duckduckgo.com/?q="+encodeURIComponent(input);
  if (!allowed(uri)) {status.set_text("Address blocked");return;}
  status.set_text("Loading…"); current()?.load_uri(uri);
}
address.connect("activate",navigate);
button("Go",navigate);
let passed=false;
const completedLoads=new WeakSet<object>();
const failedLoads=new WeakSet<object>();
function addTab() {
  if(tabs.get_n_pages()>=12){status.set_text("Tab limit reached");return;}
  const view=WebKit.WebView.new_with_context(context);
  const settings=view.get_settings();
  settings.set_enable_developer_extras(false);
  settings.set_javascript_can_open_windows_automatically(false);
  if (smoke) settings.set_hardware_acceleration_policy(WebKit.HardwareAccelerationPolicy.NEVER);
  const title=new Gtk.Label({label:"New tab",max_width_chars:22});
  const tab=new Gtk.Box({orientation:Gtk.Orientation.HORIZONTAL,spacing:6});
  tab.pack_start(title,true,true,0);
  const close=new Gtk.Button({label:"×"});
  close.connect("clicked",()=>{const i=tabs.page_num(view);if(i>=0)tabs.remove_page(i);view.destroy();if(!tabs.get_n_pages())addTab();});
  tab.pack_start(close,false,false,0);tab.show_all();
  view.connect("permission-request",(_view:unknown,request:any)=>{request.deny();return true;});
  view.connect("create",()=>null);
  view.connect("decide-policy",(_view:unknown,decision:any,kind:number)=>{
    if(kind===WebKit.PolicyDecisionType.NEW_WINDOW_ACTION){decision.ignore();return true;}
    if(kind===WebKit.PolicyDecisionType.NAVIGATION_ACTION&&!allowed(decision.get_navigation_action().get_request().get_uri())){decision.ignore();status.set_text("Navigation blocked");return true;}
    if(kind===WebKit.PolicyDecisionType.RESPONSE&&!decision.is_mime_type_supported()){decision.ignore();status.set_text("Downloads are disabled");return true;}
    return false;
  });
  view.connect("load-failed",()=>{failedLoads.add(view);status.set_text("Page could not load");return false;});
  view.connect("load-failed-with-tls-errors",()=>{failedLoads.add(view);status.set_text("TLS certificate rejected");return true;});
  view.connect("notify::uri",()=>refresh(view));
  view.connect("notify::title",()=>title.set_text((view.get_title()||"New tab").slice(0,60)));
  view.connect("load-changed",(_view:unknown,event:number)=>{
    if(event===WebKit.LoadEvent.STARTED){completedLoads.delete(view);failedLoads.delete(view);}
    if(event===WebKit.LoadEvent.FINISHED){
      if(!failedLoads.has(view)){completedLoads.add(view);status.set_text("Private session · No saved history");}
      refresh(view);
    }
  });
  tabs.append_page(view,tab);view.show();tabs.set_current_page(tabs.page_num(view));
  view.load_html(smoke ? "<!doctype html><title>EL smoke</title><h1>EL Browser</h1><script>document.title='EL WebKit rendered'</script>" : "<!doctype html><meta charset=utf-8><title>EL Browser</title><body style='background:#141414;color:#f1f1f1;font:24px sans-serif;text-align:center;padding:15vh'><h1>EL Browser</h1><p>Use the address bar to browse.</p><small>Private preview · WebKitGTK</small></body>", "about:blank");
  return view;
}
tabs.connect("switch-page",(_tabs:unknown,view:any)=>address.set_text(view.get_uri()||""));
body.pack_start(bar,false,false,0);body.pack_start(tabs,true,true,0);body.pack_end(status,false,false,6);
win.add(body);win.connect("destroy",()=>Gtk.main_quit());win.show_all();
const first=addTab();
if(smoke){
  let ticks=0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT,250,()=>{
    // GJS exposes the load state as a property; use the documented FINISHED
    // signal and reject any failed load, rather than invoking a shadowed method.
    if(first && completedLoads.has(first) && !failedLoads.has(first) && first.get_title()==="EL WebKit rendered" && first.get_mapped() && !allowed("file:///etc/passwd") && !allowed("javascript:alert(1)") && allowed("https://example.org/")){
      passed=true;print("EL_BROWSER_WEBKIT_PASS");Gtk.main_quit();return GLib.SOURCE_REMOVE;
    }
    if(++ticks>=160){print("EL_BROWSER_SMOKE_TIMEOUT title="+String(first?.get_title())+" completed="+Boolean(first&&completedLoads.has(first))+" failed="+Boolean(first&&failedLoads.has(first)));Gtk.main_quit();return GLib.SOURCE_REMOVE;}
    return GLib.SOURCE_CONTINUE;
  });
}
Gtk.main();
if(smoke&&!passed)throw new Error("WebKit smoke failed");
