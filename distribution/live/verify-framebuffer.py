"""Reject absent, malformed or blank QMP PPM screenshots; not a visual UX audit."""
from pathlib import Path
import sys

def verify(path):
    with Path(path).open("rb") as f:
        if f.readline().strip() != b"P6":
            raise ValueError("Expected binary PPM from QMP")
        line = f.readline()
        while line.startswith(b"#"):
            line = f.readline()
        width, height = map(int, line.split())
        if not (640 <= width <= 8192 and 480 <= height <= 8192):
            raise ValueError("Unexpected framebuffer dimensions")
        if f.readline().strip() != b"255":
            raise ValueError("Unexpected PPM depth")
        data = f.read()
    if len(data) != width * height * 3:
        raise ValueError("Incomplete framebuffer")
    colors = {data[i:i+3] for i in range(0, len(data), 3)}
    if len(colors) < 16:
        raise ValueError("Framebuffer appears blank or unrendered")
    print(f"Captured real QEMU framebuffer: {width}x{height}, {len(colors)} RGB colors")
if __name__ == "__main__":
    verify(sys.argv[1])
