# EL Glass compositor lab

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
