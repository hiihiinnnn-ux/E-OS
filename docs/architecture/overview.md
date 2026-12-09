# EL-OS architecture — Genesis

## Boundaries

```mermaid
flowchart TD
  AI["EL AI (planned)"] --> Desktop["EL Desktop / EL Glass (planned shell)"]
  Engine["EL Engine (planned)"] --> Desktop
  Desktop --> Client["EL Protocol / client"]
  CLI["elctl (implemented)"] --> Client
  Client -->|"Unix socket, JSON v1"| Runtime["EL Runtime (TypeScript)"]
  Runtime -->|"Fixed argv, no shell"| Core["EL Core (C)"]
  Runtime --> Catalog["App manifests"]
  Core --> Linux["Linux kernel / sysinfo"]
  Linux --> Hardware["Hardware"]
```

Genesis target: Debian x86-64, GRUB, Debian live-build and QEMU. Existing implementation is a native read-only CLI, validated protocol, per-user runtime and client, app manifest registry, EL Glass design tokens and tests. The native GTK/Wayland desktop and internal ISO have passed BIOS/UEFI graphical boot, including browser rendering and hardware inventory. Full AI functionality, normal preview validation and binary publication remain pending. Linux handles scheduling, drivers, memory and process isolation.

## Runtime contract

Version 1 newline-delimited UTF-8 JSON over a per-user Unix socket at $XDG_RUNTIME_DIR/el-os/runtime.sock. One request per connection, 4096-byte limit, bounded connection count and deadlines. Example: `{"version":1,"id":"demo","method":"system.snapshot"}`. Allowed methods: system.version, system.snapshot, apps.list. No dynamic commands or arguments. Errors are generic. A native adapter invokes a fixed absolute C executable with fixed flags and checks its output. Memory is free RAM, not available RAM; load1Milli is load average x1000, not CPU utilization. No privileged operations.

The private runtime directory must be owned by the current UID and have no group/other access; the socket is mode 0600. The service refuses root and does not unlink unknown stale sockets. Same-user clients are trusted to access read-only metrics; this is not isolation between hostile same-user applications. Production service packaging should use an immutable root-owned executable and systemd user service. No remote listener, no telemetry, no arbitrary execution.

## Desktop / intelligence

TypeScript/GTK/AGS shell evaluation on Wayland, initially Sway with opaque fallback. EL Glass is the source of design truth; compositor blur and gestures must be verified. EL AI and EL Engine are planned client applications, not bundled production backend code. They require user-scoped authentication, configurable endpoints, explicit consent, offline states, and no administrative credentials. Do not modify production services. Future write/privileged IPC needs separate authorization design and threat review.

## Kernel track

Independent C/Assembly kernel research is isolated. Do not replace Linux until driver, memory, scheduling, security, and application compatibility milestones are met. C and TypeScript remain primary languages.
