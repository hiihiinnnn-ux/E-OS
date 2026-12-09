# EL Desktop

Native TypeScript/GTK3 prototype using GJS and GTK Layer Shell. The build strips TypeScript syntax with Node 24 and reuses EL Glass tokens; it does not embed a browser. A Wayland compositor supporting layer-shell is required for the full-width bottom taskbar; `--preview` opens a regular GTK window instead.

Implemented: default wallpaper from the original README banner SVG via swaybg (fit, no crop), bottom taskbar with Start menu, pinned apps, open/focused indicators and clock, native EL AI / EL Engine offline foundation windows, live read-only system metrics via EL Runtime, settings tabs with session-only reduced-motion control, Sway workspace keyboard and horizontal swipe bindings. The Sway config is a development session only; no host installation or auto-start.

On Debian, install Node 24 separately and install the distro packages `gjs gir1.2-gtk-3.0 gir1.2-gtklayershell-0.1 sway swaybg librsvg2-common foot` (plus build-essential). Run `make all` and `npm run runtime` in a non-root session, then `bash scripts/run-desktop.sh` from a Sway terminal. For preview, append `--preview`. See the development guide.

The monochrome opaque fallback is intentional: real backdrop blur, multi-output panel placement, overview, full window/workspace animations, touchpad physical testing, persistence, localization, and AI authentication are not implemented. GTK page transitions and button hover transitions are present. AGS/Astal and alternative blur-capable compositors remain evaluation tasks, not a completed comparison.

CI: `bash scripts/test-desktop.sh preview` (Xvfb) and `bash scripts/test-desktop.sh wayland` (headless Sway) open native windows and verify a live system snapshot. These are smoke tests, not GPU performance, physical gestures, accessibility audits, or ISO boot tests.

The taskbar is the sole layer-shell control surface; it reserves the bottom edge. Clicking an already-open EL application presents its existing native window, and closing clears the running indicator. The shipped Sway config floats the four EL application windows. The original banner is decoded with GdkPixbuf and displayed using swaybg's fit mode; the GTK preview also renders the same SVG. Missing assets or an exited wallpaper process fail the smoke gate, while normal sessions retain a usable shell. A solid dark compositor background remains the fallback. System tray/network/battery integrations, arbitrary external-window enumeration, real compositor blur and multi-monitor taskbar policy remain pending.
