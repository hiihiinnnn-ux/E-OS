/* SPDX-License-Identifier: Apache-2.0 */
import Cairo from "cairo";
import Gdk from "gi://Gdk?version=3.0";
import Gtk from "gi://Gtk?version=3.0";
import Layer from "gi://GtkLayerShell?version=0.1";
import {createFrameSamples} from "./frame-samples.js";

declare function print(line: string): void;
Gtk.init(null);
if (!Layer.is_supported()) throw new Error("Wayland layer-shell unavailable");

const screen = Gdk.Screen.get_default();
const style = new Gtk.CssProvider();
style.load_from_data("window {background-color: transparent; background-image: none;}");
Gtk.StyleContext.add_provider_for_screen(screen, style, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

function surface(namespace: string, layer: number) {
  const window = new Gtk.Window({decorated: false, resizable: false, app_paintable: true});
  window.set_visual(screen.get_rgba_visual());
  Layer.init_for_window(window);
  Layer.set_namespace(window, namespace);
  Layer.set_layer(window, layer);
  Layer.set_anchor(window, Layer.Edge.TOP, true);
  Layer.set_anchor(window, Layer.Edge.LEFT, true);
  Layer.set_exclusive_zone(window, -1);
  return window;
}

const background = surface("el-i-probe-background", Layer.Layer.BACKGROUND);
Layer.set_anchor(background, Layer.Edge.RIGHT, true);
Layer.set_anchor(background, Layer.Edge.BOTTOM, true);
background.connect("draw", (widget: any, context: any) => {
  const width = widget.get_allocated_width();
  const height = widget.get_allocated_height();
  for (let x = 0; x < width; x += 8) {
    const shade = x % 16 === 0 ? 20 / 255 : 235 / 255;
    context.setSourceRGB(shade, shade, shade);
    context.rectangle(x, 0, 8, height);
    context.fill();
  }
  return true;
});

const pane = surface("el-i-probe", Layer.Layer.TOP);
pane.set_default_size(320, 240);
Layer.set_margin(pane, Layer.Edge.TOP, 100);
Layer.set_margin(pane, Layer.Edge.LEFT, 100);
pane.connect("draw", (_widget: unknown, context: any) => {
  context.setOperator(Cairo.Operator.SOURCE);
  context.setSourceRGBA(38 / 255, 38 / 255, 38 / 255, 0.45);
  context.paint();
  context.setSourceRGB(153 / 255, 153 / 255, 153 / 255);
  context.rectangle(6, 6, 18, 18);
  context.fill();
  return true;
});

const frames=createFrameSamples();
let announced=false;
pane.add_tick_callback((_widget: unknown, clock: any) => {
  try{frames.observe(clock.get_frame_time());}
  catch(error){print("FRAME_CLOCK_ERROR "+String(error));Gtk.main_quit();return false;}
  if(frames.ready&&!announced){announced=true;print("READY");}
  if(frames.complete){
    print("DUPLICATE_TIMESTAMPS "+frames.duplicates);
    print("FRAMES "+JSON.stringify(frames.samples()));
    return false;
  }
  pane.queue_draw();
  return true;
});
background.show_all();
pane.show_all();
Gtk.main();
