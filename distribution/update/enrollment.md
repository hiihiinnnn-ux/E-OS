# EL desktop package channel (not active yet)

Published 0.0.2 contains a legacy unpackaged EL payload. One-time enrollment is required before APT can upgrade it. The operator builds from a reviewed commit, signs APT metadata with a dedicated offline OpenPGP key, then publishes the signed directory atomically over HTTPS. Independently verify the full key fingerprint before trusting it. Never automatically trust a downloaded key.

Example configuration only, after the endpoint and verified key exist:
```
Types: deb
URIs: https://el-os-pied.vercel.app/apt/
Suites: genesis
Components: main
Architectures: amd64
Signed-By: /etc/apt/keyrings/el-os-archive-keyring.gpg
Check-Valid-Until: yes
Valid-Until-Max: 604800
```
Use a root-owned 0644 keyring and sources file, and APT pinning restricted to el-os-desktop:
```
Package: el-os-desktop
Pin: origin "el-os-pied.vercel.app"
Pin-Priority: 500

Package: *
Pin: origin "el-os-pied.vercel.app"
Pin-Priority: -1
```
After verifying fingerprint, archive signature and candidate origin, explicitly run apt update and apt install el-os-desktop (review dependencies, no removals), then log out and back in. Subsequent signed versions use normal APT upgrades in EL Update Manager. Back up files and keep recovery media. dpkg is not atomic whole-system rollback. Never install on live media.

The package owns /opt/el-os, four fixed legacy /usr/local/bin entrypoints and /etc/el-os-release. It installs no trust roots, sources, bootloader, kernel, firmware, user files or maintainer scripts. New applications requiring additional entrypoints/dependencies must extend this explicit inventory. Future ISO should install the package through live-build. No production signing key, hosting or automatic publication is configured.

Build with bash distribution/update/build-deb.sh <source-checkout> <output-directory>. Sign only a reviewed candidate with bash distribution/update/sign-repository.sh <package-directory> <fresh-repository-directory> <full-fingerprint>. Refresh signed metadata before the seven-day validity period expires. Keep prior versioned packages and matching sources.

The dependency-complete CI test migrates legacy unowned files to a fully configured 0.0.2 package, installs 0.0.3 via authenticated APT, checks dpkg consistency, user-owned data, native runtime and GTK. This is a disposable Debian container, not an installed-disk VM or production deployment. CI's disposable key is never a production trust root.

## Production staging

The offline operator runs `bash distribution/update/stage-publication.sh <signed-directory> <clean-checkout> <independently-recorded-production-fingerprint>`. This checks signatures, fingerprint, expiry, package/index and source checksums, allowed paths and retention of prior immutable assets. It stages public artifacts in `website/apt/` for an ordinary reviewed PR and atomic Vercel deployment. No private signing key belongs in Git. Key rotation is a separate review. Confirm deployed HTTPS bytes and APT signature verification before enrolling clients. The installed-update lab downloads the pinned public 0.0.2 ISO and tests install, signed upgrade, reboot and user data for BIOS and UEFI. No lab keys are accepted in production.
