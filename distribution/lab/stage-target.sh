#!/bin/sh
# d-i late_command in lab-only initrd. Never packaged in normal install media.
set -eu
grep -Eiq 'qemu|bochs' /sys/class/dmi/id/product_name
[ "$(list-devices disk)" = /dev/vda ]
[ -x /target/opt/el-os/build/el ]
chroot /target id el-lab
mkdir -p /target/usr/local/lib/el-lab /target/etc/systemd/system/multi-user.target.wants /target/etc/systemd/system/getty@tty1.service.d
cp /el-lab/target-probe.sh /target/usr/local/lib/el-lab/target-probe
chmod 0755 /target/usr/local/lib/el-lab/target-probe
if [ -f /el-lab/require-notepad ]; then
  touch /target/usr/local/lib/el-lab/require-notepad
fi
cat >/target/etc/systemd/system/el-lab-probe.service <<'EOF'
[Unit]
Description=EL-OS isolated installed disk validation
After=systemd-user-sessions.service systemd-journald.service
[Service]
Type=oneshot
ExecStart=/usr/local/lib/el-lab/target-probe
TimeoutStartSec=240
[Install]
WantedBy=multi-user.target
EOF
ln -s ../el-lab-probe.service /target/etc/systemd/system/multi-user.target.wants/el-lab-probe.service
# Test-only account autologin drives the same PAM session and .profile as a
# manual tty1 login. Never ship this override or account in the release.
cat >/target/etc/systemd/system/getty@tty1.service.d/el-lab.conf <<'EOF'
[Service]
ExecStart=
ExecStart=-/sbin/agetty --autologin el-lab --noclear %I $TERM
EOF
if [ -d /el-lab/update-repo ]; then
  grep -Fx VERSION=0.0.2 /target/etc/el-os-release
  cp -R /el-lab/update-repo /target/usr/local/lib/el-lab/update-repo
  chmod -R a+rX /target/usr/local/lib/el-lab/update-repo
  cp /el-lab/installed-upgrade.sh /target/usr/local/lib/el-lab/installed-upgrade
  chmod 0755 /target/usr/local/lib/el-lab/installed-upgrade
fi
echo EL_LAB_INSTALL_LATE_PASS >/dev/ttyS0
