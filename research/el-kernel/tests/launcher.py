"""Exercise the actual launcher on isolated copies. Never package test notes."""
import os
from pathlib import Path
import selectors
import shutil
import signal
import subprocess
import sys
from tempfile import TemporaryDirectory
import time


def boot(lab, banner, commands):
    with subprocess.Popen(["sh", str(lab / "run-linux.sh")], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, bufsize=0, start_new_session=True) as vm:
        try:
            with selectors.DefaultSelector() as sel:
                sel.register(vm.stdout, selectors.EVENT_READ)
                for line, expected in [("", banner), *commands, ("exit", "Session ended.")]:
                    if line:
                        vm.stdin.write(line.encode() + b"\r")
                    data = bytearray()
                    marker = b"Session ended." if line == "exit" else b"el> "
                    deadline = time.monotonic() + 15
                    while marker not in data:
                        if time.monotonic() > deadline or len(data) > 8192:
                            raise RuntimeError(data[-500:])
                        if sel.select(0.25):
                            part = vm.stdout.read(1024)
                            if not part:
                                raise RuntimeError(data[-500:])
                            data.extend(part)
                    if expected.encode() not in data.replace(b"\r", b""):
                        raise RuntimeError((line, expected, data[-500:]))
                    print("PASS", line or "boot", expected, flush=True)
            if vm.wait(timeout=5) != 0:
                raise RuntimeError("unexpected launcher exit")
        finally:
            if vm.poll() is None:
                os.killpg(vm.pid, signal.SIGKILL)
                vm.wait()


with TemporaryDirectory() as tmp:
    lab = Path(tmp) / "EL Lab"
    shutil.copytree(Path(sys.argv[1]).resolve(), lab)
    disk = lab / "el-notes.img"
    ok = "persistent virtual disk"
    boot(lab, ok, [("echo lab-ok", "\nlab-ok\n"), ("write test First boot", "Saved to EL Notes"),
                   ("append test Second line", "Saved to EL Notes")])
    assert disk.stat().st_size == 1048576
    boot(lab, ok, [("cat test", "First boot\nSecond line"), ("cp test copy", "Copied"),
                   ("mv copy final", "Renamed"), ("cp test final", "already exists"),
                   ("rm test", "Removed")])
    boot(lab, ok, [("cat test", "File not found"), ("cat final", "First boot\nSecond line"),
                   ("write final Newest", "Saved to EL Notes")])
    boot(lab, ok, [("cat final", "\nNewest\n")])
    # Damage the newest payload only. The other bank must remain readable.
    raw = bytearray(disk.read_bytes())
    newest = max((1, 35), key=lambda i: int.from_bytes(raw[512*i+8:512*i+12], "little"))
    raw[(newest + 1) * 512 + 24] ^= 1
    disk.write_bytes(raw)
    boot(lab, "recovered one valid copy", [("cat final", "First boot\nSecond line"),
                                           ("write final Repaired", "Saved to EL Notes")])
    boot(lab, ok, [("cat final", "\nRepaired\n")])
    for bank in (1, 35):
        raw[bank * 512] = 0
    disk.write_bytes(raw)
    boot(lab, "Storage error", [("write bad change", "Changes blocked")])
    assert disk.read_bytes() == raw
    raw[:16] = bytes(16)
    disk.write_bytes(raw)
    boot(lab, "Storage error", [("write bad change", "Changes blocked")])
    assert disk.read_bytes() == raw
    print("PASS standalone launcher, persistence, recovery and write refusal")
