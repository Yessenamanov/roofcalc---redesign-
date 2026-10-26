"""Package only the verified local corrective; prove protected bytes and replay."""
from pathlib import Path
import difflib, hashlib, json, shutil, subprocess, zipfile

root=Path(__file__).resolve().parents[1]
out=root/'verification/stage17-final-corrective'
evidence=out/'run-11'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text('utf-8-sig'))
def save(p,value):
    with p.open('x',encoding='utf8',newline='\n') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
pre=load(out/'preflight.json');build=load(out/'build.json')
for item in pre['archives']:assert sha((root/item['path']).read_bytes())==item['sha256']
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()==pre['head']
assert subprocess.check_output(['git','diff','--cached','--binary'],cwd=root)==(out/'staged.diff').read_bytes()
assert subprocess.check_output(['git','diff','--binary'],cwd=root)==(out/'working.diff').read_bytes()

allowed={'prototype/trapezoid-stock-ui.mjs','scripts/check-stage17-browser.mjs'}
new={p.relative_to(root).as_posix() for p in (root/'scripts').glob('*stage17-final*')}|{'prototype/trapezoid-stock-ui.test.mjs'}
changed=[];protected=[];patch=[]
for item in pre['files']:
    rel=item['path'];before=(out/'source-before'/rel).read_bytes();assert sha(before)==item['sha256']
    after=(root/rel).read_bytes()
    if rel in new:continue
    if before==after:protected.append(item);continue
    assert rel in allowed,('out of scope',rel)
    changed.append(dict(path=rel,before=sha(before),after=sha(after)))
    patch.extend(difflib.unified_diff(before.decode('utf8').splitlines(True),after.decode('utf8').splitlines(True),fromfile='a/'+rel,tofile='b/'+rel))
assert {r['path'] for r in changed}==allowed
for rel in sorted(new):
    after=(root/rel).read_bytes();changed.append(dict(path=rel,before=None,after=sha(after)))
    patch.extend(difflib.unified_diff([],after.decode('utf8').splitlines(True),fromfile='/dev/null',tofile='b/'+rel))
with (out/'task.diff').open('x',encoding='utf8',newline='') as f:f.write(''.join(patch))
save(out/'source-sha256.json',changed);save(out/'protected-sha256.json',protected)
for item in changed:
    dest=out/'final-source'/item['path'];dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes((root/item['path']).read_bytes())
replay=out/('diff-replay-'+sha((out/'task.diff').read_bytes())[:12]);replay.mkdir()
for item in pre['files']:
    rel=item['path']
    if rel in new:continue
    dest=replay/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(out/'source-before'/rel,dest)
subprocess.run(['git','apply','--no-index','--whitespace=nowarn','--directory='+replay.relative_to(root).as_posix(),str(out/'task.diff')],cwd=root,check=True,capture_output=True)
for item in changed:assert sha((replay/item['path']).read_bytes())==item['after']
rebuilt=json.loads(subprocess.check_output(['node',str(replay/'scripts/prepare-static.mjs'),str(replay/'app')],cwd=root,text=True,encoding='utf8'))
assert rebuilt['version']==build['version'] and rebuilt['files']==build['files']
full=load(evidence/'full-browser.json');stale=load(evidence/'stale-browser.json');pdf_browser=load(evidence/'browser.json')
for report in [full,stale,pdf_browser]:assert report['status']=='PASS' and report['version']==build['version']
assert len(full['cases'])==16 and len(stale['cases'])==7
assert load(evidence/'xml-results.json')['status']=='PASS'
assert load(evidence/'pdf-results.json')['status']=='PASS'
assert load(evidence/'independent-oracle.json')['status']=='PASS'
assert all(p['status']=='PASS' for p in load(evidence/'additional-pdf-results.json'))
assert 'pass 24' in (out/'focused-tests.txt').read_text('utf8')
d2src=root/'verification/compatibility-d2-corrective-2026-10-25/stage17-final-regression'
shutil.copytree(d2src,out/'d2-regression');d2=load(out/'d2-regression/results.json')
assert len(d2['tests'])==17 and all(t['result']=='PASS' for t in d2['tests'])
archive=out/('roofcalc-static-'+build['version']+'.zip')
with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED) as z:
    for item in sorted(build['files'],key=lambda r:r['path']):
        data=(out/'app'/item['path']).read_bytes();assert sha(data)==item['sha256']
        info=zipfile.ZipInfo(item['path'],date_time=(2026,10,25,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;z.writestr(info,data)
runtime_patch=[]
with zipfile.ZipFile(root/pre['archives'][0]['path']) as before,zipfile.ZipFile(archive) as after:
    assert set(before.namelist())==set(after.namelist()) and len(after.namelist())==34
    delta=[p for p in before.namelist() if before.read(p)!=after.read(p)]
    assert set(delta)=={'prototype/trapezoid-stock-ui.mjs','index.html','sw.js'}
    assert after.testzip() is None
    for rel in delta:runtime_patch.extend(difflib.unified_diff(before.read(rel).decode('utf8').splitlines(True),after.read(rel).decode('utf8').splitlines(True),fromfile='a/'+rel,tofile='b/'+rel))
with (out/'runtime-from-stage17.diff').open('x',encoding='utf8',newline='') as f:f.write(''.join(runtime_patch))
sw=(out/'app/sw.js').read_text('utf8');manifest,_=json.JSONDecoder().raw_decode(sw[sw.index('{"version":'):])
assert manifest['version']==build['version']
for item in manifest['resources']:assert sha((out/'app'/item['path']).read_bytes())==item['sha256']
for item in build['files']:
    if item['path'].endswith(('.mjs','.js')):subprocess.run(['node','--check',str(out/'app'/item['path'])],check=True,capture_output=True)
result=dict(status='STAGE17_FINAL_CORRECTIVE_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING',version=build['version'],zip=archive.name,sha256=sha(archive.read_bytes()),baselineArchives=pre['archives'],runtimeFiles=34,runtimeChanged=delta,sourceChanges=changed,protectedSourceFiles=len(protected),protectedRuntimeFiles=31,exactDiffReplayAndBuild=True,head=pre['head'],branch=pre['branch'],nodeTests=24,d2Tests=17,browserCases=16,staleInputs=7,svgXMLFiles=9,pdfPages=[9,9],additionalPDFPages=[9,4],engineering='VERIFIED_LOCALLY / NOMINAL_DRAFT_ONLY',humanUX='INTERNAL_COMPREHENSION_PASS / MAIN_AND_INSTALLER_ACCEPTANCE_NOT_VERIFIED',evidence='run-11',orderExportAllowed=False,commitPushDeployInstall=False,realUserDataAccess=False)
save(out/'package.json',result)
(out/'SHA256SUMS.txt').write_text(result['sha256']+'  '+archive.name+'\n',encoding='ascii')
(out/'final-status.txt').write_bytes(subprocess.check_output(['git','status','--short'],cwd=root))
print(json.dumps({k:result[k] for k in ['status','zip','sha256','exactDiffReplayAndBuild','protectedRuntimeFiles','protectedSourceFiles']},ensure_ascii=False))
