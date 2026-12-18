#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/build-desktop.mjs
python3 -IB tests/terminal-tools.py
export PATH="$PWD/distribution/live/overlay/usr/local/bin:$PATH"
export EL_TERMINAL_TEST_ROOT
EL_TERMINAL_TEST_ROOT=$(mktemp -d)
trap 'rm -rf -- "$EL_TERMINAL_TEST_ROOT"' EXIT
mkdir "$EL_TERMINAL_TEST_ROOT/EL project بغداد"
ln -s "$EL_TERMINAL_TEST_ROOT/EL project بغداد" "$EL_TERMINAL_TEST_ROOT/link"
export EL_TERMINAL_TEST_PNG="$PWD/build/terminal-native.png"
GDK_BACKEND=x11 G_DEBUG=fatal-criticals xvfb-run -a -s '-screen 0 1400x900x24' timeout 25s gjs -m tests/terminal.test.js
export EL_KEYBOARD_TEST_ROOT="$EL_TERMINAL_TEST_ROOT"
env HOME="$EL_TERMINAL_TEST_ROOT" GDK_BACKEND=x11 G_DEBUG=fatal-criticals dbus-run-session -- xvfb-run -a timeout 25s bash -euo pipefail -c '
  gjs -m tests/keyboard-widgets.test.js &
  pid=$!
  trap "kill $pid 2>/dev/null || true; wait $pid 2>/dev/null || true" EXIT
  invoke() { gdbus call --session --dest space.elos.Desktop --object-path /space/elos/Desktop --method space.elos.Desktop.Shortcut "$1"; }
  for attempt in {1..60}; do
    if invoke search >/dev/null 2>&1; then break; fi
    kill -0 "$pid"
    sleep .1
  done
  window=$(xdotool search --sync --onlyvisible --name "^Application Search")
  xdotool windowfocus --sync "$window" type "settings"
  xdotool key Return
  for attempt in {1..35}; do
    if [[ -f "$EL_KEYBOARD_TEST_ROOT/search-proof" ]]; then break; fi
    sleep .1
  done
  [[ "$(cat "$EL_KEYBOARD_TEST_ROOT/search-proof")" == Settings ]]
  invoke run
  window=$(xdotool search --sync --onlyvisible --name "^Run")
  xdotool windowfocus --sync "$window" type "touch $EL_KEYBOARD_TEST_ROOT/run-proof"
  xdotool key Return
  for attempt in {1..35}; do
    if [[ -f "$EL_KEYBOARD_TEST_ROOT/run-proof" ]]; then break; fi
    sleep .1
  done
  [[ -f "$EL_KEYBOARD_TEST_ROOT/run-proof" ]]
  invoke clipboard
  for attempt in {1..35}; do
    if [[ -f "$EL_KEYBOARD_TEST_ROOT/clipboard-proof" ]]; then break; fi
    sleep .1
  done
  [[ "$(cat "$EL_KEYBOARD_TEST_ROOT/clipboard-proof")" == cleared ]]
  echo EL_GTK_KEYBOARD_ACTIVATION_PASS
'

for tool in git ssh python3 node npm pnpm cc codex claude gcloud; do
  if ! command -v "$tool" >/dev/null; then
    printf '%s is unavailable on this runner\n' "$tool"
    continue
  fi
  case "$tool" in ssh) version=-V ;; *) version=--version ;; esac
  timeout 10s "$tool" "$version"
done
