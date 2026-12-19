# EL-OS official site

Vercel serves the static website directory at https://e-os.space. The hero and download panel promote the first official Genesis release. Keep the HTML fallback, release snapshot and tests in sync. The live feed accepts published GitHub release assets at exact repository URLs. Pre-releases can appear in the timeline but cannot displace an official ISO.

The desktop and Settings images are original QEMU framebuffers from 7951919, runs 50469587545 and 50469587578. The EL Terminal capture is the unaltered native PTY test screenshot from run 50378735302, artifact 17263870425. Its paths and host prompt belong to the CI fixture. The website transitions are presentation effects.

Run `node --test website/tests/release-feed.test.mjs` from the repository root.
