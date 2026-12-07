# Development

Use a disposable Debian Linux VM or suitable isolated Linux build environment. Windows developers may use WSL2 for source editing and native unit tests, but ISO construction and boot verification belong in a suitable Linux VM or CI environment. Never modify host bootloader, disks or BIOS.

Install a C compiler and make, then run `make test` from the repository root. The initial C probe is Linux-only and read-only. TypeScript UI tokens are an initial source file; package tooling and lockfile are planned, not yet configured. Node.js LTS and pnpm are intended for the runtime and workspace.

Next: add validated runtime IPC, compositor capability spike, Debian live-build configuration and QEMU boot test. No ISO is currently distributed.
