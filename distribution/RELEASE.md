# Genesis v0.0.2 release candidate

After PR #23 and Update Manager have merged and passed checks, create `release/genesis-v0.0.2` at the verified main revision. The workflow builds the installer ISO, checks the actual embedded update manager and version, verifies BIOS/UEFI live boots and two installed-disk boots per firmware, and creates a draft with ISO, checksums, project source and review evidence. Do not overwrite older releases. Public distribution requires the corresponding-source, firmware, installer and notices review. Project source alone is insufficient for upstream obligations. Signed in-place EL packages remain a separate milestone. No public publication is automated.

The owner requested the exact tag `E-OS` for Genesis 0.0.2. The release title is `E-OS Genesis v0.0.2`, and both the website and native update manager read the explicit numeric version from that title for this tag. Future releases should use unique versioned tags; never move `E-OS` or overwrite the v0.0.1 assets. The draft/publication gate remains unchanged until the upstream source and notices audit is complete.

## Genesis v0.0.3 candidate (pending)

Use a new immutable tag `v0.0.3-genesis` and the manual-only `genesis-v003-release.yml` workflow. After the public key is independently confirmed and merged, and all checks on the exact main commit pass, create the branch `release/genesis-v0.0.3` at that commit. Dispatch the workflow on that branch. It validates the embedded version and public key, builds an installer-enabled ISO, verifies checksums and BIOS/UEFI live and installed-disk boots, then creates a **draft prerelease only**. Never move E-OS or overwrite existing assets.

### Public distribution gate

- [ ] Review exact ISO package and installer/udeb inventories, including firmware and non-free components.
- [ ] Determine each applicable source and notice obligation; provide required corresponding source or a compliant offer where applicable, with exact versions and build changes. A project-only source tarball is not sufficient.
- [ ] Review actual license and copyright evidence, third-party notices, and redistribution permissions; record reviewer and exact source commit.
- [ ] Confirm the public release description, links, checksums and evidence match the exact binary; resolve the older 0.0.2 public/draft wording discrepancy with the owner.
- [ ] Obtain owner approval only after the review passes; keep the candidate draft otherwise.

Physical hardware, Secure Boot, dual boot, manual login and recovery are separate acceptance gates. Do not recommend destructive installation on a primary machine. No automated production signing, APT enrollment or public publishing.
