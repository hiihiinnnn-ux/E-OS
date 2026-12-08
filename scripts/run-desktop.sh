#!/bin/sh
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
node scripts/build-desktop.mjs
export EL_OS_ROOT="$root"
exec gjs -m "$root/build/desktop/shell.js" "$@"
