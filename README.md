<p align="center"><img src="assets/branding/banner.svg" alt="EL-OS" width="100%"></p>

# EL-OS

**An experimental, open-source, AI-native operating system.**

Built with C and TypeScript, EL-OS aims to bring intelligent computing, developer tools and user-controlled automation into a coherent native desktop.

[Architecture](docs/architecture/overview.md) · [EL-I](docs/design/el-i.md) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

> **Development status: Genesis / pre-alpha.** The downloadable experimental pre-release is [0.0.2](https://github.com/hiihiinnnn-ux/E-OS/releases/tag/E-OS); `main` is 0.0.3 development source, not a published 0.0.3 ISO. [BIOS/UEFI normal live boot](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48769670955), [native desktop tests](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48769671090) and [installed signed upgrade lab](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48769670953) passed at commit `18884f2`. Upgrade tests used disposable keys; the production APT archive is not active. Physical hardware and upstream redistribution review remain open. Do not treat public availability of older experimental assets as approval for redistribution. See [local build and VM instructions](distribution/README.md) and [release gates](distribution/RELEASE.md).

## Vision

- Native distribution, not a browser-based OS simulation.
- C for native system utilities and TypeScript for the desktop, runtime and applications.
- EL AI and EL Engine as first-class applications, with explicit permissions and no embedded credentials.
- EL-I: monochrome, translucent, responsive, accessible and gesture-aware.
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
