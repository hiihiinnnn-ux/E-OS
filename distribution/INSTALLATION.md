# EL-OS graphical installation candidate

Experimental, not approved for installation on physical disks. The opt-in profile uses Debian graphical live-installer, which copies the live filesystem and configures users and bootloader. Reference: https://live-team.pages.debian.net/live-manual/html/live-manual/customizing-installer.en.html.

Build locally in an isolated amd64 Linux VM with Docker, C compiler, make and Node 24:
```sh
EL_OS_SMOKE=0 EL_OS_INSTALLER=1 bash distribution/live/build-iso.sh
cd build/live-output
sha256sum -c SHA256SUMS
```
Output is EL-OS-Genesis-amd64.iso. Start > Install EL-OS provides read-only disk inventory, media detection, warnings and next steps. Restart manually to Graphical install. No unattended partitioning, automatic reboot or custom destructive commands.

Acceptance pending: verify installer kernel/initrd and menu, normal live boot in both firmware modes, then manually install to a new disposable virtual disk (25 GiB minimum), detach ISO and boot disk. Confirm new non-root account, installed EL payload, desktop, browser, IPC, correct bootloader and persistence. Repeat BIOS/UEFI. CI checks assets/live boot only; it does not yet prove full installation. No physical installation, dual boot, encryption or Secure Boot claims. Never erase a drive with Windows or personal files. No binary upload until review; installed package inventory does not cover separate installer binaries/udebs.

PR #12 regression: the first installer ISO build produced 873120 sectors and extracted the graphical initrd, then failed in the ISO inspection step (exit 5). The checker now uses xorriso's documented `-find ... -exec echo --`, extracts the graphical kernel, validates both files and records their hashes and actual BIOS/GRUB menu references. A small real ISO fixture checks the inspection command before the expensive build. Fresh CI is required; successful live boot does not prove disk installation.

## Installed disk laboratory (development)
See [the isolated installed-disk lab](lab/README.md). CI now attempts a real Debian live installation onto a fresh virtual disk, then two boots with the ISO detached, verifying logged-in non-root desktop, IPC and persistence. This is pending fresh CI and does not approve physical installation. The lab preseed and auto-login are not part of the distributed ISO. The normal live evidence collector is now restricted to boot=live, so an installed account is not incorrectly treated as the live user `el`.
