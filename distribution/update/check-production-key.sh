#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
key="$root/distribution/live/overlay/usr/share/keyrings/el-os-archive-keyring.gpg"
expected=824546F1AD3F6D0106024303777EE48B5F711E21
printf '%s  %s\n' 586aace8711e24c7de55fcad914fc6b4c78f88a6f9abe3151f4d52be8fdf0810 "$key" | sha256sum -c -
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
chmod 700 "$work"
export GNUPGHOME="$work"
gpg --batch --list-packets "$key" > "$work/packets"
if grep -Eq '^:secret (key|sub key) packet:' "$work/packets"; then
  echo 'Secret key material refused' >&2; exit 1
fi
gpg --batch --with-colons --show-keys --fingerprint "$key" > "$work/keys"
test "$(awk -F: '$1=="pub"{n++}END{print n+0}' "$work/keys")" = 1
test "$(awk -F: '$1=="fpr"{print $10;exit}' "$work/keys")" = "$expected"
awk -F: '$1=="pub" && $3==4096 && $4==1 && $12~/s/ {ok=1} END{exit !ok}' "$work/keys"
echo EL_PRODUCTION_PUBLIC_KEY_PASS "$expected"
