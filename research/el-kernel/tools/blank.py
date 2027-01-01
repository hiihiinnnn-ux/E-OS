"""Create a new empty 1 MiB EL notes volume. Never replace user data."""
from pathlib import Path
import struct
import sys
import zlib

data = bytearray(2048 * 512)
magic = b"EL-NOTES-LAB-v1\n"
data[:len(magic)] = magic
for bank in (1, 35):
    header = b"ELNOTE01" + struct.pack("<I", 1)
    crc = zlib.crc32(header + bytes(33 * 512))
    data[bank * 512:bank * 512 + 16] = header + struct.pack("<I", crc)
with Path(sys.argv[1]).open("xb") as out:
    out.write(data)
