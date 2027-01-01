"""Smoke-test the packaged launcher, including normal exit status."""
import os
from pathlib import Path
import selectors
import signal
import subprocess
import sys
import time

lab = Path(sys.argv[1]).resolve()
with subprocess.Popen(["sh", str(lab / "run-linux.sh")], stdin=subprocess.PIPE,
                      stdout=subprocess.PIPE, bufsize=0, start_new_session=True) as vm:
    try:
        with selectors.DefaultSelector() as sel:
            sel.register(vm.stdout, selectors.EVENT_READ)
            for line, expected in [(b"", b"el> "), (b"echo lab-ok\r", b"\nlab-ok\r\nel> "),
                                   (b"exit\r", b"Session ended.")]:
                if line:
                    vm.stdin.write(line)
                data = bytearray()
                deadline = time.monotonic() + 15
                while expected not in data:
                    if time.monotonic() > deadline or len(data) > 8192:
                        raise RuntimeError(data[-500:])
                    if sel.select(0.25):
                        part = vm.stdout.read(1024)
                        if not part:
                            raise RuntimeError(data[-500:])
                        data.extend(part)
        if vm.wait(timeout=5) != 0:
            raise RuntimeError("unexpected launcher exit")
        print("PASS standalone Linux launcher")
    finally:
        if vm.poll() is None:
            os.killpg(vm.pid, signal.SIGKILL)
            vm.wait()
