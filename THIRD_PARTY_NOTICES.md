# Third-party licensing
Original independently authored EL-OS code is Apache-2.0 unless otherwise marked. Linux is GPL-2.0-only; Debian packages and other dependencies retain their own licenses. Do not relicense upstream code. Before distributing any image, generate a package inventory and license notices, verify source-code obligations and provide corresponding source where required. No proprietary EL AI or EL Engine server code, credentials or third-party artwork is included in this repository. The UI references are inspiration, not assets or code to copy.

WebKitGTK, NetworkManager, BlueZ, PipeWire, WirePlumber, other system tools and non-free-firmware packages retain upstream licenses. Internal build now includes selected device firmware; audit each package's redistribution terms and corresponding-source obligations before distributing any ISO. Firmware inclusion is not an assertion of physical device support. No proprietary NVIDIA driver is bundled.

The native intelligence clients use Debian's libsoup 3 introspection library and GLib networking TLS backend under their upstream licenses. The image inventory records the installed package versions and corresponding source package names.

The normal preview builder emits package-source-inventory.tsv, copyright-inventory.tsv, package-copyright-review.zip and release-review-status.txt from the installed SquashFS for review. The source names and versions are not corresponding source archives. A successful inventory is not a redistribution approval. No public binary upload is enabled.

Installer-enabled ISO contains additional Debian Installer binaries/udebs and package pool contents; those require separate source/license review, beyond the installed package inventory. No binary upload enabled.
