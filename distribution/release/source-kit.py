"""Match the installed system, installer and ISO packages against authenticated Debian source indexes."""
import csv, re, pathlib, subprocess, sys, collections, hashlib, concurrent.futures, tarfile, json, time
from pathlib import Path
from urllib.parse import quote

def records(path):
    record={}
    key=""
    for line in path.open(errors="replace"):
        if line.strip()=="":
            if record: yield record
            record={}
        elif line[0].isspace():
            if key=="Checksums-Sha256": record[key]+=line
        elif ": " in line or line.rstrip().endswith(":"):
            key,_,value=line.partition(":")
            record[key]=value.strip()
    if record: yield record

def resolve():
    required=set()
    inv=Path("inventory")
    for _,_,_,s,v in csv.reader((inv/"package-source-inventory.tsv").open(),delimiter="\t"):
        required.add((s,v))
    def package(p,v,src):
        if p.startswith('linux-image-') or (p.endswith('-amd64-di') and '6.12.' in p):
            required.add(('linux',v))
            if p.endswith('-amd64-di'): return
        if p=='debian-installer': v=re.sub('^cdrom-(gtk|isolinux)-','',v)
        fields=src.split()
        required.add((fields[0] if fields else p,fields[1].strip("()") if len(fields)>1 else re.sub(r"\+b[0-9]+$","",v)))
    for row in csv.reader((inv/"pool-inventory.tsv").open(),delimiter="\t"):
        package(*row)
    for row in records(inv/"installer-inventory.txt"):
        if 'Version' in row: package(row["Package"],row["Version"],row.get("Source",""))
    assert len(required)>200
    archive={}
    aliases={}
    for index in Path("lists").glob("*_Sources"):
        url="https://deb.debian.org/"+("debian-security" if "debian-security" in index.name else "debian")
        for r in records(index):
            src=r['Package'],r['Version']
            if not r.get('Checksums-Sha256'):continue
            archive[src]=(url,r["Directory"],r["Checksums-Sha256"])
            for pkg in r.get("Binary","").split(", "):
                aliases[pkg,src[1]]=src
    assert len(archive)>20000, "No signed source indexes"
    for name in ("syslinux","grub2","grub2-signed","debian-installer","live-build","shim","memtest86+","shim-signed","debian-cd","isolinux","busybox"):
        required.update(k for k in archive if k[0]==name)
    files={};missing=[]
    for key in sorted(required):
        src=key if key in archive else aliases.get(key)
        if src not in archive:
            missing.append(key)
            continue
        url,directory,checks=archive[src]
        for line in checks.splitlines():
            if not line.strip():continue
            sha,size,name=line.split()
            dest=directory+"/"+name
            assert re.fullmatch("[0-9a-f]{64}",sha) and directory.startswith("pool/") and ".." not in Path(dest).parts
            if dest in files:assert files[dest][0]==sha
            files[dest]=[sha,int(size),url+"/"+quote(dest,safe="/+~._-")]
    print("Required:",len(required),"files:",len(files),"bytes:",sum(x[1] for x in files.values()),"unresolved:",missing,flush=True)
    Path('Debian-sources.json').write_text(json.dumps(files,indent=1))
    Path('missing.json').write_text(json.dumps(missing))
    if missing:sys.exit("Missing exact Debian source versions")

def download(item):
    rel,(sha,size,url)=item
    p=Path("sources")/rel
    p.parent.mkdir(parents=True,exist_ok=True)
    for retry in range(4):
        if retry >= 2 and url.startswith("https://deb.debian.org/debian-security/"):
            url=url.replace("https://deb.debian.org/debian-security/", "https://security.debian.org/debian-security/")
        status=subprocess.run(["curl","--fail","--silent","--show-error","--location","--proto","=https","--connect-timeout","20","--max-time","300","-o",str(p),url])
        if status.returncode==0 and p.stat().st_size==size:
            with p.open("rb") as f:
                if hashlib.file_digest(f,"sha256").hexdigest()==sha:return
        time.sleep(3*(retry+1))
    raise ValueError("Download or digest failed: "+url)

def collect():
    files=json.loads(Path('Debian-sources.json').read_text())
    assert files and not json.loads(Path("missing.json").read_text())
    # Keep vendor firmware metadata in the index. Do not add unrelated proprietary drivers.
    files={path:row for path,row in files.items() if '/main/' in path or '.debian.tar.' in path or '/zd1211-firmware/' in path or '/dahdi-firmware/' in path}
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        for i,_ in enumerate(pool.map(download,files.items())):
            if i%200==0:print(i,"verified",flush=True)
    total=0;batch=1;tar=None
    for rel,(_,size,_) in sorted(files.items()):
        if tar is None or total+size>600000000:
            if tar:tar.close()
            tar=tarfile.open(f"Debian-source-{batch:02d}.tar","w")
            batch+=1;total=0
        meta=tarfile.TarInfo(name=rel)
        meta.size=size
        meta.mode=0o644
        with (Path("sources")/rel).open("rb") as stream:
            tar.addfile(meta,stream)
        total+=size
        (Path("sources")/rel).unlink()
    tar.close()

if __name__=="__main__":
    if sys.argv[1]=="index":resolve()
    elif sys.argv[1]=="download":collect()
