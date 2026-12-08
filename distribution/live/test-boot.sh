#!/usr/bin/env bash
set -euo pipefail
image=${1:-build/live-output/EL-OS-Genesis-amd64.iso}
log=${2:-build/live-output/boot-serial.log}
[[ -f "$image" ]]
mkdir -p "$(dirname "$log")"
: > "$log"
# No physical disk, no network, no writable guest storage.
qemu-system-x86_64 -machine accel=tcg -cpu max -m 3072 -smp 2 \
  -boot order=d -cdrom "$image" -display none -serial "file:$log" \
  -monitor none -nic none -no-reboot > "$log.qemu" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
for ((i=0;i<360;i++)); do
  if grep -aFq 'EL_OS_BOOTCHECK_PASS' "$log"; then
    echo "Verified QEMU BIOS ISO boot and installed C/TypeScript runtime."
    exit 0
  fi
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  sleep 1
done
tail -n 80 "$log" "$log.qemu" >&2
echo "Guest boot marker not observed" >&2
exit 1
