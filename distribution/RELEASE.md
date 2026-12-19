# Genesis releases

[Genesis 0.0.4](https://github.com/hiihiinnnn-ux/E-OS/releases/tag/v0.0.4-genesis) is the first official EL-OS release. The tag identifies commit `7951919d9f4104ec22a8f1bbf5d80ede7bda8b7f`. The [public verification](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50498019405) checked the Latest release, downloaded the public ISO, compared its SHA-256 and read the release feed with the Update Manager parser. The [build](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469583283) used the installer-enabled image for both firmware modes and their installed-disk tests.

## Which file do I need?

For a live session or installation, download **EL-OS-Genesis-amd64.iso** and **SHA256SUMS**. Follow the [installation guide](INSTALLATION.md). The other files support inspection or rebuilding.

| Asset | Contents |
| --- | --- |
| EL-OS-project-source.tar.gz | EL desktop, runtime, native utilities, configuration and build scripts at the release commit |
| Genesis-review-evidence.zip | Image inventory, notices, boot logs, QEMU captures and installed-disk evidence |
| Debian-sources.json | Source archive paths, byte sizes, SHA-256 values and upstream URLs, including vendor firmware references |
| Debian-source-*.tar | Independent source archives. Extract each into the same empty directory to reconstruct the included source tree. |
| Codex-0.179.0-source.tar.gz | Source archive for the bundled Codex CLI |
| Source-SHA256SUMS | Checksums for the Debian archives, source index and Codex source |

The [source review](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469613695) uses the installed package inventory, installer components and ISO pool. Both installer and live kernel versions are covered. Some vendor firmware has separate redistribution terms. Consult the [third-party notices](../THIRD_PARTY_NOTICES.md), firmware notices, installed copyright files and upstream links when redistributing. Inventory generation alone does not establish redistribution permission.

## Release process

1. Use an unused version and immutable source revision. Keep previous tags intact. The public builds `v0.0.1-genesis`, `E-OS` (0.0.2) and `v0.0.3-genesis` remain historical prereleases.
2. Verify the release configuration, bundled tools, update keyring, native tests, ISO contents and manifest. Boot that image under BIOS and UEFI. Install on separate disposable disks and boot twice without the ISO. Check the logs for graphics failures.
3. Review the exact package and installer inventories, upstream terms, notices and corresponding sources. Review all public release notes and attachments before publishing. Obtain owner authorization for distribution.
4. Verify the tag, public flags, asset sizes and digests. Download the publicly served image and verify its SHA-256 again. Refresh the website snapshot from the public record and check the installed Update Manager parser against it.

Publishing an ISO leaves the production EL APT archive and client enrollment unchanged. The physical hardware and recovery checks in the [roadmap](../ROADMAP.md) remain open.
