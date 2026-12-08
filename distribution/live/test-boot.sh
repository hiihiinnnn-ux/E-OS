#!/usr/bin/env bash
set -euo pipefail
image=${1:-build/live-output/EL-OS-Genesis-amd64.iso}
log=${2:-build/live-output/boot-serial.log}
[[ -f "$image" ]]
mkdir -p "$(dirname "$log")"
log=$(realpath "$log")
: > "$log"
qmpdir=$(mktemp -d)
# No physical disk, network or writable guest storage. Keep VGA for
# failure screenshots; QMP is a private local socket, not a network listener.
qemu-system-x86_64 -machine accel=tcg -cpu max -m 3072 -smp 2 \
  -boot order=d -cdrom "$image" -display none -vga virtio -serial "file:$log" \
  -qmp "unix:$qmpdir/qmp.sock,server=on,wait=off" \
  -monitor none -nic none -no-reboot > "$log.qemu" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; rm -rf -- "$qmpdir"' EXIT
for ((i=0;i<360;i++)); do
  if grep -aEq '(^|[[:space:]])EL_OS_BOOTCHECK_PASS[[:space:]]*$' "$log" &&
     grep -aEq '(^|[[:space:]])EL_OS_DESKTOP_BOOTCHECK_PASS[[:space:]]*$' "$log"; then
    # Capture the actual virtual display while the four guest windows remain mapped.
    python3 "$(dirname "$0")/qmp-diagnostics.py" "$qmpdir/qmp.sock" "$log.desktop.ppm" > "$log.qmp" 2>&1
    python3 "$(dirname "$0")/verify-framebuffer.py" "$log.desktop.ppm"
    echo "Verified QEMU BIOS ISO boot, installed C/TypeScript runtime and mapped native Wayland desktop."
    exit 0
  fi
  if ! kill -0 "$pid" 2>/dev/null; then break; fi
  sleep 1
done
if kill -0 "$pid" 2>/dev/null; then
  python3 "$(dirname "$0")/qmp-diagnostics.py" "$qmpdir/qmp.sock" "$log.screen.ppm" > "$log.qmp" 2>&1 || true
fi
tail -n 100 "$log" "$log.qemu" >&2
echo "Guest boot marker not observed; see boot config, serial and QMP diagnostics" >&2
exit 1
