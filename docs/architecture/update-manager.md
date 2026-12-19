# EL Update Manager in Genesis 0.0.4

Open **EL Update Manager** from Start to check for published EL-OS images. The application reads the public GitHub Releases API. It accepts versioned Genesis tags and the historical E-OS tag with a versioned title. The parser checks the repository, published state, asset URLs, file sizes and dates. It orders valid records by numeric version and displays release notes as plain text.

An optional timer repeats the check every 30 minutes while the window is open. The UI reports rate limits, timeouts and the last successful check. The manager provides links for the ISO and SHA256SUMS. Verify the image separately using the [installation guide](../../distribution/INSTALLATION.md). The manager does not execute downloaded release assets.

## Debian packages

Review the APT simulation before opening the administrator terminal. On installed systems, a fixed root-owned helper requires authentication and an interactive confirmation. The helper refuses live sessions, unsupported root filesystems, removals and arbitrary arguments. The desktop does not infer success from opening a terminal.

## EL desktop packages

The ISO includes the EL public keyring. The production EL archive remains inactive. The [installed-update lab](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469587603) uses temporary signing keys and a local test archive on disposable guests. It checks package installation, the version after reboot and persistence of a user file. Production signing, archive hosting, enrollment and recovery are separate work. See the [release process](../../distribution/RELEASE.md).
