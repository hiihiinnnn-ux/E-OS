# EL-OS architecture — Genesis

## Boundaries

```mermaid
flowchart TD
  AI["EL AI (native test client)"] --> Desktop["EL Desktop / EL-I (native prototype)"]
  Engine["EL Engine (native test client)"] --> Desktop
  Desktop --> Client["EL Protocol / client"]
  CLI["elctl (implemented)"] --> Client
  Client -->|"Unix socket, JSON v1"| Runtime["EL Runtime (TypeScript)"]
  Runtime -->|"Fixed argv, no shell"| Core["EL Core (C)"]
  Runtime --> Catalog["App manifests"]
  Core --> Linux["Linux kernel / sysinfo"]
  Linux --> Hardware["Hardware"]
```

Genesis target: Debian x86-64, GRUB, Debian live-build and QEMU. Existing implementation is a native read-only CLI, validated protocol, per-user runtime and client, app manifest registry, EL-I design tokens and tests. The native GTK/Wayland desktop and internal ISO have passed BIOS/UEFI graphical boot, including browser rendering and hardware inventory. Normal live preview and installed-disk BIOS/UEFI labs passed; [Genesis 0.0.4](https://github.com/hiihiinnnn-ux/E-OS/releases/tag/v0.0.4-genesis) includes the terminal tools and native desktop. The EL.ai terminal uses a separate user-authenticated web client. The EL production APT archive is inactive. Linux handles scheduling, drivers, memory and process isolation.

## Runtime contract

Version 1 newline-delimited UTF-8 JSON over a per-user Unix socket at $XDG_RUNTIME_DIR/el-os/runtime.sock. One request per connection, 4096-byte limit, bounded connection count and deadlines. Example: `{"version":1,"id":"demo","method":"system.snapshot"}`. Allowed methods: system.version, system.snapshot, apps.list, system.processes, system.processMetrics. No dynamic commands or arguments. Errors are generic. A native adapter invokes a fixed absolute C executable with fixed flags and checks its output. Memory is free RAM, not available RAM; load1Milli is load average x1000, not CPU utilization. No privileged operations.

The private runtime directory must be owned by the current UID and have no group/other access; the socket is mode 0600. The service refuses root and does not unlink unknown stale sockets. Same-user clients are trusted to access read-only metrics; this is not isolation between hostile same-user applications. Production service packaging should use an immutable root-owned executable and systemd user service. No remote listener, no telemetry, no arbitrary execution.

## Desktop / intelligence

TypeScript/GTK/AGS shell evaluation on Wayland starts with Sway and the opaque EL-I fallback. The GTK EL AI and EL Engine windows have separate endpoint preferences, explicit connection controls and [a native loopback test protocol](intelligence-connectivity.md) for authenticated service information and streaming chat. Production adapters require a user-scoped contract and remain disabled. Future privileged IPC needs separate authorization design and threat review.

## Kernel track

The independent [EL Kernel experiment](../../research/el-kernel/README.md) has a separate x86-64 boot path, memory allocator and virtual firmware tests. It does not participate in Genesis builds. Do not replace Linux until driver, memory, scheduling, security, and application compatibility milestones are met. C and TypeScript remain primary languages.
