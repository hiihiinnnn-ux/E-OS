#!/usr/bin/env bash
# No host disks, root, device passthrough, networking, or reused disk images.
set -euo pipefail
[[ $# == 3 || $# == 4 ]] || { echo "Usage: $0 installer.iso evidence-directory bios|uefi [signed-test-repository]"; exit 2; }
[[ $(id -u) != 0 ]] || { echo "Run as a regular user"; exit 1; }
iso=$(realpath -- "$1")
[[ -f "$iso" && ! -b "$iso" && "$iso" != *','* && "$iso" != *$'\n'* ]] || exit 2
mode=$3
case "$mode" in bios|uefi) ;; *) exit 2;; esac
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p -- "$2"
out=$(mktemp -d "$(realpath -- "$2")/$mode.XXXXXX")
work=$(mktemp -d /tmp/el-install-lab.XXXXXX)
pid=
cleanup(){ if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; rm -rf -- "$work"; }
trap cleanup EXIT
sha256sum "$iso" > "$out/input-iso.sha256"
qemu-img create -f qcow2 "$work/disk.qcow2" 25G
# Boot the actual installer kernel/initrd, adding only a private test cpio.
# Use the graphical install assets already verified by the distribution builder.
xorriso -osirrox on -indev "$iso" -extract /install/gtk/vmlinuz "$work/kernel"
xorriso -osirrox on -indev "$iso" -extract /install/gtk/initrd.gz "$work/original-initrd.gz"
# ISO extraction retains read-only permissions; create a separate private writable copy.
install -m 0600 "$work/original-initrd.gz" "$work/initrd.gz"
test -w "$work/initrd.gz"
mkdir -p "$work/overlay/el-lab"
cp "$here/preseed.cfg" "$work/overlay/preseed.cfg"
cp "$here/stage-target.sh" "$here/target-probe.sh" "$work/overlay/el-lab/"
# Optional current-app gate; do not impose it on the old 0.0.2 upgrade image.
if [[ ${EL_LAB_REQUIRE_NOTEPAD:-0} == 1 && $# == 3 ]]; then
  touch "$work/overlay/el-lab/require-notepad"
fi
if [[ $# == 4 ]]; then
  repo=$(realpath -- "$4")
  [[ -d "$repo" && -s "$repo/dists/genesis/InRelease" && -s "$repo/el-os-archive-keyring.gpg" ]]
  [[ -z $(find "$repo" -type l -print -quit) && -z $(find "$repo" ! -type f ! -type d -print -quit) ]]
  [[ $(du -sb "$repo" | cut -f1) -lt 16777216 ]]
  cp -a "$repo" "$work/overlay/el-lab/update-repo"
  cp "$here/../update/installed-upgrade.sh" "$work/overlay/el-lab/"
fi
chmod 0755 "$work/overlay/el-lab/"*.sh
hash=$(openssl rand -hex 32 | openssl passwd -6 -stdin)
printf 'd-i passwd/user-password-crypted password %s\n' "$hash" >> "$work/overlay/preseed.cfg"
unset hash
( cd "$work/overlay"; find . -print0 | cpio --null -o -H newc 2>/dev/null | gzip -c ) >> "$work/initrd.gz"
firmware=()
machine=pc
if [[ "$mode" == uefi ]]; then
  machine=q35
  cp /usr/share/OVMF/OVMF_VARS_4M.fd "$work/vars.fd"
  firmware=(-drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd -drive "if=pflash,format=raw,file=$work/vars.fd")
fi
base=(-nodefaults -machine "$machine,accel=tcg" -smbios type=1,manufacturer=QEMU,product=EL-OS-QEMU-Install-Lab -cpu max -m 4096 -smp 2 -vga virtio -display none -nic none -monitor none -no-reboot)
disk=(-drive "file=$work/disk.qcow2,if=virtio,format=qcow2")
start(){
  local name=$1; shift
  rm -f -- "$work/qmp.sock"
  : > "$out/$name.serial.log"
  qemu-system-x86_64 "$@" -serial "file:$out/$name.serial.log" -qmp "unix:$work/qmp.sock,server=on,wait=off" > "$out/$name.qemu.log" 2>&1 &
  pid=$!
}
capture(){
  local name=$1
  python3 "$here/../live/qmp-diagnostics.py" "$work/qmp.sock" "$out/$name.ppm" > "$out/$name.qmp.log" 2>&1
}
wait_exit(){
  local limit=$1
  for ((t=0;t<limit;t++)); do
    if ! kill -0 "$pid" 2>/dev/null; then
      local rc=0; wait "$pid" || rc=$?; pid=; return "$rc"
    fi
    sleep 1
  done
  return 1
}
fail(){
  local name=$1
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then capture "$name-failure" || true; fi
  tail -n 100 "$out/$name.serial.log" "$out/$name.qemu.log" >&2 || true
  echo "Installed-disk test failed at $name; see $out" >&2
  exit 1
}
start install "${base[@]}" "${firmware[@]}" "${disk[@]}" -drive "file=$iso,media=cdrom,format=raw,readonly=on" -kernel "$work/kernel" -initrd "$work/initrd.gz" -append 'auto=true priority=critical console=tty0 console=ttyS0,115200n8 DEBIAN_FRONTEND=newt'
# The signed-upgrade lab installs the published ISO under TCG with an extra
# archive in its initrd. Slow hosted runners can reach installer cleanup only
# after 25 minutes. Allow for concurrent BIOS and UEFI release checks on a single runner.
install_limit=3300
if [[ $# == 4 ]]; then install_limit=2100; fi
if ! wait_exit "$install_limit"; then
  echo "Installer did not exit successfully within ${install_limit}s (firmware=$mode)" >&2
  fail install
fi
grep -aFq EL_LAB_INSTALL_LATE_PASS "$out/install.serial.log" || fail install
for phase in first second; do
  # No ISO, installer kernel, initrd or other disk is attached here.
  start "$phase" "${base[@]}" "${firmware[@]}" "${disk[@]}" -boot order=c
  passed=0
  for ((t=0;t<720;t++)); do
    if grep -aEq '^EL_LAB_INSTALLED_DESKTOP_PASS[[:space:]]*$' "$out/$phase.serial.log" &&
       grep -aEq "^EL_LAB_BOOT_MODE=$mode[[:space:]]*$" "$out/$phase.serial.log"; then passed=1; break; fi
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  [[ "$passed" == 1 ]] || fail "$phase"
  if [[ ${EL_LAB_REQUIRE_NOTEPAD:-0} == 1 && $# == 3 ]]; then
    grep -aFxq EL_LAB_NOTEPAD_PAYLOAD_PASS <(tr -d '\r' < "$out/$phase.serial.log") || fail "$phase"
  fi
  if [[ "$phase" == first ]]; then
    grep -aEq '^EL_LAB_FIRST_BOOT_PASS[[:space:]]*$' "$out/$phase.serial.log" || fail "$phase"
  else
    grep -aEq '^EL_LAB_PERSISTENCE_PASS[[:space:]]*$' "$out/$phase.serial.log" || fail "$phase"
    first=$(tr -d '\r' < "$out/first.serial.log" | sed -n 's/^EL_LAB_BOOT_ID=//p' | head -1)
    previous=$(tr -d '\r' < "$out/second.serial.log" | sed -n 's/^EL_LAB_PREVIOUS_BOOT_ID=//p' | head -1)
    [[ -n "$first" && "$first" == "$previous" ]] || fail "$phase"
  fi
  if [[ $# == 4 ]]; then
    if [[ "$phase" == first ]]; then
      grep -aFxq EL_LAB_APT_UPGRADE_APPLIED <(tr -d '\r' < "$out/$phase.serial.log") || fail "$phase"
    else
      grep -aFxq EL_LAB_APT_UPGRADE_REBOOT_PASS <(tr -d '\r' < "$out/$phase.serial.log") || fail "$phase"
    fi
  fi
  capture "$phase" || fail "$phase"
  python3 "$here/../live/verify-framebuffer.py" "$out/$phase.ppm" || fail "$phase"
  python3 "$here/powerdown.py" "$work/qmp.sock" || fail "$phase"
  wait_exit 90 || fail "$phase"
done
echo "EL_LAB_INSTALLED_DISK_PASS $mode" | tee "$out/result.txt"
if [[ $# == 4 ]]; then echo "EL_LAB_INSTALLED_UPGRADE_PASS $mode" | tee -a "$out/result.txt"; fi
