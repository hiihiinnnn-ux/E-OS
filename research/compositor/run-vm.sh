#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
lab=$(cd -- "$(dirname -- "$0")" && pwd)
repo=$(cd -- "$lab/../.." && pwd)
mkdir -p "$repo/build/compositor-lab"
out=$(mktemp -d "$repo/build/compositor-lab/run.XXXXXX")
mkdir -p "$out/evidence"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
# This temporary build context contains only the lab. The guest cannot access the repository or host devices.
cp "$lab"/{Dockerfile,guest-init.sh,evaluate.sh} "$tmp/"
node --input-type=module -e '
  import {stripTypeScriptTypes} from "node:module";
  import {readFileSync, writeFileSync} from "node:fs";
  writeFileSync(process.argv[2], stripTypeScriptTypes(readFileSync(process.argv[1], "utf8")));
' "$lab/probe.ts" "$tmp/probe.js"
node --input-type=module -e 'import {stripTypeScriptTypes} from "node:module"; import {readFileSync,writeFileSync} from "node:fs"; writeFileSync(process.argv[2],stripTypeScriptTypes(readFileSync(process.argv[1],"utf8")));' "$lab/frame-samples.ts" "$tmp/frame-samples.js"
docker build --tag elos-compositor-lab "$tmp"
docker run --rm --network none -v "$tmp:/out" elos-compositor-lab bash -euo pipefail -c '
  mkdir -p /guest/{proc,sys,dev,run,tmp,evidence}
  chmod 1777 /guest/tmp
  tar -cf - bin sbin lib lib64 etc usr var home opt lab-packages.tsv | tar -xf - -C /guest
  truncate -s 2G /out/system.ext4
  mke2fs -q -F -t ext4 -d /guest /out/system.ext4
  cp /boot/vmlinuz-* /out/kernel
  cp /boot/initrd.img-* /out/initrd
  chmod a+r /out/initrd
'
truncate -s 64M "$tmp/evidence.ext4"
mke2fs -q -F -t ext4 "$tmp/evidence.ext4"
serial="$out/evidence/guest.log"
result=0
args=(
  -machine q35 -accel tcg,thread=multi -smp 2 -m 2048
  -display none -vga none -device virtio-vga -serial "file:$serial" -monitor none
  -nic none -no-reboot -kernel "$tmp/kernel" -initrd "$tmp/initrd"
  -append 'root=/dev/vda rw rootwait console=ttyS0 init=/opt/el-lab/guest-init.sh el_os_compositor_lab=1 video=Virtual-1:800x600'
  -drive "if=virtio,format=raw,file=$tmp/system.ext4,snapshot=on"
  -drive "if=virtio,format=raw,file=$tmp/evidence.ext4"
)
timeout 240s qemu-system-x86_64 "${args[@]}" || result=$?
(
  cd "$out/evidence"
  for file in packages.tsv seatd.log {sway,wayfire-off,wayfire-on}.{compositor.log,frames.log,ppm}; do
    debugfs -R "dump /$file $file" "$tmp/evidence.ext4"
  done
)
if [[ $result -ne 0 ]] || ! grep -q '^EL_COMPOSITOR_LAB_COMPLETE' "$serial"; then
  tail -70 "$serial"
  for log in "$out/evidence/"*.compositor.log "$out/evidence/"*.frames.log; do
    if [[ -f $log ]]; then tail -35 "$log"; fi
  done
  exit 1
fi
python3 "$lab/report.py" "$out/evidence"
