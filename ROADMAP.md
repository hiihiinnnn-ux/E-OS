# Roadmap

Status as of 2026-12-11; completed items are scoped to the evidence linked below, not a production certification.

## Genesis (0.0.x)
- [x] Native C core, typed TypeScript runtime, Debian live image and BIOS/UEFI QEMU boot.
- [x] Native GTK/Wayland desktop baseline, launcher, EL Files, browser, Settings, Task Manager, Device Manager and Quick Settings.
- [x] Terminal PTY and Wayland keyboard shortcuts in development source.
- [x] Signed 0.0.2 → 0.0.3 payload upgrade using disposable keys in isolated Debian and installed BIOS/UEFI VMs.
- [ ] Production public trust anchor integrated into main, independently confirmed and re-tested.
- [ ] Production archive signed offline, verified and published; client enrollment explicitly authorized.
- [ ] 0.0.3 owner review ISO built from exact verified source; upstream source, firmware, installer and notices review complete before public distribution.
- [ ] Physical hardware, manual login, recovery, Secure Boot and dual-boot validation.

Evidence: [native desktop](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48769671090), [normal ISO](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48769670955), [installed upgrade](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48769670953).

## Later milestones
- [ ] 0.1 Foundation: production-quality EL-I, real compositor blur where supported, gestures, accessibility and recovery.
- [ ] 0.2 Intelligence: production EL AI and EL Engine adapters, user authentication, consent, scoped tools and real local-model validation.
- [ ] 0.3 Developer: complete Git workflow, developer tools and SDK.
- [ ] 0.5 Hardware preview: documented compatibility, performance, upgrades and recovery.
- [ ] 1.0: security, stability and licensing gates.

Independent EL Kernel research is experimental, has no implementation yet and does not block the Linux distribution.
