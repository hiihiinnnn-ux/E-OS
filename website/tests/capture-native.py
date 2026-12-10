"""Capture native app interactions in a read-only EL-OS ISO guest."""
# SPDX-License-Identifier: Apache-2.0
import csv
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time

from PIL import Image

GUEST_ADDRESS = "10.0.2.100:8080"
PAGES = {
    "/welcome": ("Welcome", "Local test page", "Served by the isolated QEMU test fixture."),
    "/reference": ("Reference", "Second tab", "A separate local page for the tab switching check."),
}


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in PAGES:
            self.send_error(404)
            return
        title, heading, copy = PAGES[self.path]
        page = f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>{title}</title>
<style>body{{background:#171717;color:#ededed;font:24px sans-serif;margin:0;padding:100px 12vw}}
small{{color:#b8b8b8}} h1{{font-size:52px}} p{{line-height:1.5}}</style>
<small>EL-OS · ISOLATED BROWSER CHECK</small><h1>{heading}</h1><p>{copy}</p></html>""".encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.end_headers()
        self.wfile.write(page)

    def log_message(self, fmt, *args):
        self.server.request_log.write(fmt % args + "\n")
        self.server.request_log.flush()


class Qmp:
    def __init__(self, sock):
        self.sock = sock
        self.stream = sock.makefile("rwb")
        json.loads(self.stream.readline())
        self.call("qmp_capabilities")

    def call(self, method, **arguments):
        self.stream.write(json.dumps({"execute": method, "arguments": arguments}).encode() + b"\n")
        self.stream.flush()
        while line := self.stream.readline():
            message = json.loads(line)
            if "return" in message:
                return message["return"]
            if "error" in message:
                raise RuntimeError(f"{method}: {message['error']}")
        raise RuntimeError("QEMU closed QMP")

    def key(self, *codes, hold=60):
        self.call("send-key", keys=[{"type": "qcode", "data": code} for code in codes], **{"hold-time": hold})
        time.sleep((hold + 25) / 1000)

    def type(self, value):
        punctuation = {" ": "spc", ".": "dot", "/": "slash", ";": "semicolon"}
        for char in value:
            if char == ":":
                self.key("shift", "semicolon", hold=20)
            elif char in punctuation:
                self.key(punctuation[char], hold=20)
            elif re.fullmatch("[a-z0-9]", char):
                self.key(char, hold=20)
            else:
                raise ValueError("Unsupported QEMU keystroke")

    def click(self, x, y, width, height):
        def event(kind, **data):
            return {"type": kind, "data": data}

        self.call("input-send-event", events=[
            event("abs", axis="x", value=round(x * 32767 / (width - 1))),
            event("abs", axis="y", value=round(y * 32767 / (height - 1))),
        ])
        time.sleep(.15)
        self.call("input-send-event", events=[event("btn", down=True, button="left")])
        self.call("input-send-event", events=[event("btn", down=False, button="left")])
        time.sleep(.25)


class Capture:
    def __init__(self, qmp, out):
        self.qmp = qmp
        self.out = out
        self.probe = out / "latest.ppm"
        self.records = []

    def frame(self, pattern, name=None, timeout=40):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            self.qmp.call("screendump", filename=str(self.probe))
            result = subprocess.run(["tesseract", str(self.probe), "stdout", "--psm", "11", "tsv"],
                                    check=True, capture_output=True, text=True, timeout=12)
            words = list(csv.DictReader(io.StringIO(result.stdout), delimiter="\t"))
            screen_text = " ".join(row["text"] for row in words if row["text"])
            if re.search(pattern, screen_text, re.I):
                with Image.open(self.probe) as screenshot:
                    size = screenshot.size
                    if name:
                        output = self.out / f"{name}.png"
                        screenshot.save(output)
                        self.records.append({"file": output.name, "width": size[0], "height": size[1],
                                             "sha256": hashlib.sha256(output.read_bytes()).hexdigest(),
                                             "verifiedText": pattern})
                return words, size
            time.sleep(.6)
        raise RuntimeError(f"Could not verify screenshot text {pattern!r}. Last OCR: {screen_text}")

    def click_word(self, label, capture, *, min_y=0, max_y=10000, offset_x=0):
        words, size = capture
        for row in words:
            if row["text"].casefold() == label.casefold() and min_y <= int(row["top"]) < max_y:
                x = int(row["left"]) + int(row["width"]) // 2 + offset_x
                y = int(row["top"]) + int(row["height"]) // 2
                self.qmp.click(x, y, *size)
                return
        raise RuntimeError(f"Could not locate native control {label!r}")

    def navigate(self, capture, path):
        self.click_word("Go", capture, max_y=150, offset_x=-150)
        self.qmp.key("ctrl", "a")
        self.qmp.type(f"http://{GUEST_ADDRESS}{path}")
        self.qmp.key("ret")

    def run(self):
        self.click_word("Browser", self.frame(r"EL.OS.*Browser"), min_y=550)
        browser = self.frame(r"Use the address bar|Private preview", "browser-open")
        self.navigate(browser, "/welcome")
        first = self.frame(r"Local test page", "browser-page")
        self.click_word("Tab", first, max_y=110)
        second = self.frame(r"Use the address bar|Private preview")
        self.navigate(second, "/reference")
        tabs = self.frame(r"Second tab", "browser-tabs")
        self.click_word("Welcome", tabs, max_y=150)
        self.frame(r"Local test page", "browser-switch")

        self.qmp.key("meta_l", "shift", "q", hold=120)
        self.qmp.key("meta_l", "ret", hold=120)
        self.frame(r"el\s*@|bash", "terminal-open")
        self.qmp.type("elctl system.version; elctl system.snapshot; pwd; ls /opt/el-os")
        self.qmp.key("ret")
        self.frame(r"cpuOnline.*memoryTotalBytes.*home/el", "terminal-commands")


def main(iso, out, revision):
    iso = Path(iso).resolve(strict=True)
    out = Path(out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    serial = out / "guest.log"
    with tempfile.TemporaryDirectory() as tmp, (out / "http.log").open("w") as http_log, \
            (out / "qemu.log").open("wb") as qemu_log:
        address = str(Path(tmp, "qmp.sock"))
        with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
            server.request_log = http_log
            serving = threading.Thread(target=server.serve_forever, daemon=True)
            serving.start()
            args = [
                "qemu-system-x86_64", "-machine", "pc,accel=tcg", "-cpu", "max", "-m", "4096", "-smp", "2",
                "-boot", "order=d", "-cdrom", str(iso), "-display", "none", "-vga", "virtio",
                "-usb", "-device", "usb-tablet", "-serial", f"file:{serial}", "-monitor", "none", "-no-reboot",
                "-nic", f"user,restrict=on,ipv6=off,guestfwd=tcp:{GUEST_ADDRESS}-cmd:/usr/bin/nc 127.0.0.1 {server.server_port}",
                "-qmp", f"unix:{address},server=on,wait=off",
            ]
            with subprocess.Popen(args, stdout=qemu_log, stderr=subprocess.STDOUT) as vm:
                try:
                    for _ in range(420):
                        if vm.poll() is not None:
                            raise RuntimeError("QEMU exited before the live session")
                        if serial.exists() and "EL_OS_NORMAL_PREVIEW_PASS" in serial.read_text(errors="replace"):
                            break
                        time.sleep(1)
                    else:
                        raise RuntimeError("Normal live session did not reach its boot marker")
                    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as connection:
                        connection.settimeout(20)
                        connection.connect(address)
                        capture = Capture(Qmp(connection), out)
                        capture.run()
                        capture.probe.unlink()
                        (out / "manifest.json").write_text(
                            json.dumps({"sourceRevision": revision, "frames": capture.records}, indent=2) + "\n",
                            encoding="utf-8",
                        )
                finally:
                    vm.terminate()
                    try:
                        vm.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        vm.kill()
                    server.shutdown()


if __name__ == "__main__":
    main(*sys.argv[1:])
