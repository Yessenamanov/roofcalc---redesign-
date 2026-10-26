"""Reproduce baseline and exact Stage17 source diff, verify protected bytes, package locally."""
from pathlib import Path
import difflib,hashlib,json,shutil,subprocess,zipfile
root=Path(__file__).resolve().parents[1];out=root/'verification/stage17'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text('utf-8-sig'))
def save(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
pre=load(out/'preflight.json');build=load(out/'build.json');before=load(out/'baseline-build.json')
assert sha(Path(pre['baselineZip']).read_bytes())==pre['baselineSHA256']
with zipfile.ZipFile(pre['baselineZip']) as z:
    assert before['version']=='4cc3bb749f253a1c313f4cc1'
    assert set(z.namelist())=={f['path'] for f in before['files']}
    for f in before['files']:assert z.read(f['path'])==(out/'baseline/app'/f['path']).read_bytes()
allowed={'prototype/physical-sheet-sim.html','prototype/standard-sheet-ui.mjs','scripts/prepare-static.mjs','prototype/serve-preview.mjs'}
new={'prototype/trapezoid-stock-draft.mjs','prototype/trapezoid-stock-ui.mjs','prototype/trapezoid-stock.test.mjs'}|{p.relative_to(root).as_posix() for p in (root/'scripts').glob('*stage17*')}
changed=[];protected=[];patch=[]
for row in pre['files']:
    rel=row['path'];data=(out/'baseline'/rel).read_bytes();assert sha(data)==row['sha256']
    if rel in new:continue
    after=(root/rel).read_bytes()
    if data==after:protected.append(row);continue
    assert rel in allowed,('out-of-scope edit',rel)
    changed.append({'path':rel,'before':sha(data),'after':sha(after)})
    patch.extend(difflib.unified_diff(data.decode('utf-8').splitlines(True),after.decode('utf-8').splitlines(True),fromfile='a/'+rel,tofile='b/'+rel))
for rel in sorted(new):
    data=(root/rel).read_bytes();changed.append({'path':rel,'before':None,'after':sha(data)})
    patch.extend(difflib.unified_diff([],data.decode('utf-8').splitlines(True),fromfile='/dev/null',tofile='b/'+rel))
assert {r['path'] for r in changed if r['before']}==allowed
with (out/'task.diff').open('w',encoding='utf-8',newline='') as f:f.write(''.join(patch))
save(out/'source-sha256.json',changed);save(out/'protected-sha256.json',protected)
for r in changed:
    p=out/'final-source'/r['path'];p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes((root/r['path']).read_bytes())
replay=out/('diff-replay-'+sha((out/'task.diff').read_bytes())[:12]);assert not replay.exists()
for row in pre['files']:
    if row['path'] in new:continue
    dest=replay/row['path'];dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(out/'baseline'/row['path'],dest)
subprocess.run(['git','apply','--no-index','--whitespace=nowarn','--directory='+replay.relative_to(root).as_posix(),str(out/'task.diff')],cwd=root,check=True,capture_output=True)
for r in changed:assert sha((replay/r['path']).read_bytes())==r['after']
rebuilt=json.loads(subprocess.check_output(['node',str(replay/'scripts/prepare-static.mjs'),str(replay/'app')],cwd=root,text=True,encoding='utf-8'))
assert rebuilt['version']==build['version'] and rebuilt['files']==build['files']
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()==pre['head']
assert subprocess.check_output(['git','diff','--cached','--binary'],cwd=root)==(out/'preflight-staged.diff').read_bytes()
browser=load(out/'browser.json');assert browser['status']=='PASS' and browser['version']==build['version']
pdf=load(out/'pdf-results.json');assert pdf['status']=='PASS'
assert load(out/'independent-oracle.json')['status']=='PASS'
assert load(out/'preview.json')['status']=='PASS'
tests=(out/'full-tests-loopback.txt').read_text('utf-8');assert 'pass 525' in tests and 'fail 0' in tests and 'skipped 7' in tests
d2src=root/'verification/compatibility-d2-corrective-2026-10-25/stage17-regression'
shutil.copytree(d2src,out/'d2-regression',dirs_exist_ok=True);d2=load(out/'d2-regression/results.json');assert len(d2['tests'])==17 and all(t['result']=='PASS' for t in d2['tests'])
archive=out/('roofcalc-static-'+build['version']+'.zip')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
    for row in sorted(build['files'],key=lambda r:r['path']):
        data=(out/'app'/row['path']).read_bytes();assert sha(data)==row['sha256']
        info=zipfile.ZipInfo(row['path'],date_time=(2026,10,25,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;z.writestr(info,data)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None and len(z.namelist())==34
    for row in build['files']:assert sha(z.read(row['path']))==row['sha256']
sw=(out/'app/sw.js').read_text('utf-8');manifest,_=json.JSONDecoder().raw_decode(sw[sw.index('{"version":'):]);assert manifest['version']==build['version']
for row in manifest['resources']:assert sha((out/'app'/row['path']).read_bytes())==row['sha256']
for row in build['files']:
    if row['path'].endswith(('.mjs','.js')):subprocess.run(['node','--check',str(out/'app'/row['path'])],check=True,capture_output=True)
with zipfile.ZipFile(pre['baselineZip']) as old,zipfile.ZipFile(archive) as current:
    added=set(current.namelist())-set(old.namelist());delta=[p for p in old.namelist() if old.read(p)!=current.read(p)]
assert added=={'prototype/trapezoid-stock-draft.mjs','prototype/trapezoid-stock-ui.mjs'}
assert set(delta)=={'index.html','sw.js','prototype/standard-sheet-ui.mjs'}
result={'status':'STAGE17_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING','version':build['version'],'baselineSHA256':pre['baselineSHA256'],'baselineByteReproduction':len(before['files']),'zip':archive.name,'sha256':sha(archive.read_bytes()),'runtimeFiles':len(build['files']),'swResourcesChecked':len(manifest['resources']),'sourceChanges':changed,'protectedSourceFilesUnchanged':len(protected),'runtimeAdded':sorted(added),'runtimeChanged':delta,'exactDiffReplayAndBuild':True,'nodeTests':{'pass':525,'skip':7,'fail':0},'historicalSnapshots':46,'d2Tests':17,'browserCases':len(browser['cases']),'responsive':[1440,1024,390,320],'pdf':pdf['files'],'engineering':'Nominal polygon geometry verified locally; manufacturing/installation and Main acceptance unverified','humanUX':'T17-01 labels/actions/print reviewed; no seller/installer usability study or Main human acceptance; dense layouts show selected ID and per-source positions','head':pre['head'],'commitPushDeployInstall':False,'userDataChanged':False,'orderExportAllowed':False}
save(out/'package.json',result)
(out/'SHA256SUMS.txt').write_text(result['sha256']+'  '+archive.name+'\n',encoding='ascii')
(out/'final-status.txt').write_bytes(subprocess.check_output(['git','status','--short'],cwd=root))
print(json.dumps({k:result[k] for k in ['status','zip','sha256','protectedSourceFilesUnchanged','exactDiffReplayAndBuild','runtimeFiles']},ensure_ascii=False))
