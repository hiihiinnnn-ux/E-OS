# Roadmap

[Genesis 0.0.4](https://github.com/hiihiinnnn-ux/E-OS/releases/tag/v0.0.4-genesis) is the first official release. [Build and virtual machine evidence](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469583283).

## Genesis (0.0.x)
- [x] Native C core, typed TypeScript runtime, Debian live image and BIOS/UEFI QEMU boot.
- [x] Native GTK/Wayland desktop baseline, launcher, EL Files, browser, Settings, Task Manager, Device Manager and Quick Settings.
- [x] EL Terminal, GitHub CLI, Git, Codex CLI, tmux, EL.ai chat and read-only agent.
- [x] Signed 0.0.2 → 0.0.4 payload upgrade using disposable keys in isolated Debian and installed BIOS/UEFI VMs.
- [x] EL public key integrated into main and checked against the packaged keyring.
- [ ] Production archive signed offline, verified and published; client enrollment explicitly authorized.
- [x] Genesis 0.0.4 official x86-64 installer and live desktop with release inventories.
- [ ] Physical hardware, manual login, recovery, Secure Boot and dual-boot validation.

Evidence: [native desktop](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469587532), [normal ISO](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469587588), [installed upgrade](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469587603).

## Later milestones
- [ ] 0.1 Foundation: production-quality EL-I, real compositor blur where supported, gestures, accessibility and recovery.
- [ ] 0.2 Intelligence: production EL AI and EL Engine adapters, user authentication, consent, scoped tools and real local-model validation.
- [ ] 0.3 Developer: complete Git workflow, developer tools and SDK.
- [ ] 0.5 Hardware preview: documented compatibility, performance, upgrades and recovery.
- [ ] 1.0: security, stability and licensing gates.

## Independent [EL Kernel research](research/el-kernel/README.md)

- [x] Experimental x86-64 Multiboot2 entry, protected pages, early frame allocation and QEMU BIOS/UEFI tests.
- [x] Hardware abstraction, PCI bus 00 inspection, IRQ0 clock, serial shell and temporary RAM files in QEMU.
- [x] Dedicated QEMU notes disk with two snapshots, reboot tests and recovery checks.
- [ ] Checked ACPI table access, interrupt-driven input, task scheduling and general filesystem support.
- [ ] Process isolation, drivers and application compatibility tests.

Genesis continues to ship Linux independently of these experiments.
