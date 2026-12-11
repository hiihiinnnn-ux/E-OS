#!/usr/bin/env bash
# Offline release operator only. Keys remain in an existing local GPG keyring.
set -euo pipefail
[[ $# == 3 && $(id -u) != 0 ]] || { echo "Usage: $0 package-directory fresh-repository-directory full-key-fingerprint" >&2; exit 2; }
input=$(realpath -- "$1"); out=$(realpath -m -- "$2"); key=$3
[[ "$key" =~ ^[A-Fa-f0-9]{40}$ && ! -e "$out" ]] || exit 2
shopt -s nullglob
set -- "$input"/*.deb
[[ $# -gt 0 ]] || exit 1
for file in "$@"; do
  [[ -f "$file" && ! -L "$file" ]]
  [[ $(dpkg-deb -f "$file" Package) == el-os-desktop && $(dpkg-deb -f "$file" Architecture) == amd64 ]]
  v=$(dpkg-deb -f "$file" Version)
  [[ "$v" =~ ^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$ && $(basename "$file") == "el-os-desktop_"$v"_amd64.deb" ]]
  [[ -f "$input/SHA256SUMS-$v" && -f "$input/el-os-source-$v.tar.gz" && -f "$input/SOURCE_COMMIT-$v.txt" ]]
  (cd "$input"; sha256sum -c "SHA256SUMS-$v")
done
umask 022
mkdir -p "$out/pool/main/e/el-os-desktop" "$out/dists/genesis/main/binary-amd64"
for file in "$@"; do cp -- "$file" "$out/pool/main/e/el-os-desktop/"; done
cd "$out"
apt-ftparchive packages pool > dists/genesis/main/binary-amd64/Packages
gzip -n -c dists/genesis/main/binary-amd64/Packages > dists/genesis/main/binary-amd64/Packages.gz
apt-ftparchive -o APT::FTPArchive::Release::Origin=EL-OS -o APT::FTPArchive::Release::Label=EL-OS \
  -o APT::FTPArchive::Release::Suite=genesis -o APT::FTPArchive::Release::Codename=genesis \
  -o APT::FTPArchive::Release::Architectures=amd64 -o APT::FTPArchive::Release::Components=main \
  release dists/genesis > "$out/Release.tmp"
{ printf 'Valid-Until: %s\n' "$(date -u -R -d '+7 days')"; cat Release.tmp; } > dists/genesis/Release
rm Release.tmp
gpg --batch --local-user "$key" --digest-algo SHA256 --clearsign --output dists/genesis/InRelease dists/genesis/Release
gpg --batch --local-user "$key" --digest-algo SHA256 --detach-sign --output dists/genesis/Release.gpg dists/genesis/Release
gpg --batch --export "$key" > el-os-archive-keyring.gpg
test -s el-os-archive-keyring.gpg
gpgv --keyring "$out/el-os-archive-keyring.gpg" dists/genesis/InRelease
mkdir -p sources
for file in "$@"; do
  v=$(dpkg-deb -f "$file" Version)
  cp -- "$input/el-os-source-$v.tar.gz" "$input/SOURCE_COMMIT-$v.txt" "$input/SHA256SUMS-$v" sources/
done
echo "Signed repository prepared locally. Review and publish atomically; never commit secret keys."
