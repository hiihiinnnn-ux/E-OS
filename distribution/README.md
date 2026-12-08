# EL-OS Genesis live image

The initial Debian 13 (trixie) amd64 live-build pipeline stages the C executable and transpiled TypeScript runtime/GTK shell, Debian-packaged Node.js, Sway, a tty1 non-root desktop session, live user and version branding. BIOS syslinux and GRUB EFI are configured. Secure Boot, installer, persistence, hardware drivers beyond Debian main, and UEFI validation remain out of scope.

## Build in a disposable Linux VM / GitHub runner

Requirements: Docker, C compiler, make, Node 24, amd64. This build uses a privileged **disposable container**, so never run against an untrusted checkout or on a sensitive host. No device mounts, host disk writes, installation or bootloader changes are required. Node 24 strips the project's TypeScript at build time; the installed Debian Node 20 executes JavaScript, not TypeScript.

```sh
make test test-runtime
node --test tests/payload.test.mjs
EL_OS_SMOKE=1 bash distribution/live/build-iso.sh
bash distribution/live/test-boot.sh
```

The smoke flag is only for internal CI images; the normal build omits it. The BIOS test boots the actual read-only CD-ROM using QEMU TCG, no disk or network. It verifies an installed C executable and the compiled runtime/IPC in the guest, using a systemd dynamic non-root user; it does not prove graphical login, UEFI, physical devices or real blur. The native desktop has its separate host smoke tests. The guest serial marker is required, not inferred from an ISO file.

Output: build/live-output/EL-OS-Genesis-amd64.iso, package manifest and SHA-256. CI uploads logs/checksum/manifest only. **Do not publish the ISO** before license/source compliance review, corresponding-source availability and owner release approval. Debian repositories are rolling security updates; exact reproducibility requires snapshot pinning, not yet implemented. The image has no installer and the live desktop is experimental.

Normal isolated graphical test: boot the normal ISO in a VM with display and no physical disk attached; tty1 live login should launch Sway, the EL dock and status panel. If desktop exits, console remains. No production AI credentials or service keys are included.

## BIOS CI diagnostics
The first unattended boot attempt timed out with empty serial logs. The build now sets an explicit ISOLINUX timeout and serial console, validates the actual generated ISO boot configuration, and collects VGA/QMP evidence on boot failure. This targets the likely boot menu stall; the guest marker remains mandatory. No successful boot is claimed until the corrected CI passes.
