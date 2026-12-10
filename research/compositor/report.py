"""Analyze native screencopies and GTK frame-clock samples from the lab."""
# SPDX-License-Identifier: Apache-2.0
import json
import math
import statistics
import sys
from pathlib import Path


def contrast(values):
    ordered = sorted(values)
    return ordered[len(ordered) * 9 // 10] - ordered[len(ordered) // 10]


def measure(folder, name):
    path = folder / f"{name}.ppm"
    if not path.exists():
        return {"status": "screencopy unavailable"}
    with path.open("rb") as frame:
        if frame.readline().strip() != b"P6":
            raise ValueError(f"{name}: expected a binary RGB screencopy")
        width, height = map(int, frame.readline().split())
        pixels = frame.read() if frame.readline().strip() == b"255" else b""
    if width < 440 or height < 340 or len(pixels) != width * height * 3:
        raise ValueError(f"{name}: invalid frame size or data")

    def shade(x, y):
        offset = (y * width + x) * 3
        return statistics.mean(pixels[offset:offset + 3])

    # The opaque marker proves the layer is present at its expected position.
    if not 145 <= shade(115, 115) <= 161:
        raise ValueError(f"{name}: foreground layer marker missing")
    outside = contrast([shade(x, 70) for x in range(148, 372)])
    inside = contrast([shade(x, 180) for x in range(148, 372)])
    if outside < 180:
        raise ValueError(f"{name}: stripe reference missing")
    result = {
        "status": "captured",
        "size": [width, height],
        "stripe_contrast": {"outside": outside, "inside": inside, "ratio": round(inside / outside, 4)},
    }
    log = (folder / f"{name}.frames.log").read_text(encoding="utf-8")
    for line in log.splitlines():
        if line.startswith("DUPLICATE_TIMESTAMPS "):
            duplicates = int(line.removeprefix("DUPLICATE_TIMESTAMPS "))
            if duplicates < 0:
                raise ValueError(f"{name}: invalid duplicate timestamp count")
            result["duplicate_clock_callbacks"] = duplicates
        if line.startswith("FRAME_CLOCK_ERROR "):
            raise ValueError(f"{name}: frame clock error")
        if line.startswith("FRAMES "):
            samples = sorted(json.loads(line.removeprefix("FRAMES ")))
            if len(samples) != 90 or any(not math.isfinite(x) or x <= 0 for x in samples):
                raise ValueError(f"{name}: invalid frame samples")
            result["frame_callback_ms"] = {
                "count": len(samples),
                "median": round(statistics.median(samples), 3),
                "p95": round(samples[math.ceil(len(samples) * .95) - 1], 3),
            }
            break
    return result


def main():
    folder = Path(sys.argv[1])
    results = {name: measure(folder, name) for name in ("sway", "wayfire-off", "wayfire-on")}
    result = "comparison unavailable"
    if all(case["status"] == "captured" for case in results.values()):
        control, normal, effect = (case["stripe_contrast"]["ratio"] for case in results.values())
        if not (0.40 <= control <= 0.70 and 0.40 <= normal <= 0.70):
            raise ValueError("Control scenes do not show the expected unblurred alpha blend")
        result = "contrast reduction observed" if effect <= normal * .70 else "contrast reduction not observed"
    report = json.dumps({"layer_shell_blur": result, "cases": results}, indent=2)
    (folder / "results.json").write_text(report + "\n", encoding="utf-8")
    print(report)
    if any(case["status"] != "captured" or "frame_callback_ms" not in case for case in results.values()):
        raise SystemExit("Compositor comparison is incomplete")


if __name__ == "__main__":
    main()
