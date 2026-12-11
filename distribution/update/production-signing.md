# Owner production trust anchor

Public key supplied by the project owner on 2026-12-11. RSA 4096, signing-capable, fingerprint `824546F1AD3F6D0106024303777EE48B5F711E21`, SHA-256 `586aace8711e24c7de55fcad914fc6b4c78f88a6f9abe3151f4d52be8fdf0810`. Confirm fingerprint independently with the owner before merging or enabling enrollment. The file contains no secret key packets.

The key is installed in new images and project packages under /usr/share/keyrings. It grants trust only when explicitly selected with Signed-By; it is not added to the global trusted keyring. The sources configuration remains inactive until an actual signed archive is deployed and verified. Old 0.0.2 media do not magically acquire the key.

The owner signs reviewed, exact final merged packages on their own device. Existing offline signing tools expect a Linux GPG keyring. A Windows Gpg4win owner may sign the prepared Release file locally using gpg.exe; do not export the secret key into CI or chat. Final package preparation must wait for the combined reviewed source including the developer-tools PR. Publish signatures, public key, hashes, source and binaries only. Do not sign disposable CI artifacts as if they were a production release.

Production archive expiry is seven days per signed Release; refresh before expiry. Key rotation/revocation requires a separate reviewed migration. No channel is activated by this commit.
