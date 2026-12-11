#!/bin/bash
# Disposable Docker guest only. No host package operations.
set -euo pipefail
[[ -f /.dockerenv && $(id -u) == 0 && -d /repo && -d /packages ]]
export DEBIAN_FRONTEND=noninteractive LC_ALL=C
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
# Recreate legacy unpackaged 0.0.2 files after dependency provisioning.
# No dpkg ownership for legacy payload; test migration to a configured package.
test "$(dpkg-query -W -f='${Status}' el-os-desktop 2>/dev/null || true)" != "install ok installed"
dpkg-deb -x /packages/el-os-desktop_0.0.2_amd64.deb /
grep -Fx VERSION=0.0.2 /etc/el-os-release
useradd -m -s /bin/bash el-lab
runuser -u el-lab -- sh -c 'umask 077; printf "preserve\n" > "$HOME/user-data.txt"'
before=$(sha256sum /home/el-lab/user-data.txt)
# Enroll old version from the signed repository, then perform real APT upgrade.
# No force, no dependency bypass, no removals, no untrusted archive.
apt-get -y --no-remove -o APT::Get::AllowUnauthenticated=false install el-os-desktop=0.0.2
dpkg-query -W -f='${Status} ${Version}\n' el-os-desktop | grep -Fx 'install ok installed 0.0.2'
apt-get -y --no-remove -o APT::Get::AllowUnauthenticated=false install --only-upgrade el-os-desktop=0.0.3
dpkg-query -W -f='${Status} ${Version}\n' el-os-desktop | grep -Fx 'install ok installed 0.0.3'
test -z "$(dpkg --audit)"
apt-get check
grep -Fx VERSION=0.0.3 /etc/el-os-release
/opt/el-os/build/el --version | grep -Fx 'EL-OS 0.0.3 (Genesis)'
test -s /opt/el-os/build/desktop/update-manager.js
test "$(stat -c '%u:%g' /opt/el-os/build/el)" = 0:0
test "$(sha256sum /home/el-lab/user-data.txt)" = "$before"
test "$(stat -c %U /home/el-lab/user-data.txt)" = el-lab
# Verify new runtime and native application after upgrade, as a normal user.
install -d -m 0700 -o el-lab -g el-lab /tmp/el-runtime
runuser -u el-lab -- env XDG_RUNTIME_DIR=/tmp/el-runtime bash -eu -c '
  /usr/bin/node /opt/el-os/runtime/src/main.js &
  pid=$!
  trap "kill $pid 2>/dev/null || true; wait $pid 2>/dev/null || true" EXIT
  for i in $(seq 1 100); do test -S "$XDG_RUNTIME_DIR/el-os/runtime.sock" && break; sleep .1; done
  test -S "$XDG_RUNTIME_DIR/el-os/runtime.sock"
  /usr/local/bin/elctl system.version | grep -F "0.0.3"
  /usr/local/bin/elctl system.snapshot | grep -F cpuOnline
'
cat >/tmp/el-upgrade-gtk.js <<'JS'
import Gtk from "gi://Gtk?version=3.0";
import {createUpdateManager,installedVersion} from "file:///opt/el-os/build/desktop/update-manager.js";
Gtk.init(null);
if(installedVersion("/opt/el-os")!=="0.0.3")throw Error("Wrong installed version");
const view=createUpdateManager("/opt/el-os");
const win=new Gtk.Window();win.add(view.body);win.show_all();
if(!view.check.get_mapped()||!view.auto.get_mapped())throw Error("Update manager missing");
win.destroy();print("EL_UPGRADED_GTK_PASS");
JS
runuser -u el-lab -- env GDK_BACKEND=x11 G_DEBUG=fatal-criticals xvfb-run -a timeout 30s gjs -m /tmp/el-upgrade-gtk.js
echo EL_SIGNED_INDEX_AND_PAYLOAD_MIGRATION_PASS
echo EL_CONFIGURED_APT_UPGRADE_PASS
