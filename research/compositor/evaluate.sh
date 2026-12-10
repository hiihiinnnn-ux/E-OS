#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
unset DISPLAY WAYLAND_DISPLAY SWAYSOCK
export LIBSEAT_BACKEND=seatd WLR_BACKENDS=drm WLR_DRM_DEVICES=/dev/dri/card0
export WLR_RENDERER=gles2 WLR_RENDERER_ALLOW_SOFTWARE=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=wayland
export XDG_RUNTIME_DIR
XDG_RUNTIME_DIR=$(mktemp -d)
compositor=
probe=
stop_case() {
  if [[ -n $probe ]]; then kill "$probe" 2>/dev/null || true; wait "$probe" 2>/dev/null || true; fi
  if [[ -n $compositor ]]; then kill "$compositor" 2>/dev/null || true; wait "$compositor" 2>/dev/null || true; fi
  probe=
  compositor=
}
trap 'stop_case; rm -rf -- "$XDG_RUNTIME_DIR"' EXIT

run_case() {
  local name=$1
  shift
  "$@" > "/evidence/$name.compositor.log" 2>&1 &
  compositor=$!
  for _ in {1..100}; do
    for path in "$XDG_RUNTIME_DIR"/wayland-[0-9]*; do
      if [[ -S $path ]]; then export WAYLAND_DISPLAY=${path##*/}; break 2; fi
    done
    kill -0 "$compositor" 2>/dev/null || return 1
    sleep .1
  done
  [[ -n ${WAYLAND_DISPLAY:-} ]] || return 1
  gjs -m /opt/el-lab/probe.js > "/evidence/$name.frames.log" 2>&1 &
  probe=$!
  for _ in {1..150}; do
    if grep -q '^READY$' "/evidence/$name.frames.log"; then break; fi
    kill -0 "$probe" 2>/dev/null || return 1
    sleep .1
  done
  grep -q '^READY$' "/evidence/$name.frames.log" || return 1
  timeout 10s grim -t ppm "/evidence/$name.ppm" || return 1
  for _ in {1..200}; do
    if grep -q '^FRAMES ' "/evidence/$name.frames.log"; then return 0; fi
    kill -0 "$probe" 2>/dev/null || return 1
    sleep .1
  done
  return 1
}

printf 'output * mode 800x600\nxwayland disable\n' > "$XDG_RUNTIME_DIR/sway.conf"
printf '[core]\nplugins = gtk-shell\nxwayland = false\n\n[output:Virtual-1]\nmode = 800x600\n' > "$XDG_RUNTIME_DIR/wayfire-off.ini"
sed 's/plugins = gtk-shell/plugins = gtk-shell blur/' "$XDG_RUNTIME_DIR/wayfire-off.ini" > "$XDG_RUNTIME_DIR/wayfire-on.ini"
printf '\n[blur]\nblur_by_default = app_id is "el-glass-probe"\nmethod = kawase\n' >> "$XDG_RUNTIME_DIR/wayfire-on.ini"

run_case sway sway -d -c "$XDG_RUNTIME_DIR/sway.conf" && echo 'sway: captured' || echo 'sway: unavailable'
stop_case
unset WAYLAND_DISPLAY
run_case wayfire-off wayfire -d -c "$XDG_RUNTIME_DIR/wayfire-off.ini" && echo 'wayfire-off: captured' || echo 'wayfire-off: unavailable'
stop_case
unset WAYLAND_DISPLAY
run_case wayfire-on wayfire -d -c "$XDG_RUNTIME_DIR/wayfire-on.ini" && echo 'wayfire-on: captured' || echo 'wayfire-on: unavailable'
test -s /evidence/sway.ppm
