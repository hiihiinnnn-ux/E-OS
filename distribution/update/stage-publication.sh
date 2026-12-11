#!/usr/bin/env bash
# Offline operator only; stages public artifacts in a clean checkout, no push.
set -euo pipefail
[[ $# == 3 && $(id -u) != 0 ]] || { echo "Usage: $0 signed-repository website-checkout expected-full-fingerprint" >&2; exit 2; }
repo=$(realpath -- "$1"); checkout=$(realpath -- "$2"); key=$(printf '%s' "$3" | tr '[:lower:]' '[:upper:]')
[[ "$key" =~ ^[A-F0-9]{40}$ ]]
[[ -d "$checkout/.git" && -f "$checkout/website/vercel.json" && -f "$checkout/AGENTS.md" ]]
[[ -z $(git -C "$checkout" status --porcelain) ]] || { echo "Use a clean checkout"; exit 1; }
[[ -z $(find "$repo" -type l -print -quit) && -z $(find "$repo" ! -type d ! -type f -print -quit) ]]
[[ ! -L "$checkout/website/apt" ]]
if [[ -d "$checkout/website/apt" ]]; then
  [[ -z $(find "$checkout/website/apt" -type l -print -quit) ]]
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export GNUPGHOME="$work/gnupg"; mkdir -m 700 "$GNUPGHOME"
actual=$(gpg --batch --with-colons --show-keys "$repo/el-os-archive-keyring.gpg" | awk -F: '$1=="pub"{p=1;next} p&&$1=="fpr"{print $10;p=0}')
[[ "$actual" == "$key" ]] || { echo "Unexpected public key fingerprint"; exit 1; }
gpgv --keyring "$repo/el-os-archive-keyring.gpg" --output "$work/signed-release" "$repo/dists/genesis/InRelease"
cmp "$work/signed-release" "$repo/dists/genesis/Release"
gpgv --keyring "$repo/el-os-archive-keyring.gpg" "$repo/dists/genesis/Release.gpg" "$repo/dists/genesis/Release"
python3 "$(dirname "$0")/verify-publication.py" "$repo" "$checkout/website/apt"
mkdir -p "$checkout/website/apt"
cp -a "$repo"/. "$checkout/website/apt/"
echo "Verified public assets staged in website/apt. Review diff, open PR, verify HTTPS deployment."
echo "Never publish disposable lab keys or unreviewed source."
