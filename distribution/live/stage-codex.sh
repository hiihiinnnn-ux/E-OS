#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Host build step only. No remote scripts or vendor programs run here.
set -euo pipefail
version=0.179.0
asset=codex-package-x86_64-unknown-linux-musl.tar.gz
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
fetch() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --retry 3 --connect-timeout 20 --max-time 300 --output "$stage/$1" "$2"
  (cd "$stage" && printf '%s  %s\n' "$3" "$1" | sha256sum --check -)
}
# Archive SHA-256 cross-checked against Homebrew Casks/c/codex.rb (Linux Intel).
fetch "$asset" "https://github.com/openai/codex/releases/download/rust-v$version/$asset" \
  415bdd1152999b6d54c36986fb8f0b6fcf0ed6dfd1fdeab6f3137273cf1eb3cf
src="https://raw.githubusercontent.com/openai/codex/rust-v$version"
fetch LICENSE "$src/LICENSE" d17f227e4df5da1600391338865ce0f3055211760a36688f816941d58232d8dc
fetch NOTICE "$src/NOTICE" 9d71575ecfd9a843fc1677b0efb08053c6ba9fd686a0de1a6f5382fd3c220915
mkdir "$stage/package"
tar --no-same-owner --no-same-permissions -xzf "$stage/$asset" -C "$stage/package"
test -s "$stage/package/codex-package.json"
chmod 755 "$stage/package/bin/codex" "$stage/package/bin/codex-code-mode-host" "$stage/package/codex-path/rg"
install -m644 "$stage/LICENSE" "$stage/NOTICE" "$stage/package/"
mkdir -p build/live-input
rm -rf -- build/live-input/codex
mv "$stage/package" build/live-input/codex
