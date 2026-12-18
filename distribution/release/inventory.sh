#!/usr/bin/env bash
# Inspect installer packages separately from the installed live filesystem.
set -euo pipefail
out="$PWD/build/live-output"
iso="$out/EL-OS-Genesis-amd64.iso"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
xorriso -osirrox on -indev "$iso" -extract /pool "$tmp/pool" -extract /install "$tmp/install"
find "$tmp/pool" -type f \( -name '*.deb' -o -name '*.udeb' \) -print0 |
  sort -z | while IFS= read -r -d '' pkg; do
    dpkg-deb --show --showformat='${Package}\t${Version}\t${Source}\n' "$pkg"
  done > "$out/pool-inventory.tsv"
test -s "$out/pool-inventory.tsv"
for image in "$tmp"/install/{,gtk/}initrd.gz; do
  [[ -f $image ]] || continue
  gzip -dc "$image" | cpio -i --quiet --to-stdout 'var/lib/dpkg/status' './var/lib/dpkg/status' >> "$out/installer-inventory.txt"
done
test -s "$out/installer-inventory.txt"
