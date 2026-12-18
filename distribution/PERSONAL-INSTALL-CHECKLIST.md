# EL-OS personal-install readiness — Genesis

Evidence reviewed 2026-12-18. This is a conservative owner-evaluation checklist, not permission to erase or modify a real drive.

## Exactly what exists

- Published experimental release: [E-OS Genesis 0.0.2](https://github.com/hiihiinnnn-ux/E-OS/releases/tag/E-OS), source commit `e73497d70379b43cf73151fbb5804f41a913db2f`. GitHub reports its ISO SHA-256 as `a019b836865b1cc1ba3595cf9644c7414a648332061bc6ef4b24db6d4dc94c88`. Compare a downloaded file with `SHA256SUMS` and the release digest; this record does not attest to a local download or a trusted release signature.
- Main is 0.0.3 development source; the new performance monitor, window-management, process metrics and Notepad changes are separate PRs until merged and validated together. Do not assume the downloadable 0.0.2 contains them.
- The build explicitly disables UEFI Secure Boot; Secure Boot, physical-device boot, NVIDIA/Realtek device support on the owner's Lenovo LOQ, manually entered credentials, recovery, encryption and dual boot are not certified.

## Evidence (isolated QEMU, not physical hardware)

| Gate | Result at the cited revision |
|---|---|
| Installed signed 0.0.2 → development payload upgrade, BIOS and UEFI, disposable keys, two disk boots | [Pass, run 48856429879](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48856429879) |
| Normal live BIOS and UEFI, main 0.0.3 development source | [Pass, run 48859405832](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48859405832) |
| Same normal ISO checksum + BIOS/UEFI live boot, PR #38 | [Pass, run 50295100286](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50295100286) |
| Installer-enabled ISO menu/assets and normal live BIOS/UEFI, PR #38 | [Pass, run 50295100293](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50295100293) |
| Smoke image real BIOS/UEFI boot, PR #38 | [Pass, run 50295100487](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50295100487) |
| Integrated final 0.0.3 installer, boot twice from empty BIOS/UEFI virtual disks, test login and persistence | Pending exact final main revision |
| Notepad module, icon and desktop launcher present after both installed VM boots | New lab gate pending fresh CI |

The installed-disk harness attaches only one freshly created disposable QCOW2, no host disks or network, removes ISO/direct kernel before disk boot, and captures actual firmware, persisted file, journal/IPC and framebuffer evidence. Automated installer preseeding and lab autologin are not interactive installer/password verification.

## Before considering physical installation

1. Merge and test the complete candidate (including independently confirming PR #32's public key fingerprint and resolving any conflicts). Run all gates on the exact merged commit; do not infer safety from individual branches.
2. Build the exact 0.0.3 draft via the manual release workflow, verify its published checksum and evidence; keep it private until applicable redistribution obligations and approval are complete.
3. First test a fresh VM with a disposable virtual disk. Test a manual graphical installation, a manually entered password, shutdown/reboot, file persistence, update rollback/recovery and a second VM boot without ISO.
4. Verify all personal data and a restorable Windows recovery image are backed up somewhere separate; securely save the BitLocker recovery key. A firmware or boot environment change can require that key. Do not share it. See [Microsoft's recovery-key backup instructions](https://support.microsoft.com/en-us/windows/security/encryption/back-up-your-bitlocker-recovery-key).
5. Do **not** disable Secure Boot, change partitions, alter Windows boot entries, or select an installer erase option merely to test EL-OS. The current candidate is not approved for that. Plan a separate spare test machine or disposable isolated disk, with the Windows drive protected, after the exact release gates pass.
6. If a safe physical live-boot test is later authorized, record device compatibility for storage, integrated/discrete graphics, Wi-Fi, display and external monitors, audio, touchpad, battery, suspend/resume and shutdown. Missing devices and failed boot are blockers, not reasons to bypass checks.
7. First physical test is NOT a dual-boot or encryption test. Those are separate documented validation tracks.

No production APT enrollment, firmware change, host disk modification, or public publishing is authorized by this checklist.
