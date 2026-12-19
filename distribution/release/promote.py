"""One-shot release of one exact, verified owner build."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time

repo='hiihiinnnn-ux/E-OS'
tag='v0.0.4-genesis'
source='7951919d9f4104ec22a8f1bbf5d80ede7bda8b7f'
build=50469583283
iso='EL-OS-Genesis-amd64.iso'
base='https://github.com/'+repo+'/releases/'
notes="""

### Source and notices

The EL-OS project archive contains the build scripts and the native desktop. The Debian-source tar files are independent archives. Extract all of them into the same directory to reconstruct the Debian main source tree. Debian-sources.json records the package archive paths, sizes, SHA-256 digests and upstream origins, including separate firmware references. The installer and package inventories and installed copyright notices are in Genesis-review-evidence.zip. The image also carries third-party notices under /usr/share/doc. Device firmware is distributed under its respective vendor terms. Preserve its notices and use it only on supported hardware. The source archives include Debian main and security updates, both Linux kernel versions, firmware packaging and selected firmware sources. Proprietary vendor originals are listed separately by upstream URL in the index. Codex is packaged separately under /opt/codex with its own LICENSE and NOTICE.

[Release build](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469583283) · [Terminal verification](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/50469587578) · [OpenAI Codex source](https://github.com/openai/codex/tree/rust-v0.179.0)
"""

def api(endpoint,body=None):
    cmd=['gh','api','repos/'+repo+'/'+endpoint]
    if body is not None:
        cmd+=['--method','PATCH','--input','-']
    return json.loads(subprocess.check_output(cmd,input=json.dumps(body).encode() if body is not None else None))

def sha(f):
    with f.open('rb') as fp:
        return 'sha256:'+hashlib.file_digest(fp,'sha256').hexdigest()

def require(ok,reason):
    if not ok:raise RuntimeError(reason)

def inspect():
    workflow=api('actions/runs/'+str(build))
    require(workflow['head_sha']==source and workflow['conclusion']=='success','Build did not succeed at expected revision')
    pr=api('pulls/43')
    require(pr['head']['sha']==source and pr['merged'] and pr['base']['ref']=='main','Expected reviewed commit on main')
    d=next(r for r in api('releases') if r['tag_name']==tag)
    require((d['target_commitish']==source or (not d['draft'] and api('commits/'+tag)['sha']==source)) and not d['prerelease'],'Wrong release source or channel')
    files={a['name']:a for a in d['assets']}
    expected=Path('inventory/SHA256SUMS').read_text().split()
    require(expected[1]==iso and files[iso]['digest']=='sha256:'+expected[0],'ISO hash mismatch')
    require(files['SHA256SUMS']['digest']==sha(Path('inventory/SHA256SUMS')),'Manifest mismatch')
    for name in [iso,'SHA256SUMS','EL-OS-project-source.tar.gz','Genesis-review-evidence.zip']:
        require(files[name]['state']=='uploaded' and files[name]['size']>0,'Bad '+name)
    print('Matched ISO and release',d['id'],files[iso]['size'],expected[0],flush=True)
    return d,files

def publish():
    d,files=inspect()
    extras=sorted(Path('.').glob('Debian-source-*.tar'))+[Path('Debian-sources.json'),Path('Source-SHA256SUMS'),Path('Codex-0.179.0-source.tar.gz')]
    require(len(extras)>3 and not json.loads(Path('missing.json').read_text()),'Source kit incomplete')
    digests={p.name:sha(p) for p in extras}
    for path in extras:
        if path.name in files:
            require(files[path.name]['digest']==digests[path.name],'Existing asset differs')
            continue
        require(d['draft'] and 0<path.stat().st_size<2**31,'Unsafe asset')
        print('Uploading',path.name,path.stat().st_size,flush=True)
        for attempt in range(3):
            result=subprocess.run(['gh','release','upload',tag,str(path),'--repo',repo])
            if result.returncode == 0:break
            time.sleep(5)
            remote={x['name']:x for x in api('releases/'+str(d['id']))['assets']}
            if path.name in remote:
                require(remote[path.name]['digest']==digests[path.name],'Mismatched partial upload')
                break
        else:raise RuntimeError('Upload failed: '+str(path))
    d,files=inspect()
    for name,digest in digests.items():
        require(files[name]['digest']==digest and files[name]['state']=='uploaded','Asset integrity: '+name)
    if d['draft']:
        verified='\n\n**ISO SHA-256**\n\n`'+files[iso]['digest'][7:]+'`'
        payload={'draft':False,'prerelease':False,'make_latest':'true','body':d['body'].rstrip()+verified+notes}
        d=api('releases/'+str(d['id']),payload)
    require(not d['draft'] and not d['prerelease'] and d['html_url']==base+'tag/'+tag,'Expected official release')
    require(api('releases/latest')['tag_name']==tag,'Wrong Latest tag')
    require(api('commits/'+tag)['sha']==source,'Tag mismatch')
    for attempt in range(6):
        result=subprocess.run(['curl','-fsSL','--proto','=https','--retry','2','https://api.github.com/repos/'+repo+'/releases/latest'],capture_output=True)
        if result.returncode==0 and json.loads(result.stdout)['tag_name']==tag:break
        time.sleep(10)
    else:raise RuntimeError('Public API latest not confirmed')
    public=json.loads(result.stdout)
    require(not public['draft'] and not public['prerelease'],'Not public')
    require(public['id']==d['id'] and public['tag_name']==tag,'Wrong record')
    for name in [iso,'SHA256SUMS']:
        url=next(a['browser_download_url'] for a in public['assets'] if a['name']==name)
        require(url==base+'download/'+tag+'/'+name,'Wrong public URL')
        subprocess.run(['curl','-fsSL','--proto','=https','--retry','3','-o','public-'+name,url],check=True)
        require(sha(Path('public-'+name))==files[name]['digest'],'Public content differs')
    for attempt in range(8):
        result=subprocess.run(['curl','-fsSL','--proto','=https','--retry','2','https://api.github.com/repos/'+repo+'/releases?per_page=20'],capture_output=True)
        if result.returncode==0 and any(r['id']==d['id'] for r in json.loads(result.stdout)):
            Path('release-list.json').write_bytes(result.stdout)
            break
        time.sleep(10)
    else:raise RuntimeError('Release feed propagation')
    print('PUBLIC_LATEST_ISO_SHA256_VERIFIED' ,public['html_url'],public['published_at'])
    Path('official.json').write_text(json.dumps(public,indent=2))

if __name__=='__main__':
    if sys.argv[1]=='check':
        for i in range(135):
            run=api('actions/runs/'+str(build))
            if run['status']=='completed':
                require(run['conclusion']=='success','Release build failed')
                if api('pulls/43')['merged']:break
            print('Waiting for release checks and merge',flush=True)
            time.sleep(30)
        inspect()
    if sys.argv[1]=='publish':publish()
