# EL-OS architecture

Genesis target: Debian-based x86-64 Linux live image, tested in QEMU. Linux kernel and GRUB are upstream. C native utilities communicate with a TypeScript Node.js runtime via versioned, validated IPC. Desktop shell is a separate TypeScript/GTK process using Wayland. Start with Sway; evaluate AGS/Astal compatibility and blur-capable compositors in a documented spike. Never claim compositor effects until verified.

EL AI and EL Engine are first-class clients to separately managed services; use user-scoped authentication, configurable endpoints, and no administrative keys in the image. The desktop and AI run unprivileged. Privileged native operations require explicit authorization through a narrowly scoped broker; no arbitrary root shell, raw disk access or agent command execution by default. Validate IPC inputs and fail closed. No telemetry by default.

Future independent EL Kernel research is isolated from production distribution and cannot replace Linux until driver, scheduling, memory, security and application compatibility milestones are verified. C and Assembly for kernel research; TypeScript above a supported runtime.
