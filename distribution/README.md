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

The smoke flag is only for internal CI images; the normal build omits it. The BIOS test boots the actual read-only CD-ROM using QEMU TCG, no disk or network. The original verified BIOS run proved the installed C executable and compiled runtime/IPC in a systemd dynamic non-root guest user. This revision also requires a separate graphical guest marker from the live user, with mapped native GTK windows and real runtime metrics on a virtual GPU; QMP captures the actual framebuffer. This new gate requires fresh passing CI before claiming graphical boot. UEFI, physical devices and real blur remain unverified. The native desktop has its separate host smoke tests. The guest serial marker is required, not inferred from an ISO file.

Output: build/live-output/EL-OS-Genesis-amd64.iso, package manifest and SHA-256. CI uploads logs/checksum/manifest only. **Do not publish the ISO** before license/source compliance review, corresponding-source availability and owner release approval. Debian repositories are rolling security updates; exact reproducibility requires snapshot pinning, not yet implemented. The image has no installer and the live desktop is experimental.

Normal isolated graphical test: boot the normal ISO in a VM with display and no physical disk attached; tty1 live login should launch Sway, the EL dock and status panel. If desktop exits, console remains. No production AI credentials or service keys are included.

## BIOS CI diagnostics
The first unattended boot attempt timed out with empty serial logs. The build now sets an explicit ISOLINUX timeout and serial console, validates the actual generated ISO boot configuration, and collects VGA/QMP evidence on boot failure. This targets the likely boot menu stall; the guest marker remains mandatory. No successful boot is claimed until the corrected CI passes.

## Graphical guest evidence
Internal smoke images use the existing tty1 live login and unprivileged Sway session, with a software renderer on QEMU's virtio VGA device. The shell opens all four application windows, checks GTK mapped state, Sway tree and active output, and reads real IPC metrics. The root evidence collector only reads the live user's journal and relays the marker to serial. The host requires both runtime and graphical markers, plus a nonblank real QMP screenshot. The screenshot is test evidence, not an accessibility or appearance audit. No release image is uploaded.

## Live user provisioning regression
PR #6's first graphical guest runs booted Linux and passed runtime IPC but failed tty1 autologin: `getpwnam(el)` could not resolve a user. Because APT recommendations are disabled, Debian's `user-setup` (recommended by live-config) must be explicitly included. The image build now checks the installed package manifest, and the graphical collector checks that a non-root `el` account exists after live-config. See https://live-team.pages.debian.net/live-manual/html/live-manual/customizing-package-installation.en.html. Both guest success markers and the real framebuffer remain required. The longer bounded QEMU deadline accommodates software-emulated boot and account provisioning; no success condition was relaxed.

## Verified milestones and UEFI gate
PR #6 confirmed BIOS graphical guest boot, native Wayland windows and a 1280x800 QEMU framebuffer (run 48141533446). The previous live-user failure was corrected by adding user-setup. This change adds a second boot of the exact same ISO with OVMF UEFI firmware and a disposable local NVRAM copy. Both boot modes must match a guest-reported firmware marker from /sys/firmware/efi and pass the existing native runtime, graphical and framebuffer checks. UEFI remains pending this new CI; Secure Boot and physical hardware are not tested. No ISO is distributed. For local UEFI testing install ovmf and run `bash distribution/live/test-boot.sh build/live-output/EL-OS-Genesis-amd64.iso build/live-output/boot-uefi.log uefi`.

## Genesis normal preview candidate
PR #10's repaired head 008cf9e passed both BIOS and UEFI with actual WebKit rendering, Settings inventory and virtio GPU function binding (Actions run 48355872549). The normal preview candidate is built with `EL_OS_SMOKE=0`; it opens to idle wallpaper and taskbar, not four auto-open smoke windows. Normal preview CI requires its own mapped taskbar, live IPC, correct firmware marker, and QMP framebuffer. Smoke CI remains independent. The normal build checks its checksum and generates installed binary/source version inventory and copyright review material from the actual SquashFS. This does not certify license compliance. CI does not upload ISO or copyright ZIP; no binary distribution until exact source and notice review is complete. To build for your own local VM, use `EL_OS_SMOKE=0 bash distribution/live/build-iso.sh` on an isolated amd64 Linux VM with Docker, C compiler, make and Node 24. Output `build/live-output/EL-OS-Genesis-amd64.iso`; run `sha256sum -c SHA256SUMS` from that directory. Attach as read-only virtual optical media, no physical disk, 4–8 GiB RAM, 2–4 CPUs, Secure Boot off. Do not install to a real drive. No installer or persistence. Normal preview gate pending new CI.

Optional graphical installer: see [installation candidate](INSTALLATION.md). Full disk installation is unverified; default image stays live-only.
