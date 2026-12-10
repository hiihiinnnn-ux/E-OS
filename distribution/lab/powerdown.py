"""Request ACPI shutdown over a private local QMP socket."""
import json
import socket
import sys

with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
    sock.settimeout(8)
    sock.connect(sys.argv[1])
    with sock.makefile("rwb") as stream:
        hello = json.loads(stream.readline())
        if "QMP" not in hello:
            raise RuntimeError("Not a QMP endpoint")
        for command in ("qmp_capabilities", "system_powerdown"):
            stream.write((json.dumps({"execute": command}) + "\n").encode())
            stream.flush()
            while True:
                line = stream.readline()
                if not line:
                    raise RuntimeError("QMP disconnected")
                reply = json.loads(line)
                if "event" in reply:
                    continue
                if "return" not in reply:
                    raise RuntimeError(str(reply))
                break
