#!/bin/sh
# Installed into an ephemeral QEMU test disk ONLY, never the release ISO.
set -eu
exec >/dev/ttyS0 2>&1
fail(){ echo "EL_LAB_FAIL: $*" ; exit 1; }
trap 'echo EL_LAB_PROBE_EXIT' EXIT
[ "$(id -u)" -eq 0 ] || fail "probe requires guest root"
grep -Eiq 'qemu|bochs' /sys/class/dmi/id/product_name || fail "not a QEMU guest"
case " $(cat /proc/cmdline) " in *" boot=live "*) fail "live media boot";; esac
root=$(findmnt -n -o SOURCE /)
fstype=$(findmnt -n -o FSTYPE /)
case "$root" in /dev/vda*) ;; *) fail "unexpected root $root";; esac
[ "$fstype" = ext4 ] || fail "unexpected root filesystem $fstype"
[ ! -b /dev/sr0 ] || fail "optical device still attached"
[ ! -d /run/live/medium/live ] || fail "live medium still present"
if [ -d /sys/firmware/efi ]; then mode=uefi; else mode=bios; fi
uid=$(id -u el-lab)
[ "$uid" -ne 0 ] || fail "privileged test account"
home=$(getent passwd el-lab | cut -d: -f6)
[ "$home" = /home/el-lab ] || fail "unexpected home"
[ "$(stat -c %u "$home")" = "$uid" ] || fail "home ownership"
[ "$(stat -c %u /opt/el-os/build/el)" = 0 ] || fail "payload ownership"
[ -x /opt/el-os/build/el ] || fail "native core absent"
for module in shell browser settings files; do
  [ -s "/opt/el-os/build/desktop/$module.js" ] || fail "missing $module"
done
if [ -f /usr/local/lib/el-lab/require-notepad ]; then
  for module in notepad notepad-view notepad-storage notepad-document; do
    [ -s "/opt/el-os/build/desktop/$module.js" ] || fail "missing $module"
  done
  [ -s /opt/el-os/assets/icons/notepad.svg ] || fail "missing Notepad icon"
  [ -s /usr/share/applications/space.elos.Notepad.desktop ] || fail "missing Notepad launcher"
  grep -Fq 'Exec=/usr/bin/gjs -m /opt/el-os/build/desktop/notepad.js %f' /usr/share/applications/space.elos.Notepad.desktop || fail "invalid Notepad launcher"
  echo EL_LAB_NOTEPAD_PAYLOAD_PASS
fi
/opt/el-os/build/el --version
boot_id=$(cat /proc/sys/kernel/random/boot_id)
printf 'EL_LAB_DISK_ROOT=%s\nEL_LAB_BOOT_MODE=%s\nEL_LAB_BOOT_ID=%s\n' "$root" "$mode" "$boot_id"
i=0
while [ "$i" -lt 180 ]; do
  if [ -S "/run/user/$uid/el-os/runtime.sock" ] &&
     journalctl -b --no-pager -o cat -t el-desktop-normal "_UID=$uid" | grep -Fxq EL_OS_IDLE_DESKTOP_READY; then
    break
  fi
  i=$((i+1)); sleep 1
done
[ "$i" -lt 180 ] || { journalctl -b --no-pager -n 80 -t el-desktop-normal -t el-session-normal >&2 || true; fail "desktop not ready"; }
runuser -u el-lab -- env XDG_RUNTIME_DIR="/run/user/$uid" /usr/local/bin/elctl system.snapshot
runuser -u el-lab -- env XDG_RUNTIME_DIR="/run/user/$uid" /usr/local/bin/elctl apps.list
file="$home/.el-lab-persistence"
if [ -e "$file" ]; then
  [ ! -L "$file" ] && [ "$(stat -c %u "$file")" = "$uid" ] || fail "persistent file owner"
  previous=$(runuser -u el-lab -- cat "$file")
  [ "$previous" != "$boot_id" ] || fail "same boot"
  printf 'EL_LAB_PREVIOUS_BOOT_ID=%s\n' "$previous"
  echo EL_LAB_PERSISTENCE_PASS
else
  runuser -u el-lab -- sh -c 'umask 077; printf "%s\n" "$1" > "$HOME/.el-lab-persistence"' sh "$boot_id"
  echo EL_LAB_FIRST_BOOT_PASS
fi
if [ -x /usr/local/lib/el-lab/installed-upgrade ]; then
  /usr/local/lib/el-lab/installed-upgrade "$boot_id" "$uid"
fi
sync
echo EL_LAB_INSTALLED_DESKTOP_PASS
