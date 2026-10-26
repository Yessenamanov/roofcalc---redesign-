"""Deterministic Stage18C candidate, exact replayable diffs and protection audit."""
from pathlib import Path
import json,hashlib,zipfile,io,re,difflib,subprocess,sys
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage18c'
REVIEW='--review-snapshot' in sys.argv
BASE=ROOT/'verification/stage18b/roofcalc-static-8fb4c162c0146563117345ef.zip'
sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha(BASE.read_bytes())=='db16309c3197e6766bcaba7c6b49f54a175b36455ee9f195997c08b64f67f11d'
def inventory(folder):return {p.relative_to(folder).as_posix():p.read_bytes() for p in folder.rglob('*') if p.is_file()}
def archive(files):
    stream=io.BytesIO()
    with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,body in sorted(files.items()):
            info=zipfile.ZipInfo(name,(2026,10,26,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.create_system=3;info.external_attr=0o100644<<16;z.writestr(info,body,compresslevel=9)
    return stream.getvalue()
files=inventory(OUT/'app');again=inventory(OUT/'rebuild');assert files==again
build=json.loads((OUT/'build.json').read_text('utf-8-sig'));assert build['version']==json.loads((OUT/'rebuild.json').read_text('utf-8-sig'))['version']
with zipfile.ZipFile(BASE) as z:assert z.testzip() is None;before={n:z.read(n) for n in z.namelist()}
assert files.keys()==before.keys();changed=sorted(n for n in files if files[n]!=before[n]);assert changed==['index.html','prototype/connected-stock-draft.mjs','prototype/connected-stock-ui.mjs','sw.js']
assert files['prototype/cover-layout.mjs']==before['prototype/cover-layout.mjs']
config=json.loads(re.search(r'const BUILD = (\{.*\});',files['sw.js'].decode()).group(1));assert config['version']==build['version']
for f in build['files']:assert sha(files[f['path']])==f['sha256'] and len(files[f['path']])==f['size']
for f in config['resources']:assert sha(files[f['path']])==f['sha256']
payload=archive(files);assert payload==archive(again);name=f"roofcalc-static-{build['version']}.zip";(OUT/name).write_bytes(payload)
with zipfile.ZipFile(io.BytesIO(payload)) as z:assert z.testzip() is None;assert {n:z.read(n) for n in z.namelist()}==files
def diff(a,b,name,old=None):return ''.join(difflib.unified_diff(a.decode().splitlines(True),b.decode().splitlines(True),fromfile=old or 'a/'+name,tofile='b/'+name))
runtime=''.join(diff(before[n],files[n],n) for n in changed);(OUT/'runtime.diff').write_bytes(runtime.encode())
production=['prototype/connected-stock-draft.mjs','prototype/connected-stock-ui.mjs','prototype/physical-sheet-sim.html']
source=''.join(diff((OUT/'source-before'/n).read_bytes(),(ROOT/n).read_bytes(),n) for n in production);(OUT/'source.diff').write_bytes(source.encode())
existing=[*production,'prototype/connected-stock.test.mjs','PROJECT_CONTEXT.md']
added=['prototype/connected-stock-s13.test.mjs','scripts/check-stage18c-browser.mjs','scripts/check-stage18c-numbers.mjs','scripts/check-stage18c-oracle.py','scripts/check-stage18c-pdf.py','scripts/package-stage18c.py']
task=''.join(diff((OUT/'source-before'/n).read_bytes(),(ROOT/n).read_bytes(),n) for n in existing)
task+=''.join(diff(b'',(ROOT/n).read_bytes(),n,'/dev/null') for n in added);(OUT/'task.diff').write_bytes(task.encode())
def replay(folder,initial,patch,target):
    folder.mkdir(exist_ok=True)
    if any(p.is_file() for p in folder.rglob('*')):
        assert inventory(folder)==target,'Previous replay differs; preserve it and investigate'
        return
    for n,b in initial.items():p=folder/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
    result=subprocess.run(['git','apply','--no-index',str(patch)],cwd=folder,capture_output=True)
    assert result.returncode==0,result.stderr.decode('utf-8','replace')
    assert inventory(folder)==target
# Version-specific destinations allow rerunning after documentation-only updates.
tag=sha(task.encode())[:12]
replay(OUT/('runtime-replay-'+tag),before,OUT/'runtime.diff',files)
replay(OUT/('source-replay-'+tag),{n:(OUT/'source-before'/n).read_bytes() for n in production},OUT/'source.diff',{n:(ROOT/n).read_bytes() for n in production})
replay(OUT/('task-replay-'+tag),{n:(OUT/'source-before'/n).read_bytes() for n in existing},OUT/'task.diff',{n:(ROOT/n).read_bytes() for n in [*existing,*added]})
pre=json.loads((OUT/'preflight-sha256.json').read_text());after={n:sha((ROOT/n).read_bytes()) for n in pre if (ROOT/n).is_file()}
missing=sorted(set(pre)-set(after));assert REVIEW or not missing,missing
delta=sorted(n for n in after if pre[n]!=after[n]);assert set(delta)==set(existing),delta
dist={n:h for n,h in after.items() if n.startswith('dist/')}
if not REVIEW:
    assert dist=={n:h for n,h in pre.items() if n.startswith('dist/')}
    (OUT/'dist-after.json').write_text(json.dumps(dist,indent=2));(OUT/'source-after.json').write_text(json.dumps(after,indent=2))
    assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT).decode().strip()=='7f6248d45c1528f7bbc3b99b543d37aed7449daf'
    assert subprocess.check_output(['git','diff','--cached','--binary'],cwd=ROOT)==(OUT/'preflight-staged.diff').read_bytes()
result={'status':'PASS','verificationMode':'PORTABLE_REVIEW_NO_HOST_CLAIMS' if REVIEW else 'ACTUAL_CHECKOUT','version':build['version'],'candidate':name,'sha256':sha(payload),'bytes':len(payload),'baselineSHA256':sha(BASE.read_bytes()),'runtimeFiles':len(files),'runtimeDelta':changed,'unchangedRuntimeFiles':len(files)-len(changed),'LENGTH01SHA256':sha(files['prototype/cover-layout.mjs']),'serviceWorkerResourceHashes':len(config['resources']),'twoBuildsByteIdentical':True,'zipBytesReproducible':True,'runtimeDiffReplay':True,'sourceDiffReplay':True,'taskDiffReplay':True,'preflightFilesChecked':len(after),'omittedPreflightFiles':missing,'sourceDelta':delta,'distFilesUnchanged':None if REVIEW else len(dist),'indexUnchanged':None if REVIEW else True,'HEADUnchanged':None if REVIEW else True,'newProductionDependencies':0}
(OUT/'package.json').write_text(json.dumps(result,indent=2)+'\n');(OUT/'SHA256SUMS.txt').write_text(sha(payload)+'  '+name+'\n')
print(json.dumps(result))
if '--bundle' in sys.argv:
    bundle={}
    def include(p):bundle[p.relative_to(ROOT).as_posix()]=p.read_bytes()
    # Runtime-authoring sources and tests, without real data, Git or installed PWA.
    for directory in ['prototype','poc','scripts','delivery']:
        for p in (ROOT/directory).rglob('*'):
            if p.is_file() and '__pycache__' not in p.parts and p.suffix in ['.mjs','.js','.py','.html','.json','.md']:include(p)
    for name in ['PROJECT_CONTEXT.md','ROOF_GEOMETRY_ORACLES.json','ROOF_TEST_CONTRACT.json','FACTORY_RULE_EVIDENCE.json','ROOF_REFERENCE_CHECK.py']:include(ROOT/name)
    include(BASE)
    for name in ['verification/stage18a/kit/Stage18_Main_DesignKit/data/S11_independent_geometry.json','verification/stage18b/design/Stage18B_Main_DesignKit/oracle/S12_MAIN_ORACLE.json']:include(ROOT/name)
    for p in (ROOT/'verification/stage18b/baseline-app').rglob('*'):
        if p.is_file():include(p)
    for directory in ['app','rebuild','baseline','design-kit','browser','pdf-render','source-before']:
        for p in (OUT/directory).rglob('*'):
            if p.is_file() and p.name!='failure.png':include(p)
    for p in OUT.iterdir():
        if p.is_file() and p.suffix in ['.json','.txt','.md','.diff','.csv','.pdf'] and p.name not in ['REVIEW_SHA256SUMS.txt','review-package.json']:include(p)
    include(OUT/result['candidate'])
    manifest={n:sha(b) for n,b in sorted(bundle.items())};bundle['MANIFEST_STAGE18C_SHA256.json']=(json.dumps(manifest,indent=2)+'\n').encode()
    review=archive(bundle);assert review==archive(bundle)
    with zipfile.ZipFile(io.BytesIO(review)) as z:assert z.testzip() is None
    (OUT/'stage18c-main-review.zip').write_bytes(review)
    (OUT/'REVIEW_SHA256SUMS.txt').write_text(sha(review)+'  stage18c-main-review.zip\n')
    (OUT/'review-package.json').write_text(json.dumps({'status':'PASS','sha256':sha(review),'bytes':len(review),'manifestFiles':len(manifest),'zipReproducible':True},indent=2))
