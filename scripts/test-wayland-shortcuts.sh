#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
export HOME XDG_RUNTIME_DIR XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME XDG_CURRENT_DESKTOP
fixture=$(mktemp -d)
HOME="$fixture/home"
XDG_RUNTIME_DIR="$fixture/runtime"
XDG_CONFIG_HOME="$fixture/config"
XDG_DATA_HOME="$fixture/data"
XDG_CACHE_HOME="$fixture/cache"
XDG_CURRENT_DESKTOP=sway
mkdir -m 700 -- "$HOME" "$XDG_RUNTIME_DIR" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"
unset DISPLAY WAYLAND_DISPLAY SWAYSOCK
shell_pid=
sway_pid=
cleanup() {
  status=$?
  if [[ $status != 0 ]]; then
    if [[ -n "${WAYLAND_DISPLAY:-}" ]]; then timeout 3s grim "$root/build/diagnostic-native.png" 2>/dev/null || true; fi
    tail -n 120 "$fixture/desktop.log" 2>/dev/null || true
    grep -E 'set_title|wl_keyboard.*(key|modifiers)\(|Gjs|Gtk-CRITICAL|ext_session_lock' "$fixture/desktop.log" 2>/dev/null | tail -n 90 || true
    tail -n 70 "$fixture/sway.log" 2>/dev/null || true
  fi
  if [[ -n "$shell_pid" ]]; then kill "$shell_pid" 2>/dev/null || true; fi
  if [[ -n "$sway_pid" ]]; then kill "$sway_pid" 2>/dev/null || true; fi
  wait 2>/dev/null || true
  rm -rf -- "$fixture"
}
trap cleanup EXIT
trap 'printf "Wayland shortcut test failed at line %s\n" "$LINENO" >&2' ERR

export WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman WLR_HEADLESS_OUTPUTS=1
export GDK_BACKEND=wayland G_DEBUG=fatal-criticals EL_OS_ROOT="$root"
sway -c desktop/sway/config >"$fixture/sway.log" 2>&1 &
sway_pid=$!
export SWAYSOCK="$XDG_RUNTIME_DIR/sway-ipc.$UID.$sway_pid.sock"
for _ in {1..120}; do
  for socket in "$XDG_RUNTIME_DIR"/wayland-*; do
    if [[ -S "$socket" ]]; then export WAYLAND_DISPLAY=${socket##*/}; break 2; fi
  done
  kill -0 "$sway_pid"
  sleep .1
done
[[ -n "${WAYLAND_DISPLAY:-}" && -S "$SWAYSOCK" ]]
WAYLAND_DEBUG=1 gjs -m build/desktop/shell.js >"$fixture/desktop.log" 2>&1 &
shell_pid=$!
invoke() { gdbus call --session --dest space.elos.Desktop --object-path /space/elos/Desktop --method space.elos.Desktop.Shortcut "$1"; }
for _ in {1..80}; do
  failure=$(invoke invalid 2>&1 || true)
  if [[ "$failure" == *UnknownAction* ]]; then break; fi
  kill -0 "$shell_pid"
  sleep .1
done
[[ "$failure" == *UnknownAction* ]] || { printf '%s\n' "$failure"; exit 1; }

tree() { swaymsg -r -t get_tree; }
focused() { tree | jq -r '.. | objects | select(.focused == true) | .name'; }
wait_focus() {
  for _ in {1..45}; do
    if [[ "$(focused)" == "$1" ]]; then return; fi
    sleep .1
  done
  printf 'Expected focused window %s, got %s\n' "$1" "$(focused)" >&2
  return 1
}
logo() { wtype -M logo -k "$1" -m logo; }
alt() { wtype -M alt -k "$1" -m alt; }
rect() { tree | jq -c '.. | objects | select(.focused == true) | .rect'; }
click_focused() {
  local position x y
  position=$(rect)
  x=$(jq -r '.x + (.width / 2 | floor)' <<<"$position")
  y=$(jq -r --argjson offset "$1" '.y + $offset' <<<"$position")
  wlrctl pointer move -4000 -4000
  wlrctl pointer move "$x" "$y"
  wlrctl pointer click
}
assert_gone() {
  for _ in {1..45}; do
    if ! tree | jq -e --arg name "$1" '.. | objects | select(.name == $name)' >/dev/null; then return; fi
    sleep .1
  done
  printf 'Window remained open: %s\n' "$1" >&2
  return 1
}

wtype -k Super_L
wait_focus 'Application Launcher — EL-OS'
wtype -k Escape
logo s
wait_focus 'Application Search — EL-OS'
wtype -s 150 'settings' -s 250
grim "$root/build/search-native.png"
# The packaged Wayland virtual keyboards can omit GTK3 Return activation.
# GTK keyboard activation is verified separately with a normal XKB map.
click_focused 76
wait_focus 'Settings — EL-OS'
logo e
wait_focus 'EL Files — EL-OS'
wtype -M ctrl -M shift -k Escape -m shift -m ctrl
wait_focus 'Task Manager — EL-OS'
alt Tab
wait_focus 'EL Files — EL-OS'
wtype -M alt -M shift -k Tab -m shift -m alt
wait_focus 'Task Manager — EL-OS'
alt F4
assert_gone 'Task Manager — EL-OS'
wait_focus 'EL Files — EL-OS'
logo d
wait_focus EL-Desktop
logo d
wait_focus 'EL Files — EL-OS'

before=$(rect)
logo Left
for _ in {1..40}; do
  if [[ "$(rect)" != "$before" ]]; then break; fi
  sleep .1
done
[[ "$(rect)" != "$before" ]]
logo Down
for _ in {1..40}; do
  if [[ "$(rect)" == "$before" ]]; then break; fi
  sleep .1
done
[[ "$(rect)" == "$before" ]]

logo r
wait_focus 'Run — EL-OS'
wtype -s 150 "touch '$HOME/Run proof'" -s 100
click_focused 81
assert_gone 'Run — EL-OS'
[[ -f "$HOME/Run proof" ]]
logo v
wait_focus 'Clipboard History — EL-OS'
wtype -k Escape
cat >"$HOME/.bashrc" <<'EOF'
command -v bash
git --version
printf 'Native Wayland VTE session\n'
pwd > "$HOME/pty-proof"
EOF
logo Return
wait_focus 'EL Terminal — EL-OS'
for _ in {1..40}; do
  if [[ -s "$HOME/pty-proof" ]]; then break; fi
  sleep .1
done
[[ "$(cat "$HOME/pty-proof")" == "$HOME" ]]
grim "$root/build/wayland-native.png"

wtype -M logo -M shift -k s -m shift -m logo
for _ in {1..40}; do
  if pgrep -x -u "$UID" slurp >/dev/null; then break; fi
  sleep .1
done
pgrep -x -u "$UID" slurp >/dev/null
wtype -k Escape

# Validate the actual session-lock protocol in this disposable compositor.
# PAM unlock requires an installed test account with a controlled password.
logo l
for _ in {1..40}; do
  if grep -q 'ext_session_lock_v1.*locked()' "$fixture/desktop.log"; then break; fi
  sleep .1
done
grep -q 'ext_session_lock_v1.*locked()' "$fixture/desktop.log"
echo 'EL_WAYLAND_SHORTCUTS_PASS'
