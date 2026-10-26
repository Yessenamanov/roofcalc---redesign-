"""Deterministic candidate, complete runtime/source/task replay and bounded review kit."""
from pathlib import Path
import json,hashlib,zipfile,io,re,difflib,subprocess,sys
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage18e'
REVIEW='--review-snapshot' in sys.argv
sha=lambda b:hashlib.sha256(b).hexdigest()
def inv(folder):return {p.relative_to(folder).as_posix():p.read_bytes() for p in folder.rglob('*') if p.is_file()}
def archive(files):
    stream=io.BytesIO()
    with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,body in sorted(files.items()):
            info=zipfile.ZipInfo(name,(2026,10,26,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.create_system=3;info.external_attr=0o100644<<16;z.writestr(info,body,compresslevel=9)
    return stream.getvalue()
before=inv(OUT/'baseline');files=inv(OUT/'app');assert files==inv(OUT/'rebuild')
baselineZip=ROOT/'verification/stage18d/roofcalc-static-2207cab3ef38e43114cef6ab.zip'
assert sha(baselineZip.read_bytes())=='9fd87da2dc05c610f1cbe23aea75bfeab8934e5a6e59a37bfcf912e5729fab93'
with zipfile.ZipFile(baselineZip) as z:assert {n:z.read(n) for n in z.namelist()}==before
added=sorted(set(files)-set(before));changed=sorted(n for n in before if files.get(n)!=before[n])
assert added==[]
assert changed==['index.html','prototype/connected-stock-draft.mjs','prototype/connected-stock-ui.mjs','sw.js']
build=json.loads((OUT/'build.json').read_text('utf-8-sig'));assert build['version']==json.loads((OUT/'rebuild.json').read_text('utf-8-sig'))['version']
for f in build['files']:assert sha(files[f['path']])==f['sha256'] and len(files[f['path']])==f['size']
sw=json.loads(re.search(r'const BUILD = (\{.*\});',files['sw.js'].decode()).group(1))
for f in sw['resources']:assert sha(files[f['path']])==f['sha256']
payload=archive(files);assert payload==archive(inv(OUT/'rebuild'))
name='roofcalc-static-'+build['version']+'.zip';(OUT/name).write_bytes(payload)
(OUT/'SHA256SUMS.txt').write_text(sha(payload)+'  '+name+'\n')
def diff(a,b,n,old=None):return ''.join(difflib.unified_diff(a.decode().splitlines(True),b.decode().splitlines(True),fromfile=old or 'a/'+n,tofile='b/'+n))
runtime=''.join(diff(before.get(n,b''),files[n],n,'/dev/null' if n in added else None) for n in sorted(changed+added))
(OUT/'runtime.diff').write_bytes(runtime.encode())
existing=['prototype/connected-stock-draft.mjs','prototype/connected-stock-ui.mjs','prototype/physical-sheet-sim.html','PROJECT_CONTEXT.md','prototype/connected-stock.test.mjs','prototype/connected-stock-s13.test.mjs']
new=['prototype/connected-stock-s20.test.mjs','scripts/check-stage18e-numbers.mjs','scripts/check-stage18e-browser.mjs','scripts/check-stage18e-oracle.py','scripts/check-stage18e-pdf.py','scripts/package-stage18e.py']
sourceNames=existing[:3]
source=''.join(diff((OUT/'source-before'/n).read_bytes() if n in existing else b'',(ROOT/n).read_bytes(),n,'/dev/null' if n in new else None) for n in sourceNames)
task=''.join(diff((OUT/'source-before'/n).read_bytes() if n in existing else b'',(ROOT/n).read_bytes(),n,'/dev/null' if n in new else None) for n in existing+new)
(OUT/'source.diff').write_bytes(source.encode());(OUT/'task.diff').write_bytes(task.encode())
def replay(kind,initial,patch,target):
    folder=OUT/(kind+'-replay-'+sha(patch.read_bytes())[:12]);folder.mkdir(exist_ok=True)
    if inv(folder):assert inv(folder)==target;return
    for n,b in initial.items():p=folder/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
    r=subprocess.run(['git','apply','--no-index',str(patch)],cwd=folder,capture_output=True)
    assert r.returncode==0,r.stderr.decode('utf-8','replace');assert inv(folder)==target
replay('runtime',before,OUT/'runtime.diff',files)
replay('source',{n:(OUT/'source-before'/n).read_bytes() for n in existing[:3]},OUT/'source.diff',{n:(ROOT/n).read_bytes() for n in sourceNames})
replay('task',{n:(OUT/'source-before'/n).read_bytes() for n in existing},OUT/'task.diff',{n:(ROOT/n).read_bytes() for n in existing+new})
pre=json.loads((OUT/'preflight-sha256.json').read_text());delta=[]
if not REVIEW:
    for n,h in pre.items():
        assert (ROOT/n).is_file(),n
        if sha((ROOT/n).read_bytes())!=h:delta.append(n)
    assert set(delta)==set(existing),delta
    assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT).decode().strip()=='7f6248d45c1528f7bbc3b99b543d37aed7449daf'
    assert subprocess.check_output(['git','diff','--cached','--binary'],cwd=ROOT)==(OUT/'preflight-staged.diff').read_bytes()
    (OUT/'final-status.txt').write_bytes(subprocess.check_output(['git','status','--short'],cwd=ROOT))
checks={n:sha(b) for n,b in before.items() if n not in changed}
(OUT/'protected-runtime-sha256.json').write_text(json.dumps(checks,indent=2)+'\n')
result=dict(status='PASS',verificationMode='PORTABLE_SNAPSHOT' if REVIEW else 'ACTUAL_CHECKOUT',candidate=name,sha256=sha(payload),bytes=len(payload),version=build['version'],runtimeFiles=len(files),runtimeChanged=changed,runtimeAdded=added,unchangedAcceptedRuntimeFiles=len(checks),serviceWorkerResourcesVerified=len(sw['resources']),twoBuildsByteIdentical=True,deterministicZIP=True,runtimeDiffReplayed=True,sourceDiffReplayed=True,taskDiffReplayed=True,changedPreexistingSourceFiles=delta,HEADUnchanged=None if REVIEW else True,indexUnchanged=None if REVIEW else True,distFilesUnchanged=None if REVIEW else sum(n.startswith('dist/') for n in pre),LENGTH01SHA256=sha(files['prototype/cover-layout.mjs']),productionDependenciesAdded=0)
(OUT/'package.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
if '--bundle' in sys.argv:
    bundle={}
    def include(p):bundle[p.relative_to(ROOT).as_posix()]=p.read_bytes()
    # Enough authoring source to rebuild candidate and replay focused independent QA.
    for n in [*existing,*new,'scripts/prepare-static.mjs','prototype/serve-preview.mjs','prototype/physical-sheet-sim.html','prototype/project-store.test.mjs','delivery/service-worker.js']:
        include(ROOT/n)
    for n in files:
        if n.endswith('.mjs'):include(ROOT/n)
    include(baselineZip)
    for directory in ['baseline','app','rebuild','design','source-before','browser','pdf-render']:
        for p in (OUT/directory).rglob('*'):
            if p.is_file() and p.name!='failure.png':include(p)
    for p in OUT.iterdir():
        if p.is_file() and p.suffix in ['.json','.txt','.md','.diff','.csv','.pdf'] and p.name not in ['review-package.json','REVIEW_SHA256SUMS.txt']:include(p)
    include(OUT/name)
    manifest={n:sha(b) for n,b in sorted(bundle.items())};bundle['MANIFEST_STAGE18E_SHA256.json']=(json.dumps(manifest,indent=2)+'\n').encode()
    review=archive(bundle);assert review==archive(bundle)
    with zipfile.ZipFile(io.BytesIO(review)) as z:assert z.testzip() is None
    (OUT/'stage18e-main-review.zip').write_bytes(review)
    (OUT/'REVIEW_SHA256SUMS.txt').write_text(sha(review)+'  stage18e-main-review.zip\n')
    (OUT/'review-package.json').write_text(json.dumps(dict(status='PASS',sha256=sha(review),bytes=len(review),manifestFiles=len(manifest),deterministicZIP=True),indent=2)+'\n')
