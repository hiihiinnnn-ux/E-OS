#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export XDG_RUNTIME_DIR
XDG_RUNTIME_DIR=$(mktemp -d)
chmod 700 "$XDG_RUNTIME_DIR"
trap 'rm -rf -- "$XDG_RUNTIME_DIR"' EXIT
export EL_FILES_TEST_ROOT="$XDG_RUNTIME_DIR/files-fixture"
mkdir "$EL_FILES_TEST_ROOT" "$XDG_RUNTIME_DIR/outside"
printf 'EL fixture\n' > "$EL_FILES_TEST_ROOT/example.txt"
printf 'do not overwrite\n' > "$EL_FILES_TEST_ROOT/occupied.txt"
ln -s "$XDG_RUNTIME_DIR/outside" "$EL_FILES_TEST_ROOT/link"
node scripts/build-desktop.mjs
GDK_BACKEND=x11 G_DEBUG=fatal-criticals xvfb-run -a timeout 35s gjs -m build/desktop/files.js --smoke
test "$(cat "$EL_FILES_TEST_ROOT/occupied.txt")" = "do not overwrite"
test ! -e "$XDG_RUNTIME_DIR/outside/escape"
test ! -e "$XDG_RUNTIME_DIR/escape"
