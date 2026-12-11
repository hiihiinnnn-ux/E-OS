#!/bin/bash
# Disposable Docker guest only. No host package operations.
set -euo pipefail
[[ -f /.dockerenv && $(id -u) == 0 && -d /repo && -d /packages ]]
rm -f /etc/apt/sources.list /etc/apt/sources.list.d/*.sources /etc/apt/sources.list.d/*.list
install -m 0644 /repo/el-os-archive-keyring.gpg /usr/share/keyrings/el-test.gpg
printf 'deb [signed-by=/usr/share/keyrings/el-test.gpg] file:/repo genesis main\n' > /etc/apt/sources.list.d/el-test.list
apt-get -o APT::Update::Error-Mode=any -o Acquire::AllowInsecureRepositories=false -o APT::Get::AllowUnauthenticated=false update
cp -a /repo /tmp/tampered
sed -i 's/^Origin: EL-OS/Origin: changed/' /tmp/tampered/dists/genesis/InRelease
sed -i 's|file:/repo|file:/tmp/tampered|' /etc/apt/sources.list.d/el-test.list
if apt-get -o APT::Update::Error-Mode=any -o Acquire::AllowInsecureRepositories=false update; then echo "Tampered index accepted"; exit 1; fi
sed -i 's|file:/tmp/tampered|file:/repo|' /etc/apt/sources.list.d/el-test.list
apt-get -o APT::Update::Error-Mode=any update
apt-cache policy el-os-desktop
# Offline guest lacks GTK deps: this validates signed APT download and actual
# dpkg unpack/migration, not full configured desktop upgrade.
dpkg --unpack /packages/el-os-desktop_0.0.2_amd64.deb
grep -Fx VERSION=0.0.2 /etc/el-os-release
mkdir -p /home/el; printf 'preserve\n' >/home/el/user-data.txt
cd /tmp
apt-get download el-os-desktop
test "$(find . -maxdepth 1 -name 'el-os-desktop_*_amd64.deb' | wc -l)" = 1
dpkg --unpack ./el-os-desktop_*_amd64.deb
grep -Fx VERSION=0.0.3 /etc/el-os-release
/opt/el-os/build/el --version | grep -Fx 'EL-OS 0.0.3 (Genesis)'
test -s /opt/el-os/build/desktop/update-manager.js
test "$(stat -c '%u:%g' /opt/el-os/build/el)" = 0:0
grep -Fx preserve /home/el/user-data.txt
echo EL_SIGNED_INDEX_AND_PAYLOAD_MIGRATION_PASS
