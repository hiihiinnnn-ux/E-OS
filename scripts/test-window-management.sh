#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
fixture=$(mktemp -d)
export EL_WINDOW_TEST_ROOT="$fixture"
export EL_WINDOW_TEST_PNG="$root/build/window-management-native.png"
export XDG_RUNTIME_DIR="$fixture/runtime" XDG_CONFIG_HOME="$fixture/config" XDG_DATA_HOME="$fixture/data"
export XDG_CURRENT_DESKTOP=sway WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 WLR_HEADLESS_OUTPUTS=2
mkdir -m 700 "$XDG_RUNTIME_DIR" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$fixture/home"
mkdir -m 700 "$XDG_CONFIG_HOME/el-os"
printf '%s\n' '{"pins":["el:ai","el:engine","el:monitor","el:settings","el:browser"],"primary":"HEADLESS-2"}' >"$XDG_CONFIG_HOME/el-os/desktop.json"
chmod 600 "$XDG_CONFIG_HOME/el-os/desktop.json"
mkdir "$XDG_DATA_HOME/applications"
cat >"$XDG_DATA_HOME/applications/org.elos.Fixture.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=EL Fixture Editor
Categories=Development;Utility;
Icon=utilities-terminal
Exec=/usr/bin/touch $fixture/launch-proof
EOF
cat >"$XDG_DATA_HOME/applications/org.elos.Hidden.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Hidden fixture
NoDisplay=true
Exec=/usr/bin/true
EOF
unset SWAYSOCK DISPLAY WAYLAND_DISPLAY
sway_pid=
shell_pid=
cleanup(){
  result=$?
  if [[ $result != 0 ]]; then
    cat "$fixture/sway.log" 2>/dev/null || true
    tail -n 120 "$fixture/shell.log" 2>/dev/null || true
  fi
  if [[ -n "$shell_pid" ]]; then kill "$shell_pid" 2>/dev/null || true; wait "$shell_pid" 2>/dev/null || true; fi
  if [[ -n "$sway_pid" ]]; then kill "$sway_pid" 2>/dev/null || true; wait "$sway_pid" 2>/dev/null || true; fi
  rm -rf -- "$fixture"
}
trap cleanup EXIT
env HOME="$fixture/home" sway -c desktop/sway/config >"$fixture/sway.log" 2>&1 &
sway_pid=$!
export SWAYSOCK="$XDG_RUNTIME_DIR/sway-ipc.$UID.$sway_pid.sock"
for _ in {1..100}; do
  for socket in "$XDG_RUNTIME_DIR"/wayland-*; do
    if [[ -S "$socket" ]]; then export WAYLAND_DISPLAY=${socket##*/}; break 2; fi
  done
  kill -0 "$sway_pid"
  sleep .1
done
[[ -S "$SWAYSOCK" && -n "${WAYLAND_DISPLAY:-}" ]]
swaymsg 'output HEADLESS-1 mode --custom 1280x720 position 0 0 scale 1'
swaymsg 'output HEADLESS-2 mode --custom 1024x768 position 1280 0 scale 1.25'
export GDK_BACKEND=wayland G_DEBUG=fatal-criticals EL_OS_ROOT="$root"
env HOME="$fixture/home" gjs -m build/desktop/shell.js >"$fixture/shell.log" 2>&1 &
shell_pid=$!
for _ in {1..100}; do
  if gdbus introspect --session --dest space.elos.Desktop --object-path /space/elos/Desktop >/dev/null 2>&1; then break; fi
  kill -0 "$shell_pid"
  sleep .1
done
env HOME="$fixture/home" timeout 100s gjs -m tests/window-management.test.js
kill -0 "$shell_pid"
