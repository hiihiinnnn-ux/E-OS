#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
set -eu
[ "$$" -eq 1 ] || exit 2
mountpoint -q /proc || mount -t proc proc /proc
grep -qw el_os_compositor_lab=1 /proc/cmdline || exit 2
mountpoint -q /sys || mount -t sysfs sysfs /sys
mountpoint -q /dev || mount -t devtmpfs devtmpfs /dev
mountpoint -q /run || mount -t tmpfs tmpfs /run
mkdir -p /dev/shm
mount -t tmpfs tmpfs /dev/shm
modprobe virtio_gpu
# This minimal guest has no udev rules to assign the virtual GPU to the video group.
chgrp video /dev/dri/card0
chmod 0660 /dev/dri/card0
mount /dev/vdb /evidence
cp /lab-packages.tsv /evidence/packages.tsv
chown el-lab:el-lab /evidence
SEATD_VTBOUND=0 seatd -g video >/evidence/seatd.log 2>&1 &
seat=$!
for i in $(seq 1 30); do
  [ ! -S /run/seatd.sock ] || break
  sleep .1
done
if runuser -u el-lab -- dbus-run-session -- /opt/el-lab/evaluate.sh; then
  echo EL_COMPOSITOR_LAB_COMPLETE
else
  echo EL_COMPOSITOR_LAB_FAILED
fi
kill "$seat" || true
sync
umount /evidence
systemctl --force --force poweroff
