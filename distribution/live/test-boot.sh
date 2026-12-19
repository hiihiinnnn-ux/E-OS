#!/usr/bin/env bash
set -euo pipefail
image=${1:-build/live-output/EL-OS-Genesis-amd64.iso}
log=${2:-build/live-output/boot-serial.log}
mode=${3:-bios}
profile=${4:-smoke}
case "$profile" in smoke|preview) ;; *) echo "Invalid test profile" >&2; exit 2;; esac
case "$mode" in bios|uefi) ;; *) echo "Usage: test-boot.sh [iso] [log] [bios|uefi]" >&2; exit 2;; esac
[[ -f "$image" ]]
mkdir -p "$(dirname "$log")"
log=$(realpath "$log")
: > "$log"
qmpdir=$(mktemp -d)
trap 'rm -rf -- "$qmpdir"' EXIT
firmware=()
machine=pc
if [[ "$mode" == uefi ]]; then
  machine=q35
  code=/usr/share/OVMF/OVMF_CODE_4M.fd
  vars=/usr/share/OVMF/OVMF_VARS_4M.fd
  [[ -r "$code" && -r "$vars" ]] || { echo "Install ovmf on the test host" >&2; exit 1; }
  cp "$vars" "$qmpdir/OVMF_VARS.fd"
  firmware=(-drive "if=pflash,format=raw,readonly=on,file=$code" -drive "if=pflash,format=raw,file=$qmpdir/OVMF_VARS.fd")
fi
# No physical disk, network or writable guest storage. Keep VGA for
# failure screenshots; QMP is a private local socket, not a network listener.
qemu-system-x86_64 -machine "$machine,accel=tcg" "${firmware[@]}" -cpu max -m 4096 -smp 2 \
  -boot order=d -cdrom "$image" -display none -vga virtio -serial "file:$log" \
  -qmp "unix:$qmpdir/qmp.sock,server=on,wait=off" \
  -monitor none -nic none -no-reboot > "$log.qemu" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; rm -rf -- "$qmpdir"' EXIT
for ((i=0;i<480;i++)); do
  if [[ "$profile" == preview ]] &&
     grep -aEq '(^|[[:space:]])EL_OS_NORMAL_PREVIEW_PASS[[:space:]]*$' "$log" &&
     grep -aEq "(^|[[:space:]])EL_OS_BOOT_MODE=${mode}[[:space:]]*$" "$log"; then
    if grep -aEi 'llvmpipe[^:]*: segfault|sway[^:]*: segfault' "$log"; then
      echo "Renderer crashed during boot" >&2
      exit 1
    fi
    sleep 2
    python3 "$(dirname "$0")/qmp-diagnostics.py" "$qmpdir/qmp.sock" "$log.desktop.ppm" > "$log.qmp" 2>&1
    python3 "$(dirname "$0")/verify-framebuffer.py" "$log.desktop.ppm"
    echo "Verified QEMU $mode normal preview: idle desktop, taskbar, wallpaper process and live IPC."
    exit 0
  fi
  if [[ "$profile" == smoke ]] && grep -aEq '(^|[[:space:]])EL_OS_BOOTCHECK_PASS[[:space:]]*$' "$log" &&
     grep -aEq '(^|[[:space:]])EL_OS_DESKTOP_BOOTCHECK_PASS[[:space:]]*$' "$log" &&
     grep -aEq '(^|[[:space:]])EL_BROWSER_BOOTCHECK_PASS[[:space:]]*$' "$log" &&
     grep -aEq '(^|[[:space:]])EL_SETTINGS_BOOTCHECK_PASS[[:space:]]*$' "$log" &&
     grep -aEq '(^|[[:space:]])EL_TERMINAL_TOOLS_PASS[[:space:]]*$' "$log" &&
     grep -aEq '(^|[[:space:]])EL_HARDWARE_VIRTIO_PASS[[:space:]]*$' "$log" &&
     grep -aEq "(^|[[:space:]])EL_OS_BOOT_MODE=${mode}[[:space:]]*$" "$log"; then
    # Capture the actual virtual display while the four guest windows remain mapped.
    if grep -aEi 'llvmpipe[^:]*: segfault|sway[^:]*: segfault' "$log"; then
      echo "Renderer crashed during boot" >&2
      exit 1
    fi
    sleep 2
    python3 "$(dirname "$0")/qmp-diagnostics.py" "$qmpdir/qmp.sock" "$log.desktop.ppm" > "$log.qmp" 2>&1
    python3 "$(dirname "$0")/verify-framebuffer.py" "$log.desktop.ppm"
    echo "Verified QEMU $mode ISO boot, native runtime, Wayland desktop, WebKit rendering, Settings inventory and Virtio GPU function binding."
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
