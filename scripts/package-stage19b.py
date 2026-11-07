"""Deterministic local candidate and review evidence, without Git mutations."""
from pathlib import Path
import hashlib,json,zipfile,io,re,difflib,sys,subprocess
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'verification/stage19b'
sha=lambda b:hashlib.sha256(b).hexdigest()
def inv(folder): return {p.relative_to(folder).as_posix():p.read_bytes() for p in folder.rglob('*') if p.is_file()}
def archive(files):
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,body in sorted(files.items()):
            info=zipfile.ZipInfo(name,(2026,10,28,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.create_system=3;info.external_attr=0o100644<<16;z.writestr(info,body,compresslevel=9)
    return out.getvalue()
accepted=ROOT/'verification/stage18e/roofcalc-static-d79f5d345115c8326df0fc10.zip'
assert sha(accepted.read_bytes())=='fee625fd1d738b2ca03162a86c8be82439f355f013b8c6c9b2b9ec6caf68cd02'
with zipfile.ZipFile(accepted) as z:
    assert z.testzip() is None
    before={n:z.read(n) for n in z.namelist()};z.extractall(OUT/'baseline')
files=inv(OUT/'app');build=json.loads((OUT/'build.json').read_text('utf-8-sig'))
for r in build['files']:assert sha(files[r['path']])==r['sha256']
sw=json.loads(re.search(r'const BUILD = (\{.*\});',files['sw.js'].decode()).group(1))
for r in sw['resources']:assert sha(files[r['path']])==r['sha256']
added=sorted(set(files)-set(before));changed=sorted(n for n in before if files.get(n)!=before[n])
assert added==['prototype/metal-physical-draft.mjs','prototype/metal-physical-ui.mjs']
assert changed==['index.html','prototype/cover-print.mjs','prototype/workspace-ui.mjs','sw.js']
payload=archive(files);name='roofcalc-static-'+build['version']+'.zip';(OUT/name).write_bytes(payload)
with zipfile.ZipFile(io.BytesIO(payload)) as z:
    assert z.testzip() is None;z.extractall(OUT/'packaged')
assert inv(OUT/'packaged')==files
protected={n:sha(b) for n,b in before.items() if n not in changed}
(OUT/'protected-runtime-sha256.json').write_text(json.dumps(protected,indent=2)+'\n')
(OUT/'SHA256SUMS.txt').write_text(sha(payload)+'  '+name+'\n')
def diff(a,b,n):return ''.join(difflib.unified_diff(a.decode().splitlines(True),b.decode().splitlines(True),fromfile='a/'+n if a else '/dev/null',tofile='b/'+n))
runtime=''.join(diff(before.get(n,b''),files[n],n) for n in sorted(changed+added));(OUT/'runtime.diff').write_bytes(runtime.encode())
pre=json.loads((OUT/'preflight-sha256.json').read_text());source={n:(ROOT/n).read_bytes() for n in pre};source.update({n:(ROOT/n).read_bytes() for n in ['prototype/metal-physical-draft.mjs','prototype/metal-physical-ui.mjs','prototype/metal-physical.test.mjs','scripts/check-stage19b-browser.mjs','scripts/package-stage19b.py','scripts/check-stage19b-numbers.mjs','scripts/check-stage19b-oracle.py','scripts/check-stage19b-pdf.py'] if (ROOT/n).exists()})
source_changed=sorted(n for n,b in source.items() if n not in pre or sha(b)!=pre[n])
allowed={'PROJECT_CONTEXT.md','prototype/physical-sheet-sim.html','prototype/workspace-ui.mjs','prototype/cover-print.mjs','scripts/prepare-static.mjs','prototype/metal-physical-draft.mjs','prototype/metal-physical-ui.mjs','prototype/metal-physical.test.mjs','scripts/check-stage19b-browser.mjs','scripts/package-stage19b.py','scripts/check-stage19b-numbers.mjs','scripts/check-stage19b-oracle.py','scripts/check-stage19b-pdf.py'}
assert set(source_changed)<=allowed,set(source_changed)-allowed
task=''.join(diff((OUT/'source-before'/n).read_bytes() if n in pre else b'',source[n],n) for n in source_changed);(OUT/'task.diff').write_bytes(task.encode())
own=''.join(diff((OUT/'owner-context-before-update.md').read_bytes() if n=='PROJECT_CONTEXT.md' and (OUT/'owner-context-before-update.md').exists() else (OUT/'source-before'/n).read_bytes() if n in pre else b'',source[n],n) for n in source_changed);(OUT/'executor.diff').write_bytes(own.encode())
report={'candidate':name,'sha256':sha(payload),'version':build['version'],'runtimeFiles':len(files),'changed':changed,'added':added,'protectedByteEqual':len(protected),'swHashes':len(sw['resources']),'sourceChanged':source_changed,'packagedBytesEqual':True}
(OUT/'package.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
if '--bundle' in sys.argv:
    assert inv(OUT/'rebuild')==files
    assert inv(OUT/'source-before/baseline-build')==before
    for kind,initial,patch,expected in [('runtime',before,OUT/'runtime.diff',files),('task',{n:(OUT/'source-before'/n).read_bytes() for n in pre},OUT/'task.diff',source)]:
        folder=OUT/('review-'+kind+'-replay-'+sha(patch.read_bytes())[:12]);folder.mkdir(exist_ok=True)
        if not inv(folder):
            for n,b in initial.items():p=folder/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
            r=subprocess.run(['git','apply','--no-index',str(patch.resolve())],cwd=folder,capture_output=True);assert r.returncode==0,r.stderr.decode('utf-8','replace')
        assert inv(folder)==expected
    report.update({'twoBuildsByteEqual':True,'acceptedBaselineBuild38ByteEqual':True,'runtimeDiffReplayed':True,'taskDiffReplayed':True})
    (OUT/'package.json').write_text(json.dumps(report,indent=2)+'\n')
    evidence={p.relative_to(OUT).as_posix():p.read_bytes() for p in OUT.rglob('*') if p.is_file() and not any(x in p.relative_to(OUT).parts for x in ['app','packaged','rebuild','baseline','source-before','portable-check']) and not any(x.startswith('review-runtime-replay-') or x.startswith('review-task-replay-') for x in p.relative_to(OUT).parts) and p.name not in ['stage19b-main-review.zip','REVIEW_SHA256SUMS.txt','FAILURE.png'] and not p.name.startswith('roofcalc-static-')}
    evidence['candidate/'+name]=payload;evidence['accepted/'+accepted.name]=accepted.read_bytes()
    for n,b in files.items():evidence['final-runtime/'+n]=b
    for n,b in source.items():evidence['final-source/'+n]=b
    for n,b in inv(OUT/'design').items():evidence['final-source/verification/stage19b/design/'+n]=b
    # Include all original preflight sources needed to replay this narrow task.
    for n in pre:evidence['source-before/'+n]=(OUT/'source-before'/n).read_bytes()
    evidence['MANIFEST_STAGE19B_SHA256.json']=(json.dumps({n:sha(b) for n,b in evidence.items()},indent=2)+'\n').encode()
    bundle=archive(evidence);(OUT/'stage19b-main-review.zip').write_bytes(bundle)
    (OUT/'REVIEW_SHA256SUMS.txt').write_text(sha(bundle)+'  stage19b-main-review.zip\n')
    print('REVIEW',len(bundle),sha(bundle))
