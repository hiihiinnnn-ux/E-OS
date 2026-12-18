#!/usr/bin/env bash
# No host partitions, disks or bootloader are modified; Docker only.
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$root"
[[ $(uname -m) == x86_64 ]] || { echo "amd64 build host required"; exit 1; }
[[ $(node -p 'process.versions.node.split(".")[0]') == 24 ]] || { echo "Node 24 required for build"; exit 1; }
make all
mkdir -p build/live-input build/live-output
node scripts/build-payload.mjs build/live-input/payload
bash distribution/live/stage-codex.sh
cp -a distribution/live build/live-input/
docker run --rm --privileged --platform linux/amd64 \
  -e "EL_OS_SMOKE=${EL_OS_SMOKE:-0}" \
  -e "EL_OS_INSTALLER=${EL_OS_INSTALLER:-0}" \
  --mount "type=bind,source=$root/build/live-input,target=/input,readonly" \
  --mount "type=bind,source=$root/build/live-output,target=/output" \
  debian:trixie bash /input/live/build-in-container.sh
