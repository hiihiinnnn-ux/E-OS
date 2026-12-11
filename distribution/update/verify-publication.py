"""Validate signed-index contents after external fingerprint and signature verification."""
import gzip
import hashlib
import pathlib
import re
import sys
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

repo, old = map(pathlib.Path, sys.argv[1:])
def require(ok, message):
    if not ok:
        raise SystemExit(message)

def safe(base, name):
    require(not name.startswith("/") and ".." not in pathlib.PurePosixPath(name).parts, "unsafe path")
    p = base / name
    require(p.is_file() and not p.is_symlink(), f"missing {name}")
    return p

def digest(p):
    with p.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

release = (repo / "dists/genesis/Release").read_text()
for field, expected in [("Origin","EL-OS"),("Suite","genesis"),("Codename","genesis"),("Architectures","amd64"),("Components","main")]:
    require(re.search(rf"^{field}: {expected}$", release, re.M), f"invalid {field}")
expiry = re.search(r"^Valid-Until: (.+)$", release, re.M)
require(expiry is not None, "missing expiry")
remaining = (parsedate_to_datetime(expiry[1])-datetime.now(timezone.utc)).total_seconds()
require(0 < remaining <= 604800, "expired or overlong metadata")
hashes = re.search(r"^SHA256:\n((?: [^\n]+\n)+)", release, re.M)
require(hashes is not None, "missing SHA256 index")
index = set()
for line in hashes[1].splitlines():
    h, n, name = line.split()
    p = safe(repo / "dists/genesis", name)
    require(int(n) == p.stat().st_size and h == digest(p), f"bad signed index {name}")
    index.add(name)
require({"main/binary-amd64/Packages", "main/binary-amd64/Packages.gz"} <= index, "index missing")
packages = (repo / "dists/genesis/main/binary-amd64/Packages").read_bytes()
require(gzip.decompress((repo / "dists/genesis/main/binary-amd64/Packages.gz").read_bytes()) == packages, "compressed index mismatch")
versions = set()
allowed = {"el-os-archive-keyring.gpg","dists/genesis/Release","dists/genesis/InRelease","dists/genesis/Release.gpg","dists/genesis/main/binary-amd64/Packages","dists/genesis/main/binary-amd64/Packages.gz"}
for block in packages.decode().strip().split("\n\n"):
    fields = dict(line.split(": ", 1) for line in block.splitlines() if ": " in line and not line.startswith(" "))
    v = fields.get("Version", "")
    require(fields.get("Package") == "el-os-desktop" and fields.get("Architecture") == "amd64" and re.fullmatch(r"(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})", v), "foreign package")
    require(v not in versions, "duplicate version")
    versions.add(v)
    binary = f"el-os-desktop_{v}_amd64.deb"
    name = "pool/main/e/el-os-desktop/" + binary
    require(fields["Filename"] == name, "wrong filename")
    p = safe(repo, name)
    require(fields["SHA256"] == digest(p) and int(fields["Size"]) == p.stat().st_size, "package hash mismatch")
    manifest = safe(repo / "sources", f"SHA256SUMS-{v}")
    source_names = [f"el-os-source-{v}.tar.gz", f"SOURCE_COMMIT-{v}.txt"]
    require(re.fullmatch(r"[a-f0-9]{40}\n?", safe(repo / "sources", source_names[1]).read_text()), "invalid source revision")
    expected = {binary: digest(p)}
    for source in source_names:
        expected[source] = digest(safe(repo / "sources", source))
    actual = {}
    for line in manifest.read_text().splitlines():
        h, filename = line.split("  ", 1)
        require(filename not in actual, "duplicate checksum")
        actual[filename] = h
    require(actual == expected, "source or binary checksum mismatch")
    allowed.add(name)
    allowed.update(f"sources/{source}" for source in source_names + [manifest.name])
require(versions, "empty package index")
require({str(p.relative_to(repo)) for p in repo.rglob("*") if p.is_file()} == allowed, "unexpected files")
if old.exists():
    for p in old.rglob("*"):
        if p.is_file() and p.relative_to(old).parts[0] in ("pool", "sources"):
            require(digest(p) == digest(safe(repo, str(p.relative_to(old)))), "old immutable asset changed or missing")
    require(digest(old / "el-os-archive-keyring.gpg") == digest(repo / "el-os-archive-keyring.gpg"), "key rotation requires separate review")
print("EL_PUBLICATION_SNAPSHOT_PASS", ", ".join(sorted(versions)))
