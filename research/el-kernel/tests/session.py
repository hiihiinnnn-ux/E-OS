"""Drive a real serial conversation on each boot path, with no host disks."""
from pathlib import Path
import re
import selectors
import shutil
import subprocess
import time

BUILD = Path("build")
OVMF = Path("/usr/share/OVMF")


def run(mode):
    args = ["qemu-system-x86_64", "-machine", "q35" if mode == "uefi" else "pc",
            "-accel", "tcg", "-cpu", "qemu64", "-m", "128", "-smp", "1",
            "-nic", "none", "-monitor", "none", "-display", "none",
            "-serial", "stdio", "-no-reboot"]
    if mode == "direct":
        args += ["-kernel", str(BUILD / "el-kernel.elf"),
                 "-device", "isa-debug-exit,iobase=0xf4,iosize=0x04"]
    else:
        args += ["-boot", "order=d", "-cdrom", str(BUILD / "kernel.iso")]
    if mode == "uefi":
        var = BUILD / "session-vars.fd"
        shutil.copyfile(OVMF / "OVMF_VARS_4M.fd", var)
        args += ["-drive", f"if=pflash,format=raw,readonly=on,file={OVMF / 'OVMF_CODE_4M.fd'}",
                 "-drive", f"if=pflash,format=raw,file={var}"]
    log = bytearray()
    print("Serial session:", mode, flush=True)
    with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          bufsize=0) as vm, selectors.DefaultSelector() as sel:
        sel.register(vm.stdout, selectors.EVENT_READ)

        def until(marker=b"el> ", timeout=6):
            start = len(log)
            end = time.monotonic() + timeout
            while time.monotonic() < end:
                if not sel.select(0.2):
                    continue
                data = vm.stdout.read(4096)
                if not data:
                    raise RuntimeError("unexpected end of guest output")
                log.extend(data)
                if len(log) > 65536 or b"ELK: FAIL" in log:
                    raise RuntimeError("guest failure")
                if marker in log[start:]:
                    return bytes(log[start:]).replace(b"\r", b"")
            raise TimeoutError(f"{mode}: missing {marker!r}")

        def command(line, expected):
            vm.stdin.write(line + b"\r")
            reply = until()
            if expected not in reply:
                raise RuntimeError(f"{line!r} missing {expected!r}")
            return reply

        try:
            if b"PASS frame isolation" not in until(timeout=40):
                raise RuntimeError("missing isolation result")
            command(b"help", b"cp FROM TO")
            command(b"mem", b"KiB available")
            command(b"pci", b"8086:29c0" if mode == "uefi" else b"8086:1237")
            command(b"write hello Hello EL", b"Saved in RAM")
            command(b"append hello Second line", b"Saved in RAM")
            command(b"cat hellx\x7fo", b"Hello EL\nSecond line\n")
            command(b"ls", b"1/16 RAM files")
            command(b"rm hello", b"Removed")
            command(b"cat hello", b"File not found")
            command(b"missing", b"Unknown command")

            def ticks():
                return int(re.search(rb"(\d+) ticks", command(b"uptime", b"ticks"))[1])

            first = ticks()
            time.sleep(0.25)
            if ticks() <= first:
                raise RuntimeError("timer stalled")
            vm.stdin.write(b"exit\r")
            until(b"Session ended. RAM files discarded.")
            if mode == "direct" and vm.wait(timeout=5) != 33:
                raise RuntimeError("wrong QEMU exit status")
            print("PASS serial interaction", mode, flush=True)
        finally:
            if vm.poll() is None:
                vm.kill()
                vm.wait()
            (BUILD / "logs").mkdir(exist_ok=True)
            (BUILD / "logs" / f"session-{mode}.serial").write_bytes(log)
            print(log[-1800:].decode(errors="replace"), flush=True)


if __name__ == "__main__":
    for kind in ("direct", "bios", "uefi"):
        run(kind)
