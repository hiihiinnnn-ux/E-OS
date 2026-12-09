#!/usr/bin/env python3
"""Collect exact installed package/source identities and copyright notices for review."""
import csv
import hashlib
import pathlib
import sys
import zipfile

root = pathlib.Path(sys.argv[1]).resolve()
inventory = pathlib.Path(sys.argv[2])
out = pathlib.Path(sys.argv[3])
rows = list(csv.reader(inventory.open(), delimiter="\t"))
if not rows or any(len(row) != 5 or not all(row) for row in rows):
    raise SystemExit("Invalid or incomplete installed source inventory")
missing = []
with zipfile.ZipFile(out / "package-copyright-review.zip", "w", zipfile.ZIP_DEFLATED) as archive, \
     (out / "copyright-inventory.tsv").open("w") as report:
    report.write("binary_package\tbinary_version\tsource_package\tsource_version\tcopyright_sha256\n")
    for package, version, arch, source, source_version in rows:
        name = package.split(":")[0]
        candidate = (root / "usr/share/doc" / name / "copyright").resolve()
        if not candidate.is_relative_to(root) or not candidate.is_file():
            missing.append(package)
            digest = "MISSING"
        else:
            data = candidate.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            archive.writestr(package + "/copyright", data)
        report.write("\t".join([package, version, source, source_version, digest]) + "\n")
(out / "release-review-status.txt").write_text(
    f"Installed package records: {len(rows)}\nMissing/unresolved notices: {len(missing)}\n"
    + "\n".join(missing) + "\n"
    "DISTRIBUTION APPROVAL: NOT GRANTED BY THIS INVENTORY\n"
    "Review each license, exact corresponding-source availability, firmware terms, and notices before binary distribution.\n"
)
print(f"Collected {len(rows)} package records; {len(missing)} notices require investigation.")
