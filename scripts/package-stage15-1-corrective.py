"""Freeze and package only this corrective; preserve unrelated WIP and installed data."""
from pathlib import Path
import difflib,hashlib,json,zipfile,subprocess,shutil
root=Path(__file__).resolve().parents[1];out=root/'verification/stage15-1-corrective'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text('utf-8-sig'))
save=lambda p,data:p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
allowed={'prototype/standard-sheet-ui.mjs','prototype/workspace-ui.mjs','prototype/standard-sheet-ux.test.mjs'}
changed=[];protected=[];external=[];patch=[]
for row in load(out/'baseline-sha256.json'):
    rel=row['path'];a=(out/'baseline'/rel).read_bytes();b=(root/rel).read_bytes();assert sha(a)==row['sha256']
    if a==b:protected.append(row);continue
    if rel=='PROJECT_CONTEXT.md':external.append({'path':rel,'before':sha(a),'after':sha(b)});continue
    assert rel in allowed,rel
    changed.append({'path':rel,'before':sha(a),'after':sha(b)})
    patch.extend(difflib.unified_diff(a.decode('utf-8').splitlines(True),b.decode('utf-8').splitlines(True),fromfile='a/'+rel,tofile='b/'+rel))
assert {r['path'] for r in changed}==allowed
for p in sorted((root/'scripts').glob('*corrective*')):
    rel=p.relative_to(root).as_posix();changed.append({'path':rel,'before':None,'after':sha(p.read_bytes())})
    patch.extend(difflib.unified_diff([],p.read_bytes().decode('utf-8').splitlines(True),fromfile='/dev/null',tofile='b/'+rel))
for r in changed:
    p=out/'final-source'/r['path'];p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes((root/r['path']).read_bytes())
(out/'task.diff').write_text(''.join(patch),encoding='utf-8',newline='')
save(out/'source-sha256.json',changed);save(out/'protected-sha256.json',protected);save(out/'external-changes.json',external)
build=load(out/'build.json');archive=out/('roofcalc-static-'+build['version']+'.zip')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
    for r in sorted(build['files'],key=lambda r:r['path']):
        b=(out/'app'/r['path']).read_bytes();assert sha(b)==r['sha256'];info=zipfile.ZipInfo(r['path'],date_time=(2026,10,25,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;z.writestr(info,b)
with zipfile.ZipFile(archive) as z:assert z.testzip() is None and len(z.namelist())==32
for r in build['files']:
    if r['path'].endswith(('.mjs','.js')):subprocess.run(['node','--check',str(out/'app'/r['path'])],check=True,capture_output=True)
pre=load(out/'preflight.json');assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()==pre['head']
assert subprocess.check_output(['git','diff','--cached'],cwd=root)==(out/'preflight-staged.diff').read_bytes()
replay=out/'diff-replay';assert not replay.exists(),'Never overwrite replay evidence'
shutil.copytree(out/'baseline',replay)
subprocess.run(['git','apply','--no-index','--whitespace=nowarn','--directory=verification/stage15-1-corrective/diff-replay',str(out/'task.diff')],cwd=root,check=True,capture_output=True)
for r in changed:assert sha((replay/r['path']).read_bytes())==r['after'],r['path']
installed=Path('C:/Users/ASUS/AppData/Local/RoofCalc/Runtime');old=load(root/'verification/stage13-p1/build.json');assert all(sha((installed/r['path']).read_bytes())==r['sha256'] for r in old['files'])
result={'status':'VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING','version':build['version'],'zip':archive.name,'sha256':sha(archive.read_bytes()),'runtimeFiles':32,'runtimeSourceChanges':2,'protectedUnchanged':len(protected),'diffReplayByteEquivalent':True,'installedRuntimeStillStage13P1':True,'head':pre['head'],'rollbackToStage13P1':'BLOCKED_AFTER_AUTOSAVE_SUPPLY_MODE'}
save(out/'package.json',result);print(json.dumps(result))
