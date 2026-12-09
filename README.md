<p align="center"><img src="assets/branding/banner.svg" alt="EL-OS" width="100%"></p>

# EL-OS

**An experimental, open-source, AI-native operating system.**

Built with C and TypeScript, EL-OS aims to bring intelligent computing, developer tools and user-controlled automation into a coherent native desktop.

[Architecture](docs/architecture/overview.md) · [EL Glass](docs/design/el-glass.md) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

> **Development status: Genesis / pre-alpha.** Internal BIOS and UEFI graphical boot, WebKit rendering, Settings inventory and virtual GPU binding verified in [CI](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48355872549). Normal Live ISO preview is being independently validated. No public ISO or production-ready desktop has been released. See [local build and VM instructions](distribution/README.md).

## Vision

- Native distribution, not a browser-based OS simulation.
- C for native system utilities and TypeScript for the desktop, runtime and applications.
- EL AI and EL Engine as first-class applications, with explicit permissions and no embedded credentials.
- EL Glass: monochrome, translucent, responsive, accessible and gesture-aware.
- Independent kernel research in a separate experimental track.

## Architecture

| Component | Direction |
| --- | --- |
| EL Core | C, Linux system interfaces |
| EL Runtime | TypeScript, typed IPC |
| EL Desktop | Wayland, Sway initially, GTK / AGS evaluation |
| EL AI | Native assistant client |
| EL Engine | Secure inference client |
| Distribution | Debian live-build, x86-64, QEMU |
| EL Kernel | Future isolated C / Assembly research |

## Getting started

See the [development guide](docs/development/getting-started.md). 

## Project

Founded by Eng. Ali Raed Hadi 

See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licensing boundaries. Linux and other upstream components retain their respective licenses.
