# Genesis installed-disk laboratory

This is a **development-only experiment**, not a release installer or a host installation script. Debian documents private initrd preseeding for QEMU at https://wiki.debian.org/DebianInstaller/Qemu and https://www.debian.org/releases/trixie/amd64/apbs02.en.html. The harness builds no disk from a user-provided path: it creates one new 25 GiB sparse QCOW2 in a private temporary directory, attaches the verified ISO read-only, and uses no host devices, network or root QEMU. The preseed is appended to a private extracted installer initrd only; it never goes in the ISO. The partitioning preseed guards the QEMU DMI identity and exact sole virtual target /dev/vda. The target probe and lab autologin are injected only into this disposable installed guest, not the release filesystem. The randomly generated password is not persisted in evidence.

The installer must reach its actual late command on the installed EL filesystem, power off, and then boot twice from the virtual disk with no ISO or direct kernel. The probe requires an ext4 root on vda, non-root account/home ownership, native binaries and app payload, real logged-in desktop journal marker and runtime socket, actual IPC queries, and a user-owned file surviving a different boot ID. QMP captures the real framebuffer for each boot and requires a normal ACPI shutdown. Any timeout, missing marker or boot error fails. The CI matrix tests BIOS/UEFI independently. No proof is claimed until the workflow actually passes. The installer is launched via its actual kernel/initrd rather than automated menu input; this does not test the visual installer UI interactively. The lab auto-login is not proof of password login; interactive physical-device, recovery, dual boot, encryption and Secure Boot are separate tasks.

Run only in a disposable Linux build VM, as a regular user:
```sh
EL_OS_SMOKE=0 EL_OS_INSTALLER=1 bash distribution/live/build-iso.sh
bash distribution/lab/test-installed-disk.sh build/live-output/EL-OS-Genesis-amd64.iso build/installed-evidence bios
bash distribution/lab/test-installed-disk.sh build/live-output/EL-OS-Genesis-amd64.iso build/installed-evidence uefi
```
Dependencies: Node 24, C compiler, make, Docker, QEMU x86/qemu-img, OVMF, xorriso, cpio, gzip, OpenSSL, Python 3. QEMU disks, private initrd and firmware variables are destroyed on exit; only evidence stays. Never run preseed or stage-target.sh against real hardware. No changes to existing public/draft release assets.
