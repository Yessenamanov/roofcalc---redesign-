"""Package a local candidate and replayable corrective, never touch the installation."""
from pathlib import Path
import difflib,hashlib,json,re,zipfile,subprocess
root=Path(__file__).resolve().parents[1];out=root/'verification/stage15-1'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text('utf-8-sig'))
save=lambda name,value:(out/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
allowed={'prototype/cover-layout.mjs','prototype/survey-draft.mjs','prototype/standard-sheet-ui.mjs','prototype/physical-sheet-sim.html','prototype/workspace-ui.mjs','delivery/pwa-client.mjs'}
patch=[];changed=[];protected=[];external=[]
for row in load(out/'baseline-sha256.json'):
    rel=row['path'];a=(out/'baseline'/rel).read_bytes();b=(root/rel).read_bytes();assert sha(a)==row['sha256']
    if a==b:protected.append(row);continue
    if rel=='PROJECT_CONTEXT.md':
        external.append({'path':rel,'before':sha(a),'after':sha(b),'ownership':'external concurrent edit, preserved outside task diff'})
        dest=out/'external-changes'/rel;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(b);continue
    assert rel in allowed,rel
    changed.append({'path':rel,'before':sha(a),'after':sha(b)})
    patch.extend(difflib.unified_diff(a.decode('utf-8').splitlines(True),b.decode('utf-8').splitlines(True),fromfile='a/'+rel,tofile='b/'+rel))
assert {r['path'] for r in changed}==allowed
added=[root/'prototype/standard-sheet-ux.test.mjs',*sorted((root/'scripts').glob('*stage15-1*'))]
for p in added:
    rel=p.relative_to(root).as_posix()
    if any(r['path']==rel for r in changed):continue
    changed.append({'path':rel,'before':None,'after':sha(p.read_bytes())})
    patch.extend(difflib.unified_diff([],p.read_bytes().decode('utf-8').splitlines(True),fromfile='/dev/null',tofile='b/'+rel))
    dest=out/'final-source'/rel;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(p.read_bytes())
for rel in allowed:
    dest=out/'final-source'/rel;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes((root/rel).read_bytes())
(out/'task.diff').write_text(''.join(patch),encoding='utf-8',newline='')
save('source-sha256.json',changed);save('protected-sha256.json',protected)
save('external-changes.json',external)
build=load(out/'build.json')
for row in build['files']:assert sha((out/'app'/row['path']).read_bytes())==row['sha256']
archive=out/('roofcalc-static-'+build['version']+'.zip')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
    for row in sorted(build['files'],key=lambda r:r['path']):
        info=zipfile.ZipInfo(row['path'],date_time=(2026,10,25,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;z.writestr(info,(out/'app'/row['path']).read_bytes())
with zipfile.ZipFile(archive) as z:
    assert len(z.namelist())==len(build['files'])==32
    for r in build['files']:assert sha(z.read(r['path']))==r['sha256']
# Read-only installed runtime evidence; no profile or browser modifications.
installed=Path('C:/Users/ASUS/AppData/Local/RoofCalc/Runtime')
manifest=load(root/'verification/stage13-p1/build.json');comparisons=[]
for row in manifest['files']:
    p=installed/row['path'];comparisons.append({'path':row['path'],'sha256':sha(p.read_bytes()) if p.exists() else None,'matchesStage13P1':p.exists() and sha(p.read_bytes())==row['sha256']})
save('installed-runtime.json',{'runtimePath':str(installed),'diskBuild':re.search(r'name="roof-build" content="([^"]+)',(installed/'index.html').read_text('utf-8')).group(1),'stage13P1Matches':sum(r['matchesStage13P1'] for r in comparisons),'files':comparisons,'loadedPageAndActiveSW':'INSTALLED_VERSION_UNKNOWN','originFromReadOnlyProfileMetadata':'http://127.0.0.1:4198','startPathFromReadOnlyProfileMetadata':'/app/','installedFilesChanged':False})
save('package.json',{'status':'CANDIDATE','version':build['version'],'zip':archive.name,'sha256':sha(archive.read_bytes()),'runtimeFiles':len(build['files']),'changedRuntimeFiles':len(allowed),'protectedSourceFiles':len(protected),'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'mainAcceptance':'PENDING'})
print(json.dumps(load(out/'package.json')))
