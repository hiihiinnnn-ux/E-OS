# EL Kernel research

EL Kernel is an independent x86-64 experiment in freestanding C17 and GNU assembly.
Genesis continues to use Linux. This directory has its own build, boot media and
test workflow. Nothing here is installed on the host or in the distribution.

## First boot

1. GRUB passes a [Multiboot2](https://www.gnu.org/software/grub/manual/multiboot2/multiboot.pdf)
   information block in 32-bit protected mode. EFI boot services must have exited.
   The entry code checks the boot magic, CPUID, PAE, MSRs, long mode and NX.
2. The kernel installs a GDT and identity maps the low 4 GiB. It enters
   [64-bit mode](https://www.amd.com/content/dam/amd/en/documents/processor-tech-docs/programmer-references/24593.pdf)
   with supervisor write protection and execute disable enabled.
3. Early diagnostics go to COM1 at 115200 8N1. The kernel installs fatal exception
   handlers and reads the bounded boot information. It checks copies of the
   [ACPI root descriptor](https://uefi.org/specs/ACPI/6.5_A/05_ACPI_Software_Programming_Model.html#root-system-description-pointer-rsdp-structure)
   for signature, length and checksums. It prefers a valid XSDT pointer, can report
   a legacy RSDT pointer and continues if neither is available. It never follows
   these physical pointers.
4. The initial 2 MiB executable window is split into 4 KiB pages. Code becomes
   read-only and executable. Constants become read-only and non-executable. Data
   and stack are writable and non-executable. The null page and one stack guard
   page are unmapped. All mappings are supervisor-only.
5. A single-CPU bitmap allocator hands out whole 4 KiB frames once. Firmware
   reservations override available RAM in any order. It excludes low memory,
   kernel and boot structures, modules and the reported framebuffer. The guest
   checks two allocations using distinct writes and reads, reports the result
   and halts with interrupts disabled.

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
The second builds a Multiboot2 ELF and temporary GRUB media in `build/` and runs
[QEMU](https://www.qemu.org/docs/master/system/invocation.html) with software CPU
emulation, no network and no host storage devices. UEFI uses a disposable copy of
the variable store. Only diagnostic and serial logs are retained by
[CI](../../.github/workflows/el-kernel-ci.yml).

| Virtual configuration | Expected observation |
| --- | --- |
| SeaBIOS, i440FX, 64 MiB | Legacy ACPI root, one reserved module, distinct frames |
| OVMF, Q35, 512 MiB | Extended ACPI root, more free frames, same kernel image |
| SeaBIOS, 128 MiB, write probe | Supervisor write to kernel code faults at the expected address |
| OVMF, 256 MiB, execution probe | Instruction fetch from data faults at the expected address |
| SeaBIOS, CPU without NX | Early rejection before entering C, recorded on QEMU debug port E9 |
| SeaBIOS, ACPI disabled, 96 MiB | No root descriptor, allocation still works |
| SeaBIOS, 4608 MiB | RAM above 4 GiB detected and excluded from early allocation |

The fault probes use separate test builds. A timeout, reboot, GRUB error,
incorrect page-fault address or error code, or missing guest result fails the run.

## Limits and next steps

- This assumes a trusted GRUB handoff and a readable physical information block.
  Parsing is capped at 1 MiB and 512 total memory regions including reservations.
  Early mappings include device holes. Only reported, usable RAM is allocated.
- One bootstrap CPU, no allocator reclamation, no usable memory above 4 GiB,
  no device drivers beyond early diagnostics and no interrupt-driven scheduling.
  The early fault handlers have no dedicated emergency stack.
- No userspace, Linux syscall ABI, binary compatibility, filesystem or desktop.
  Physical hardware and Secure Boot are untested.
- Next, establish a checked physical mapping API before reading ACPI tables,
  add separate fault stacks and interrupt handling, then build timer and
  scheduling tests. Keep the distribution on Linux throughout this work.
