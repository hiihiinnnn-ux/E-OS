# EL-I compositor lab

This Genesis experiment runs Debian 13 Sway and Wayfire on the same virtual display. The GTK3/GJS client maps a striped background and puts a translucent layer-shell surface over it. The window paints a flat monochrome tint. Any change in stripe contrast between the Wayfire runs comes from the compositor configuration. The EL-OS desktop continues to use its opaque Sway theme.

## Run in isolated Linux

Use an amd64 Linux VM or GitHub-hosted runner with Docker, QEMU, Node 24, Python 3, and e2fsprogs. The script assembles a temporary Debian guest from distribution packages. QEMU attaches its temporary system and evidence images, a virtual graphics adapter, and no network or physical devices. The compositors and GTK client run as an unprivileged guest user.

```sh
bash research/compositor/run-vm.sh
```

The evidence directory under `build/compositor-lab/` contains package versions, compositor and guest logs, native PPM screencopies and `results.json`. CI uploads that directory. The guest disk images are temporary and are outside the uploaded path.

## Comparison

| Case | Configuration |
| --- | --- |
| Sway | Unblurred alpha control |
| Wayfire off | Same GTK fixture, blur plugin omitted |
| Wayfire on | Wayfire blur plugin enabled with a matcher for the test layer namespace |

The report checks an opaque marker to verify layer placement and samples stripe contrast inside and outside the layer. It records a contrast reduction only when both controls resemble a plain alpha blend and the Wayfire overlay reduces normalized contrast by at least 30 percent relative to Wayfire's control. If a candidate cannot produce a screencopy, the report leaves the comparison unavailable and saves its log. A separate field reports the median and p95 of 90 GTK frame callback intervals after ten warm-up callbacks.

The software-rendered QEMU setup measures fixture compatibility and client callback timing. Hardware GPU cost, touchpad gestures, contrast with real wallpapers, AGS/Astal compatibility, GTK-backed desktop shell performance, and 60 Hz display acceptance require separate runs.

Wayfire is available with a packaged blur plugin in [Debian 13](https://packages.debian.org/trixie/amd64/wayfire/filelist). The [Wayfire 0.9 blur configuration](https://github.com/WayfireWM/wayfire/blob/v0.9.0/metadata/blur.xml) defaults to matching toplevels, so the lab explicitly targets the test surface's layer namespace.

## First VM result

Sway 1.10.1, Wayfire 0.9.0 and GJS 1.82.3 rendered the test layer at 800 × 600. Mesa reported llvmpipe for all three runs. The Wayfire logs record loading the packaged blur plugin for the blur-enabled run. [CI run](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48514552381) · [Evidence with screencopies](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/48514552381/artifacts/16388465487)

| Case | Inside / outside stripe contrast | Median callback | p95 callback |
| --- | ---: | ---: | ---: |
| Sway | 0.5488 | 33.307 ms | 62.576 ms |
| Wayfire off | 0.5488 | 14.684 ms | 18.860 ms |
| Wayfire on | 0.0884 | 96.977 ms | 116.045 ms |

Wayfire with blur reduced contrast inside the layer by about 84 percent relative to Wayfire without blur. This establishes layer-shell blur in the fixture and records its timing cost in one software-rendered VM run. The EL-OS session still uses opaque Sway surfaces.

Direct GTK3/GJS is the measured client. [AGS](https://aylur.github.io/ags/guide/install.html) and [Astal](https://aylur.github.io/astal/guide/installation) provide upstream source-build paths. Their build and runtime compatibility on the Debian guest remain open.

Frame timing uses distinct GDK frame-clock timestamps. Duplicate timestamp callbacks are counted and reported separately, not treated as zero-duration frames. The probe still requires ten warm-up intervals and 90 strictly positive samples. Backward or invalid timestamps, insufficient samples, or missing captures fail the lab. These are callback intervals, not measured display refresh rates.
