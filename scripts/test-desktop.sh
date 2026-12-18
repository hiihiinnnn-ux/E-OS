#!/usr/bin/env bash
set -euo pipefail
mode=${1:-preview}
case "$mode" in preview|wayland) ;; *) exit 2;; esac
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
export XDG_RUNTIME_DIR
XDG_RUNTIME_DIR=$(mktemp -d)
chmod 700 "$XDG_RUNTIME_DIR"
runtime_pid=
sway_pid=
cleanup() {
  if [[ -n "$sway_pid" ]]; then kill "$sway_pid" 2>/dev/null || true; wait "$sway_pid" 2>/dev/null || true; fi
  if [[ -n "$runtime_pid" ]]; then kill "$runtime_pid" 2>/dev/null || true; wait "$runtime_pid" 2>/dev/null || true; fi
  rm -rf -- "$XDG_RUNTIME_DIR"
}
trap cleanup EXIT
make all
node runtime/src/main.ts > "$XDG_RUNTIME_DIR/el-runtime.log" 2>&1 &
runtime_pid=$!
for i in {1..100}; do
  [[ -S "$XDG_RUNTIME_DIR/el-os/runtime.sock" ]] && break
  kill -0 "$runtime_pid" 2>/dev/null || { cat "$XDG_RUNTIME_DIR/el-runtime.log"; exit 1; }
  sleep .1
done
[[ -S "$XDG_RUNTIME_DIR/el-os/runtime.sock" ]]
if [[ "$mode" == preview ]]; then
  GDK_BACKEND=x11 G_DEBUG=fatal-criticals xvfb-run -a timeout 30s bash scripts/run-desktop.sh --preview --smoke
  XDG_CONFIG_HOME="$XDG_RUNTIME_DIR/endpoint-test" G_DEBUG=fatal-criticals gjs -m tests/client-endpoints.test.js
  GDK_BACKEND=x11 G_DEBUG=fatal-criticals xvfb-run -a timeout 45s node tests/intelligence.integration.mjs
else
  unset WAYLAND_DISPLAY DISPLAY SWAYSOCK
  WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman WLR_HEADLESS_OUTPUTS=1 sway -c desktop/sway/config > "$XDG_RUNTIME_DIR/sway.log" 2>&1 &
  sway_pid=$!
  export SWAYSOCK="$XDG_RUNTIME_DIR/sway-ipc.$UID.$sway_pid.sock"
  for i in {1..100}; do
    if [[ -S "$XDG_RUNTIME_DIR/wayland-1" ]]; then export WAYLAND_DISPLAY=wayland-1; break; fi
    if [[ -S "$XDG_RUNTIME_DIR/wayland-0" ]]; then export WAYLAND_DISPLAY=wayland-0; break; fi
    kill -0 "$sway_pid" 2>/dev/null || { cat "$XDG_RUNTIME_DIR/sway.log"; exit 1; }
    sleep .1
  done
  if [[ -z "${WAYLAND_DISPLAY:-}" || ! -S "$SWAYSOCK" ]]; then cat "$XDG_RUNTIME_DIR/sway.log"; exit 1; fi
  GDK_BACKEND=wayland G_DEBUG=fatal-criticals timeout 30s bash scripts/run-desktop.sh --smoke || { cat "$XDG_RUNTIME_DIR/sway.log"; exit 1; }
fi
