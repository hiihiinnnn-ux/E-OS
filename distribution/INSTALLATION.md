# Try EL-OS Genesis 0.0.4

Download the [official release](https://github.com/hiihiinnnn-ux/E-OS/releases/tag/v0.0.4-genesis) for x86-64. Save the ISO and SHA256SUMS in one folder. Check the hash before starting the VM.

On Linux run `sha256sum -c SHA256SUMS`. On Windows compare the result of `Get-FileHash .\EL-OS-Genesis-amd64.iso -Algorithm SHA256` with SHA256SUMS. Stop if the values differ.

## Live session

1. Create an x86-64 virtual machine with 4 GiB of RAM, two virtual CPUs and a virtual display. Use BIOS or UEFI with Secure Boot disabled. Keep physical disks disconnected from the VM.
2. Attach the ISO as a virtual DVD. Boot the Live entry to explore the desktop first. Live-session changes may disappear after restart.
3. Press Super+Enter and run `elai doctor`. Sign in to online tools only in a session you trust.

## Install on a disposable virtual disk

Use a fresh, empty virtual disk of at least 25 GiB. Take a backup before making partition changes. Selecting the wrong disk can erase data. The **Install EL-OS** app provides media detection, disk inventory and instructions. Reboot into **Graphical install** on the ISO to run the Debian installer. Choose only your empty virtual disk. Detach the ISO after installation and boot from that disk.

The [release checks](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469583283) use QEMU, a separate test-only installer overlay and an automated lab login. The image contains no lab credentials. Each firmware mode uses its own disposable disk. The checks cover two disk boots and persistence. Manual sign-in, physical devices, encryption, Secure Boot, dual boot and recovery remain unverified.

[Build instructions](README.md) · [Installed disk tests](lab/README.md) · [Hardware readiness](PERSONAL-INSTALL-CHECKLIST.md)
