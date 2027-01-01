<p align="center"><img src="assets/branding/banner.svg" alt="EL-OS" width="100%"></p>

# EL-OS Genesis

**[Download Genesis 0.0.4](https://e-os.space/#download)** · [Release notes and source](https://github.com/hiihiinnnn-ux/E-OS/releases/tag/v0.0.4-genesis) · [SHA-256](https://github.com/hiihiinnnn-ux/E-OS/releases/download/v0.0.4-genesis/SHA256SUMS) · [Installation guide](distribution/INSTALLATION.md)

[EL Kernel boot results](#el-kernel-research) · [العربية](README.ar.md)

## About

EL-OS is a Linux desktop for developers on x86-64 PCs. Genesis 0.0.4 is its first official release. The EL-I desktop runs on Debian 13 with a native GTK interface, a Wayland compositor, a TypeScript runtime for each user and system utilities written in C.

Open your project in **EL Files** and choose **Open terminal panel**. The shell starts in that directory. Keep the files visible, split your terminal, check Git status and start Codex in another pane. Use **Super+Enter** to open a separate terminal.

[![EL Terminal with two independent Bash panes and the Tools menu](website/captures/terminal.png)](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50378735302)

| Included | What you can do |
| --- | --- |
| **EL Terminal** | Run interactive Bash sessions with tabs, splits, search, keyboard shortcuts and a Tools menu. Use Git, GitHub CLI, tmux, OpenSSH, ripgrep, Python and Node.js. |
| **EL.ai and Codex** | Use `elai` for chat, `elai agent` for read-only troubleshooting or `codex` for a separate coding session. Review each EL Agent diagnostic before sending. |
| **EL Update Manager** | Check published releases, compare versions, view checksum links and preview Debian package updates. Installed systems require administrator confirmation. |
| **EL-I desktop** | Group windows on the taskbar, switch workspaces, snap windows and adjust display layouts. |
| **EL Files, Notepad and Browser** | Organize files, edit Unicode text with find and undo, and browse with WebKitGTK. |
| **Task Manager and Device Manager** | Inspect per-process CPU and memory usage, performance history and hardware inventory. |
| **Settings and Quick Settings** | Manage network, Bluetooth, audio and power controls on supported hardware. |
| **EL AI and EL Engine** | Configure separate connections. Local model discovery and chat require an optional Ollama service and a model. |

Run `elai doctor` to check the bundled terminal tools offline. Sign in separately to EL.ai, Codex or GitHub when you use those online services. The image includes no personal credentials or model weights. The production EL package archive is inactive. The Update Manager can still check GitHub releases and preview Debian updates.

## Try Genesis

Verify the ISO against **SHA256SUMS** and start in Live mode in a VM. The [release workflow](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469583283) checks BIOS and UEFI live boot, then installs on disposable virtual disks and boots each disk twice. The lab uses automated login. Manual sign-in, physical devices, Secure Boot, dual boot and recovery remain unverified. Back up your files before partitioning.

## EL Kernel research

Our independent C and Assembly kernel boots into a [serial shell](research/el-kernel/README.md#try-the-interactive-kernel) in QEMU. Inspect PCI functions on bus 00, check free memory and uptime, and save notes in a dedicated virtual disk with the standalone launcher. The kernel runs on one virtual x86-64 CPU. Genesis continues to ship Linux.

[Storage tests](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/53176522821) · [Interactive test logs](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/53175512163) · [Shell PR #50](https://github.com/hiihiinnnn-ux/E-OS/pull/50) · [First boot](https://github.com/hiihiinnnn-ux/E-OS/pull/47)

GCC and Clang each passed eight boot checks and three interactive sessions at [`182c7dd`](https://github.com/hiihiinnnn-ux/E-OS/tree/182c7dde1cc509fbc678ee88c3673520217ca82f/research/el-kernel). Tests cover BIOS, UEFI, direct QEMU boot, memory protection faults, missing NX, absent COM1 and ACPI, and memory above 4 GiB. The shell runs inside the kernel. GRUB sessions use RAM only. The lab has no userspace or Linux application support. Physical hardware remains untested.

## Build and contribute

[Architecture](docs/architecture/overview.md) · [Desktop and terminal](desktop/README.md) · [Build the ISO](distribution/README.md) · [Development guide](docs/development/getting-started.md) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Founded by Eng. Ali Raed Hadi

See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). Upstream components retain their respective licenses.
