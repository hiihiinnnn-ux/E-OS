#!/bin/sh
# Lab-only: upgrade after actual desktop readiness, then verify after reboot.
set -eu
[ "$#" = 2 ] && [ "$(id -u)" = 0 ]
[ "$(cat /sys/class/dmi/id/product_name)" = EL-OS-QEMU-Install-Lab ]
[ "$(findmnt -n -o FSTYPE /)" = ext4 ]
case "$(findmnt -n -o SOURCE /)" in /dev/vda*) ;; *) exit 1;; esac
case " $(cat /proc/cmdline) " in *" boot=live "*) exit 1;; esac
[ ! -b /dev/sr0 ] && [ ! -d /run/live/medium/live ]
lab=/usr/local/lib/el-lab
repo=$lab/update-repo
state=$lab/upgrade-state
home=/home/el-lab
boot=$1
uid=$2
[ "$uid" = "$(id -u el-lab)" ]
if [ -f "$state" ]; then
  [ "$(sed -n '1p' "$state")" != "$boot" ]
  grep -Fx VERSION=0.0.3 /etc/el-os-release
  dpkg-query -W -f='${Status} ${Version}\n' el-os-desktop | grep -Fx 'install ok installed 0.0.3'
  test -z "$(dpkg --audit)"
  /opt/el-os/build/el --version | grep -Fx 'EL-OS 0.0.3 (Genesis)'
  runuser -u el-lab -- env XDG_RUNTIME_DIR="/run/user/$uid" /usr/local/bin/elctl system.version | grep -F 0.0.3
  runuser -u el-lab -- env XDG_RUNTIME_DIR="/run/user/$uid" /usr/local/bin/elctl system.snapshot | grep -F cpuOnline
  test "$(sha256sum "$home/update-lab-data.txt")" = "$(sed -n '2p' "$state")"
  test "$(stat -c %u "$home/update-lab-data.txt")" = "$uid"
  echo EL_LAB_APT_UPGRADE_REBOOT_PASS
  exit 0
fi
grep -Fx VERSION=0.0.2 /etc/el-os-release
runuser -u el-lab -- env XDG_RUNTIME_DIR="/run/user/$uid" /usr/local/bin/elctl system.version | grep -F 0.0.2
runuser -u el-lab -- sh -c 'umask 077; printf "EL OS installed upgrade persistence\n" > "$HOME/update-lab-data.txt"'
hash=$(sha256sum "$home/update-lab-data.txt")
mkdir -p "$lab/apt-lists/partial"
chmod 755 "$lab/apt-lists"
printf 'deb [signed-by=%s/el-os-archive-keyring.gpg] file:%s genesis main\n' "$repo" "$repo" > "$lab/lab.list"
aptlab(){
  LC_ALL=C DEBIAN_FRONTEND=noninteractive /usr/bin/apt-get \
    -o "Dir::Etc::sourcelist=$lab/lab.list" -o Dir::Etc::sourceparts=- \
    -o "Dir::State::lists=$lab/apt-lists" -o APT::Update::Error-Mode=any \
    -o Acquire::AllowInsecureRepositories=false -o Acquire::AllowDowngradeToInsecureRepositories=false \
    -o APT::Get::AllowUnauthenticated=false "$@"
}
aptlab update
aptlab -y --no-remove install el-os-desktop=0.0.2
dpkg-query -W -f='${Status} ${Version}\n' el-os-desktop | grep -Fx 'install ok installed 0.0.2'
aptlab -y --no-remove install --only-upgrade el-os-desktop=0.0.3
dpkg-query -W -f='${Status} ${Version}\n' el-os-desktop | grep -Fx 'install ok installed 0.0.3'
grep -Fx VERSION=0.0.3 /etc/el-os-release
test -z "$(dpkg --audit)"
test "$(sha256sum "$home/update-lab-data.txt")" = "$hash"
printf '%s\n%s\n' "$boot" "$hash" > "$state"
chmod 0600 "$state"
sync
echo EL_LAB_APT_UPGRADE_APPLIED
