"""Capture QEMU's actual VGA framebuffer and status for boot debugging."""
import json
import socket
import sys

def main():
    endpoint, screenshot = sys.argv[1:]
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.settimeout(5)
        sock.connect(endpoint)
        with sock.makefile("rwb") as stream:
            print(stream.readline().decode().strip())
            def command(name, arguments=None):
                message = {"execute": name}
                if arguments is not None:
                    message["arguments"] = arguments
                stream.write((json.dumps(message) + "\n").encode())
                stream.flush()
                while True:
                    line = stream.readline()
                    if not line:
                        raise RuntimeError("QMP disconnected")
                    response = json.loads(line)
                    if "event" not in response:
                        print(json.dumps(response))
                        if "error" in response:
                            raise RuntimeError(response["error"])
                        return response
            command("qmp_capabilities")
            command("query-status")
            command("screendump", {"filename": screenshot})
if __name__ == "__main__":
    main()
