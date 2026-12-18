#!/usr/bin/env bash
# Project-owned payload only, from an exact committed source. No host installation.
set -euo pipefail
[[ $# == 2 && $(id -u) != 0 && $(uname -m) == x86_64 ]] || { echo "Usage (unprivileged amd64): $0 source-checkout output-directory" >&2; exit 2; }
source=$(realpath -- "$1")
mkdir -p -- "$2"
out=$(realpath -- "$2")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/source" "$work/pkg/DEBIAN" "$work/pkg/opt/el-os" "$work/pkg/etc" "$work/pkg/usr/local/bin"
sha=$(git -C "$source" rev-parse HEAD)
git -C "$source" archive "$sha" | tar -x -C "$work/source"
cd "$work/source"
version=$(node -p 'require("./package.json").version')
[[ "$version" =~ ^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$ ]]
grep -Fx "VERSION=$version" distribution/live/overlay/etc/el-os-release
make test test-runtime
node --test tests/payload.test.mjs
node scripts/build-payload.mjs "$work/pkg/opt/el-os"
install -m 0644 distribution/live/overlay/etc/el-os-release "$work/pkg/etc/el-os-release"
# Older source revisions have no production trust anchor. New revisions package
# the exact owner-supplied public key; never activate an unverified archive.
if [[ -f distribution/update/production-trust.json ]]; then
  bash distribution/update/check-production-key.sh
  install -D -m 0644 distribution/live/overlay/usr/share/keyrings/el-os-archive-keyring.gpg "$work/pkg/usr/share/keyrings/el-os-archive-keyring.gpg"
fi
for name in el-session el-desktop elctl el-update-apt; do
  install -m 0755 "distribution/live/overlay/usr/local/bin/$name" "$work/pkg/usr/local/bin/$name"
done
# The same builder packages the pinned old revision and the current revision.
# Install new application assets only when that exact source contains the app;
# fail closed for a partial Notepad payload rather than silently omitting it.
notepad_entry=distribution/live/overlay/usr/share/applications/space.elos.Notepad.desktop
notepad_payload="$work/pkg/opt/el-os/build/desktop"
if [[ -e desktop/src/notepad.ts || -e "$notepad_entry" || -e "$notepad_payload/notepad.js" ]]; then
  test -s desktop/src/notepad.ts
  test -s "$notepad_entry"
  test ! -L "$notepad_entry"
  for module in notepad notepad-view notepad-storage notepad-document; do
    test -s "$notepad_payload/$module.js"
  done
  test -s "$work/pkg/opt/el-os/assets/icons/notepad.svg"
  mkdir -p "$work/pkg/usr/share/applications"
  install -m 0644 "$notepad_entry" "$work/pkg/usr/share/applications/space.elos.Notepad.desktop"
fi
chmod 0755 "$work/pkg/opt/el-os/build/el"
# Reject stale build paths and any owner-writable privilege boundary surprises.
if find "$work/pkg/opt/el-os" -type f -perm /022 -print -quit | grep -q .; then echo "Unexpected writable payload file" >&2; exit 1; fi
printf '%s\n' "$sha" > "$work/pkg/opt/el-os/SOURCE_COMMIT"
cat > "$work/pkg/DEBIAN/control" <<EOF
Package: el-os-desktop
Version: $version
Architecture: amd64
Maintainer: EL-OS Project
Section: x11
Priority: optional
Depends: nodejs, gjs, gir1.2-gtk-3.0, gir1.2-gtklayershell-0.1, gir1.2-soup-3.0, glib-networking, gir1.2-webkit2-4.1, librsvg2-common, sway, swaybg, foot, bubblewrap, xdg-dbus-proxy, ca-certificates, pkexec, network-manager, bluez, pipewire, wireplumber, upower, pciutils, usbutils, rfkill, util-linux
Description: EL-OS native desktop, runtime and application payload
 Project files only; no kernel, firmware, bootloader or user data changes.
EOF
mkdir -p "$work/pkg/usr/share/doc/el-os-desktop"
install -m 0644 LICENSE "$work/pkg/usr/share/doc/el-os-desktop/copyright"
install -m 0644 NOTICE "$work/pkg/usr/share/doc/el-os-desktop/NOTICE"
if find "$work/pkg" -type l -print -quit | grep -q .; then echo "Unexpected symlink" >&2; exit 1; fi
if find "$work/pkg" -type f -perm /6000 -print -quit | grep -q .; then echo "Unexpected privileged mode" >&2; exit 1; fi
chmod -R go-w "$work/pkg"
name="el-os-desktop_"$version"_amd64.deb"
test ! -e "$out/$name"
dpkg-deb --root-owner-group --build "$work/pkg" "$out/$name"
git -C "$source" archive --format=tar.gz --prefix=EL-OS/ -o "$out/el-os-source-$version.tar.gz" "$sha"
printf '%s\n' "$sha" > "$out/SOURCE_COMMIT-$version.txt"
(cd "$out"; sha256sum "$name" "el-os-source-$version.tar.gz" "SOURCE_COMMIT-$version.txt" > "SHA256SUMS-$version")
dpkg-deb --info "$out/$name"
