# Build the EL-OS Genesis live image

For the published release, see the [downloads and source files](RELEASE.md) and [installation guide](INSTALLATION.md).

The Debian 13 (trixie) amd64 image includes the native C utilities, compiled TypeScript runtime and GTK desktop, Sway and an unprivileged session. The official build includes a graphical installer, BIOS boot menu and GRUB for UEFI. Linux, device drivers and third-party applications retain their respective licenses.

## Build in a disposable Linux VM

Use an isolated amd64 Linux VM with Docker, a C compiler, make, Node 24 and a trusted source checkout. The live-build pipeline uses a privileged container. Keep sensitive data and physical disks outside the VM. The tests require QEMU, OVMF, xorriso, squashfs-tools and cpio. Run from the repository root.

```sh
make test test-runtime
node --test tests/payload.test.mjs
EL_OS_SMOKE=0 EL_OS_INSTALLER=1 bash distribution/live/build-iso.sh
(cd build/live-output && sha256sum -c SHA256SUMS)
image=build/live-output/EL-OS-Genesis-amd64.iso
bash distribution/live/test-boot.sh "$image" build/live-output/bios.log bios preview
bash distribution/live/test-boot.sh "$image" build/live-output/uefi.log uefi preview
```

The `preview` argument selects the normal desktop readiness checks. The separate `EL_OS_SMOKE=1` profile opens applications and verifies the terminal tools in the guest. Omitting `EL_OS_INSTALLER=1` builds live-only media. Debian package indexes change over time, so the published digest applies to the published file. A rebuild may differ.

## Inspect the result

Compare the startup logs, QMP screenshots and inventory with the [official build](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469583283). The [installed-disk lab](lab/README.md) boots the installed system twice using disposable QCOW2 disks. Physical systems, recovery, manual login, dual boot and Secure Boot remain unverified.

## Boot diagnostics

The live user depends on Debian's `user-setup` because APT recommendations are disabled. Check tty1 and account provisioning if the runtime starts but the desktop does not. With 2D VirtIO, the session selects Pixman at startup. Check the boot mode and guest readiness markers in the serial log, and inspect the QMP framebuffer. The UEFI test uses OVMF with a disposable NVRAM copy. No physical disk is passed through.

Earlier milestones include BIOS graphical boot in [PR 6](https://github.com/hiihiinnnn-ux/E-OS/pull/6) and WebKit, Settings and VirtIO checks in [PR 10](https://github.com/hiihiinnnn-ux/E-OS/pull/10).
