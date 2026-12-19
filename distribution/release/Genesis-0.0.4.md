# EL-OS Genesis 0.0.4

**The first official EL-OS release for x86-64 PCs.** Genesis pairs a Debian 13 base with the EL-I desktop, a per-user TypeScript runtime and native C utilities. Open a folder in EL Files, start a split terminal in the same directory, inspect a repository and ask for help without leaving the desktop.

### Inside Genesis

- **EL Terminal** runs interactive Bash sessions in tabs and split panes. Press Super+Enter, then open Tools. Git, GitHub CLI, Codex CLI, tmux, OpenSSH, ripgrep, Python and Node.js are included.
- **EL.ai** streams replies in the terminal. Run `elai agent` for read-only diagnostics. Review each proposed report before sharing it. The agent checks known project markers and tool availability without uploading file contents or running generated commands. Codex runs separately with its own account and permissions.
- **EL Update Manager** checks GitHub releases, shows release notes and checksum links, and previews Debian package updates. Installed systems require administrator confirmation for APT changes. The production EL package archive is not active.
- **EL-I desktop** brings grouped running apps, a workspace overview, keyboard shortcuts, window snapping and display controls to GTK and Sway on Wayland. Virtual machines with 2D VirtIO graphics start with Pixman software rendering.
- **EL Files, EL Notepad and EL Browser** cover local file management, Unicode text editing with find and undo, and web browsing with WebKitGTK.
- **Task Manager and Device Manager** show per-process CPU and memory usage and hardware inventory. Quick Settings puts network, Bluetooth, audio and power controls in reach.
- **EL AI and EL Engine** have separate connection controls. Local Ollama use requires a running service and model. No accounts, model weights or provider keys are bundled.

### Get started

1. Download **EL-OS-Genesis-amd64.iso** and **SHA256SUMS** below.
2. On Linux run `sha256sum -c SHA256SUMS` in the download folder. On Windows compare `Get-FileHash .\EL-OS-Genesis-amd64.iso -Algorithm SHA256` with the manifest.
3. Try Live mode in a VM first. A graphical installer is included. Back up your data before changing any partitions.

### Verification and scope

The release image was checked in QEMU under BIOS and UEFI. The installed-disk lab used disposable virtual disks and automated login. Physical hardware, manual login, Secure Boot, dual boot and recovery remain unverified. Live-session changes can disappear after restart. Online tools require connectivity and separate authentication.

[Project website](https://e-os.space/) · [Installation notes](https://github.com/hiihiinnnn-ux/E-OS/blob/main/distribution/INSTALLATION.md) · [Third-party notices](https://github.com/hiihiinnnn-ux/E-OS/blob/v0.0.4-genesis/THIRD_PARTY_NOTICES.md)

Founded by Eng. Ali Raed
