# EL-OS official site

Vercel serves the static website directory at https://e-os.space. The hero and download panel promote the first official Genesis release. Keep the HTML fallback, release snapshot and tests in sync. The live feed accepts published GitHub release assets at exact repository URLs. Pre-releases can appear in the timeline but cannot displace an official ISO.

The desktop image is the original QEMU framebuffer from 7951919, run 50469587545. The historic Settings framebuffer remains in captures/settings.png (run 50469587578). The showcased captures/settings-contrast.png is the unaltered native GTK development preview from contrast-check run 50816342038, artifact 17444820515 (fe0f941); it is not a capture of the released ISO. The EL Terminal capture is the unaltered native PTY test screenshot from run 50378735302, artifact 17263870425. Its paths and host prompt belong to the CI fixture. The website transitions are presentation effects.

Run `node --test website/tests/release-feed.test.mjs` from the repository root.

The separate `install.html` walkthrough uses original animated CSS diagrams, the existing real QEMU/terminal captures, and a progressive-enhanced seven-step player. It is pinned to Genesis 0.0.4 and distinguishes the isolated VM installation from an optional physical live USB trial. The visuals are not screenshots of the installer. Motion can be paused or reduced; all instructions remain readable without JavaScript. The website CI checks every step at mobile and desktop widths.
