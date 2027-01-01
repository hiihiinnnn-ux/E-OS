"""Run the same GRUB image with virtual firmware only. No host disks or NICs."""
from pathlib import Path
import re
import shutil
import subprocess
import time

BUILD = Path("build")
LOGS = BUILD / "logs"
OVMF = Path("/usr/share/OVMF")
PASS = "ELK: PASS frame isolation"
FAULT = "ELK: write protection fault verified"
NX = "ELK: execute disable fault verified"
REJECT = "ELK: unsupported CPU"


def run(name, machine, ram, cpu, expected, *, uefi=False, acpi=True, uart=True):
    serial = LOGS / f"{name}.serial"
    debug = LOGS / f"{name}.debug"
    image = {FAULT: "wp.iso", NX: "nx.iso"}.get(expected, "kernel.iso")
    args = [
        "qemu-system-x86_64", "-machine", machine if acpi else machine + ",acpi=off",
        "-accel", "tcg",
        "-cpu", cpu, "-m", str(ram), "-smp", "1", "-nic", "none",
        "-display", "none", "-monitor", "none", "-no-reboot",
        "-serial", f"file:{serial}" if uart else "none", "-debugcon", f"file:{debug}",
        "-boot", "order=d", "-cdrom", str(BUILD / image),
    ]
    if uefi:
        variables = BUILD / f"{name}-vars.fd"
        shutil.copyfile(OVMF / "OVMF_VARS_4M.fd", variables)
        args.extend([
            "-drive", f"if=pflash,format=raw,readonly=on,file={OVMF / 'OVMF_CODE_4M.fd'}",
            "-drive", f"if=pflash,format=raw,file={variables}",
        ])

    print(f"{name}: {machine}, {cpu}, {ram} MiB, {image}", flush=True)
    serial.write_bytes(b"")
    debug.write_bytes(b"")
    with subprocess.Popen(args, stdin=subprocess.DEVNULL) as vm:
        try:
            deadline = time.monotonic() + 60
            while time.monotonic() < deadline:
                stream = serial.read_text(errors="replace")
                trace = debug.read_text(errors="replace")
                log = stream if uart else trace
                if "error:" in log or "WARNING: no console" in log:
                    raise RuntimeError(f"{name}: GRUB reported a boot problem")
                if "ELK: FAIL" in log or vm.poll() is not None:
                    raise RuntimeError(f"{name}: unexpected halt or failure")
                if expected == REJECT and REJECT in trace.splitlines():
                    if "ELK: x86_64" in log:
                        raise RuntimeError("unsupported CPU reached C")
                    return 0
                if expected != REJECT and expected in log.splitlines():
                    backend = "uart16550" if uart else "debugcon"
                    if f"ELK: console={backend}" not in log.splitlines():
                        raise RuntimeError(f"{name}: wrong early console")
                    bridge = 0x29c0 if machine == "q35" else 0x1237
                    if f"ELK: pci_host_vendor={0x8086} device={bridge}" not in log.splitlines():
                        raise RuntimeError(f"{name}: wrong PCI host bridge identity")
                    stats = re.search(
                        r"ELK: free_pages=(\d+) modules=1 high_ram=([01]) acpi_root=(\w+)\n",
                        log,
                    )
                    if not stats or "ELK: x86_64 Multiboot2" not in log:
                        raise RuntimeError(f"{name}: invalid boot report")
                    root = ("xsdt" if uefi else "rsdt") if acpi else "none"
                    if stats[3] != root:
                        raise RuntimeError(f"{name}: expected ACPI root {root}")
                    if bool(int(stats[2])) != (ram > 4096):
                        raise RuntimeError(f"{name}: unexpected high RAM report")
                    pages = int(stats[1])
                    if not ram * 128 < pages < min(ram, 4096) * 256:
                        raise RuntimeError(f"{name}: implausible memory count")
                    return pages
                time.sleep(0.1)
            raise TimeoutError(f"{name}: missing {expected}")
        finally:
            if vm.poll() is None:
                vm.terminate()
                try:
                    vm.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    vm.kill()
                    vm.wait()
            for path in (serial, debug):
                print(path.read_text(errors="replace")[-1500:], flush=True)


if __name__ == "__main__":
    LOGS.mkdir(parents=True, exist_ok=True)
    small = run("bios-pc", "pc", 64, "qemu64", PASS)
    fallback = run("bios-no-uart", "pc", 64, "qemu64", PASS, uart=False)
    if fallback != small:
        raise RuntimeError("unexpected frame count without COM1")
    large = run("uefi-q35", "q35", 512, "max", PASS, uefi=True)
    if large <= small:
        raise RuntimeError("additional RAM not detected")
    run("bios-write-protect", "pc", 128, "qemu64", FAULT)
    run("uefi-execute-disable", "q35", 256, "qemu64", NX, uefi=True)
    run("bios-no-nx", "pc", 64, "qemu64,-nx", REJECT)
    run("bios-no-acpi", "pc", 96, "qemu64", PASS, acpi=False)
    run("bios-high-ram", "pc", 4608, "qemu64", PASS)
    print("EL Kernel: all boot checks passed")
