# EL Kernel research

EL Kernel is an independent x86-64 experiment in freestanding C17 and GNU assembly.
Genesis continues to use Linux. This directory has its own build, boot media and
test workflow. Nothing here is installed on the host or in the distribution.

## Try the interactive kernel

Install [QEMU](https://www.qemu.org/download/) with x86 system emulation.
Extract the lab bundle and run `run-windows.cmd` or `sh run-linux.sh` next to
`el-kernel.elf`. Both launchers use one emulated CPU, 128 MiB of guest RAM,
a serial terminal, one dedicated virtual notes disk and no NIC. No administrator access is
needed to run the guest. From a Linux source checkout, run
`make -C research/el-kernel build/el-kernel.elf build/blank.img` and copy the launchers into
the build directory first.

At the `el> ` prompt, enter each line separately.

```text
help
storage
mem
pci
uptime
write hello First boot of EL Kernel
append hello A second line
cp hello backup
mv backup copy
ls
cat hello
exit
```

Reopen the same launcher from the same folder. Run `cat copy` to verify
that both lines survived. Use `rm copy` to remove the copy. The command
`storage` reports whether changes persist. The launchers create
`el-notes.img` from the bundled empty template `blank.img` only on first
use. Keep the folder writable. Never attach a physical drive. Do not run
two guests on the same file. Back up `el-notes.img` while the VM is off.
To upgrade, extract into a fresh folder and copy your saved image there
before the first launch.

The serial monitor runs in kernel mode. Commands are case-sensitive ASCII.
Use Backspace or Ctrl+U to edit. Invalid or overlong lines are rejected as a
whole. The line limit is 127 bytes. Each of the 16 files holds up to
1023 bytes. Names accept 1–23 ASCII letters, digits, periods, underscores and
hyphens, except for `.` and `..`. Write replaces content. Append starts a new
line. Unused files can be removed to free their slots. The files are plain text. Removed
content may remain in the previous snapshot. Do not store secrets.
GRUB and direct boots without the matching disk remain RAM-only.

## EL Notes storage

The direct QEMU PC platform supports a single 1 MiB raw file using an
emulated primary-master ATA disk with a fixed lab serial. The driver checks
the serial and capacity. The store checks the format marker. The kernel
never formats a disk. This is a small project-specific store, with no
partitions, directories or interoperability with host filesystems.

Sector 0 contains the volume marker. Two snapshots start at sectors 1 and
35. Each has a 512-byte header with a sequence and CRC32 followed by 33
payload sectors. A mutation writes the inactive payload, flushes the
device cache, writes its new header, then flushes again. Startup selects
the latest valid snapshot. A recovered snapshot may omit the latest edit.
If neither copy validates or an I/O operation fails, writes are blocked.
After a failed final flush the commit status is uncertain. Reopen the
guest and verify the contents. Checksums detect accidental corruption,
and independent backups are still needed.

The direct launcher uses the QEMU Multiboot 1 loader and a 32-bit ELF
transport for the x86-64 kernel. It accepts only a trusted QEMU boot map
without an initrd or framebuffer. It exits using the attached virtual debug
exit device (status 33). GRUB test images continue using Multiboot2 and halt
on exit. Neither path changes the host boot configuration.

## Hardware abstraction

The common [kernel core](kernel.c) uses [hal.h](hal.h) to obtain the boot map,
report diagnostics, identify an optional PCI host bridge, translate allocated
frames, handle serial input, read ticks and halt. The linker selects a platform implementation. A hosted test
links the same core to a substitute implementation without privileged instructions.

| Component | Responsibility |
| --- | --- |
| [x86-64 platform](x86_64/platform.c) | Adapt the Multiboot2 handoff, install traps and page protections, translate early RAM and issue PCI configuration reads |
| [x86-64 console](x86_64/console.c) | Bind COM1 to byte port I/O, use QEMU debugcon if the UART is absent or stops responding, or stay silent when neither works |
| [16550 driver](drivers/uart16550.c) | Configure the UART and poll for transmit space within a fixed budget using logical register callbacks |
| [PCI identification](drivers/pci.c) | Decode vendor, device and class through a configuration-read callback, reject unavailable functions and incomplete reads |
| [Frame checks](frames.c) | Require a complete aligned frame in usable low RAM and reject any overlapping reservation before direct translation |

The design follows the separation of [device I/O](https://docs.kernel.org/driver-api/device-io.html)
and [PCI configuration access](https://docs.kernel.org/PCI/pci.html) in Linux.
EL implements its own small C interfaces. Linux drivers and modules cannot load here.

The PC backend probes the host bridge and scans all 32 slots and eight functions on bus 00 on demand with PCI mechanism 1.
It restores the address selector and never writes device configuration data.
The selector/data sequence relies on one CPU and an IRQ0 handler that never uses PCI.
The early RAM check does not prove ownership, map MMIO, validate firmware tables
or create a new page mapping. Only pass frames returned by the allocator.

For another platform, supply its boot entry, linker layout and HAL functions,
then adapt the register access callbacks to its bus. The current 4 KiB page
size and 4 GiB direct-map ceiling are shared bootstrap constraints.

## First boot

1. GRUB passes a [Multiboot2](https://www.gnu.org/software/grub/manual/multiboot2/multiboot.pdf)
   information block in 32-bit protected mode. EFI boot services must have exited.
   The entry code checks the boot magic, CPUID, PAE, MSRs, long mode and NX.
2. The kernel installs a GDT and identity maps the low 4 GiB. It enters
   [64-bit mode](https://www.amd.com/content/dam/amd/en/documents/processor-tech-docs/programmer-references/24593.pdf)
   with supervisor write protection and execute disable enabled.
3. Early diagnostics prefer COM1 at 115200 8N1. The kernel installs fatal exception
   handlers and reads the bounded boot information. It checks copies of the
   [ACPI root descriptor](https://uefi.org/specs/ACPI/6.5_A/05_ACPI_Software_Programming_Model.html#root-system-description-pointer-rsdp-structure)
   for signature, length and checksums. It prefers a valid XSDT pointer, can report
   a legacy RSDT pointer and continues if neither is available. It never follows
   these physical pointers.
4. The low 4 MiB, including the initial 2 MiB executable window, is split into 4 KiB pages. Code becomes
   read-only and executable. Constants become read-only and non-executable. Data
   and stack are writable and non-executable. The null page and one stack guard
   page are unmapped. All mappings are supervisor-only.
5. A single-CPU bitmap allocator hands out whole 4 KiB frames once. Firmware
   reservations override available RAM in any order. It excludes low memory,
   kernel and boot structures, modules and the reported framebuffer. The guest
   checks two allocations using distinct writes and reads, reports the result
   and enters the serial shell. With no COM1 it halts after diagnostics.
6. The interactive path remaps the PIC, unmasks IRQ0 only and configures
   the PIT for approximately 100 Hz. The idle CPU executes HLT between
   serial polls. The interrupt stub increments a counter, acknowledges the
   PIC and returns. Uptime measures guest ticks since shell startup.

## Reproduce in a disposable Linux environment

Use a fresh checkout on Ubuntu 24.04 with Make, GCC or Clang, binutils,
the compiler's ASan and UBSan runtimes, Python 3, grub-common, grub-pc-bin,
grub-efi-amd64-bin, xorriso, mtools, dosfstools, qemu-system-x86, seabios and
ovmf. Run from the repository root as an ordinary user. Use a fresh build
directory for each compiler.

```sh
make -C research/el-kernel CC=gcc test
make -C research/el-kernel CC=gcc boot
```

The first target checks malformed, truncated and overlapping firmware data,
out-of-range addresses, ACPI checksums and allocation boundaries under sanitizers.
It also exercises absent and stalled UARTs, PCI read failures, missing mappings,
aliased frames and the complete core with a hosted HAL.
The second builds a Multiboot2 ELF and temporary GRUB media in `build/` and runs
[QEMU](https://www.qemu.org/docs/master/system/invocation.html) with software CPU
emulation, no network and no host storage devices. UEFI uses a disposable copy of
the variable store. Serial logs and the tested GCC direct kernel with launchers and notices are retained for seven days by
[CI](../../.github/workflows/el-kernel-ci.yml).

| Virtual configuration | Expected observation |
| --- | --- |
| SeaBIOS, i440FX, 64 MiB | i440FX bridge, legacy ACPI root, one reserved module, distinct frames |
| SeaBIOS, i440FX, 64 MiB without COM1 | Same normal image, debugcon output, unchanged free frame count |
| OVMF, Q35, 512 MiB | Q35 bridge, extended ACPI root, more free frames, same kernel image |
| SeaBIOS, 128 MiB, write probe | Supervisor write to kernel code faults at the expected address |
| OVMF, 256 MiB, execution probe | Instruction fetch from data faults at the expected address |
| SeaBIOS, CPU without NX | Early rejection before entering C, recorded on QEMU debug port E9 |
| SeaBIOS, ACPI disabled, 96 MiB | No root descriptor, allocation still works |
| SeaBIOS, 4608 MiB | RAM above 4 GiB detected and excluded from early allocation |

[Session tests](tests/session.py) send input to the actual guest and inspect
replies on BIOS, UEFI and direct boot, including file editing, PCI discovery,
advancing timer ticks and exit. [Hosted tests](tests/hal.c) cover full capacity,
malformed lines, invalid names and input cancellation. The notes tests inject
failures throughout the save path. The launcher test uses disposable images
to verify persistence across fresh QEMU processes and recovery from corruption.

The fault probes use separate test builds. A timeout, reboot, GRUB error,
incorrect page-fault address or error code, or missing guest result fails the run.

## Limits and next steps

- This assumes a trusted GRUB handoff and a readable physical information block.
  Parsing is capped at 1 MiB and 512 total memory regions including reservations.
  Early mappings include device holes. Only reported, usable RAM is allocated.
- One bootstrap CPU, no allocator reclamation, no usable memory above 4 GiB,
  no PCI bridge traversal, no general-purpose disk or graphics drivers and no interrupt-driven scheduling.
  The early fault handlers have no dedicated emergency stack.
- No userspace, Linux syscall ABI, binary compatibility, general-purpose filesystem or desktop.
  Physical hardware and Secure Boot are untested.
- Next, establish a separate checked firmware mapping API before reading ACPI tables,
  add separate fault stacks, interrupt-driven input and scheduling tests. Keep the distribution on Linux throughout this work.
