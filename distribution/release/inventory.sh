#!/usr/bin/env bash
# Inspect installer packages separately from the installed live filesystem.
set -euo pipefail
out="$PWD/build/live-output"
iso="$out/EL-OS-Genesis-amd64.iso"
tmp=$(mktemp -d)
# xorriso preserves read-only directory modes. Only modify private scratch paths.
cleanup() {
  find "$tmp" -type d -exec chmod u+rwx -- {} +
  rm -rf -- "$tmp"
}
trap cleanup EXIT
xorriso -osirrox on -indev "$iso" -extract /pool "$tmp/pool" -extract /install "$tmp/install"
find "$tmp/pool" -type f \( -name '*.deb' -o -name '*.udeb' \) -print0 |
  sort -z | while IFS= read -r -d '' pkg; do
    dpkg-deb --show --showformat='${Package}\t${Version}\t${Source}\n' "$pkg"
  done > "$out/pool-inventory.tsv"
test -s "$out/pool-inventory.tsv"
: > "$out/installer-inventory.txt"
for image in "$tmp"/install/{,gtk/}initrd.gz; do
  [[ -f $image ]] || continue
  gzip -dc "$image" > "$tmp/installer.cpio"
  cpio -i --quiet --to-stdout '*var/lib/dpkg/status' < "$tmp/installer.cpio" > "$tmp/status"
  grep -q '^Package: ' "$tmp/status"
  cat "$tmp/status" >> "$out/installer-inventory.txt"
  printf '\n\n' >> "$out/installer-inventory.txt"
done
test -s "$out/installer-inventory.txt"
