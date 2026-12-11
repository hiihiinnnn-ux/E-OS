#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/build-desktop.mjs
export EL_TERMINAL_TEST_ROOT
EL_TERMINAL_TEST_ROOT=$(mktemp -d)
trap 'rm -rf -- "$EL_TERMINAL_TEST_ROOT"' EXIT
mkdir "$EL_TERMINAL_TEST_ROOT/EL project بغداد"
ln -s "$EL_TERMINAL_TEST_ROOT/EL project بغداد" "$EL_TERMINAL_TEST_ROOT/link"
export EL_TERMINAL_TEST_PNG="$PWD/build/terminal-native.png"
GDK_BACKEND=x11 G_DEBUG=fatal-criticals xvfb-run -a -s '-screen 0 1400x900x24' timeout 25s gjs -m tests/terminal.test.js

for tool in git ssh python3 node npm pnpm cc codex claude gcloud; do
  if ! command -v "$tool" >/dev/null; then
    printf '%s is unavailable on this runner\n' "$tool"
    continue
  fi
  case "$tool" in ssh) version=-V ;; *) version=--version ;; esac
  timeout 10s "$tool" "$version"
done
