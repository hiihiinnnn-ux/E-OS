# EL Desktop

Native TypeScript/GTK3 prototype using GJS and GTK Layer Shell. The build strips TypeScript syntax with Node 24 and reuses EL Glass tokens; it does not embed a browser. A Wayland compositor supporting layer-shell is required for the top bar and floating dock; `--preview` opens a regular GTK window instead.

Implemented: clock, launcher, dock, native EL AI / EL Engine offline foundation windows, live read-only system metrics via EL Runtime, settings tabs with session-only reduced-motion control, Sway workspace keyboard and horizontal swipe bindings. The Sway config is a development session only; no host installation or auto-start.

On Debian, install Node 24 separately and install the distro packages `gjs gir1.2-gtk-3.0 gir1.2-gtklayershell-0.1 sway foot` (plus build-essential). Run `make all` and `npm run runtime` in a non-root session, then `bash scripts/run-desktop.sh` from a Sway terminal. For preview, append `--preview`. See the development guide.

The monochrome opaque fallback is intentional: real backdrop blur, multi-output panel placement, overview, full window/workspace animations, touchpad physical testing, persistence, localization, and AI authentication are not implemented. GTK page transitions and button hover transitions are present. AGS/Astal and alternative blur-capable compositors remain evaluation tasks, not a completed comparison.

CI: `bash scripts/test-desktop.sh preview` (Xvfb) and `bash scripts/test-desktop.sh wayland` (headless Sway) open native windows and verify a live system snapshot. These are smoke tests, not GPU performance, physical gestures, accessibility audits, or ISO boot tests.
