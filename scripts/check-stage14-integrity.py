"""Capture task-local baseline; verify exact protected bytes and package final delta."""
from pathlib import Path
import hashlib,json,subprocess,sys,shutil,difflib,zipfile,re
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'verification/stage14'; BASE=OUT/'baseline'
sha=lambda b:hashlib.sha256(b).hexdigest()
def save(name,value):
    (OUT/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def paths():
    return sorted([p for folder in ['poc','prototype','delivery','scripts'] for p in (ROOT/folder).glob('*') if p.is_file()]+[ROOT/'PROJECT_CONTEXT.md',ROOT/'FACTORY_RULE_EVIDENCE.json',ROOT/'ROOF_GEOMETRY_ORACLES.json',ROOT/'ROOF_TEST_CONTRACT.json']+[p for folder in ['cover','metal'] for p in (ROOT/'verification'/folder).glob('snapshots.json')])
if '--baseline' in sys.argv:
    assert not (OUT/'baseline-sha256.json').exists(),'Refuse to overwrite baseline'
    BASE.mkdir(parents=True,exist_ok=True); rows=[]
    for p in paths():
        rel=p.relative_to(ROOT).as_posix(); target=BASE/rel;target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,target);rows.append({'path':rel,'sha256':sha(p.read_bytes())})
    save('baseline-sha256.json',rows)
    for name,args in [('preflight-status.txt',['status','--short']),('preflight.diff',['diff','--binary','--no-ext-diff']),('preflight-staged.diff',['diff','--cached','--binary','--no-ext-diff'])]:
        (OUT/name).write_bytes(subprocess.check_output(['git',*args],cwd=ROOT))
    save('preflight.json',{'root':str(ROOT),'branch':subprocess.check_output(['git','branch','--show-current'],cwd=ROOT,text=True).strip(),'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'acceptedArchive':'verification/stage13-p1/roofcalc-static-d2a5c3f8c29e52a54c6b3036.zip','acceptedSha256':sha((ROOT/'verification/stage13-p1/roofcalc-static-d2a5c3f8c29e52a54c6b3036.zip').read_bytes())})
    print('Baseline captured:',len(rows));sys.exit()
rows=json.loads((OUT/'baseline-sha256.json').read_text(encoding='utf-8'))
allowed={'prototype/physical-sheet-sim.html','prototype/roofing-language.mjs','prototype/workspace-ui.mjs'}
patch=[];changed=[];protected=[];external=[]
for row in rows:
    rel=row['path'];a=(BASE/rel).read_bytes();b=(ROOT/rel).read_bytes();assert sha(a)==row['sha256']
    if rel=='PROJECT_CONTEXT.md' and a!=b:
        # Main edited its canonical context during the interrupted task. Preserve it separately.
        external.append({'path':rel,'before':sha(a),'after':sha(b),'owner':'external concurrent canonical edit; excluded from task diff'})
        (OUT/'external-context.diff').write_text(''.join(difflib.unified_diff(a.decode('utf-8').splitlines(True),b.decode('utf-8').splitlines(True),fromfile='preflight/'+rel,tofile='external-current/'+rel)),encoding='utf-8')
        continue
    if rel=='scripts/check-stage14-integrity.py':continue
    if a!=b:
        assert rel in allowed,('Unauthorized delta',rel)
        changed.append({'path':rel,'before':sha(a),'after':sha(b)})
        patch.extend(difflib.unified_diff(a.decode('utf-8').splitlines(True),b.decode('utf-8').splitlines(True),fromfile='a/'+rel,tofile='b/'+rel))
    else:protected.append(row)
(OUT/'task.diff').write_text(''.join(patch),encoding='utf-8',newline='');save('source-sha256.json',changed);save('protected-sha256.json',protected)
build=json.loads((OUT/'build.json').read_text(encoding='utf-8'));app=OUT/'app';old=ROOT/'verification/stage13-p1/roofcalc-static-d2a5c3f8c29e52a54c6b3036.zip'
html=(app/'index.html').read_bytes().decode('utf-8');identity=hashlib.sha256((ROOT/'delivery/service-worker.js').read_bytes());identity.update(html.replace(build['version'],'__VERSION__').encode('utf-8'))
syntax=[]
for e in build['files']:
    if e['path'] not in ['index.html','sw.js']:identity.update(e['path'].encode());identity.update((app/e['path']).read_bytes())
    if e['path'].endswith(('.mjs','.js')):
        subprocess.run(['node','--check',str(app/e['path'])],check=True,capture_output=True);syntax.append(e['path'])
assert identity.hexdigest()[:24]==build['version']
inline='\n'.join(re.findall(r'<script type="module">(.*?)</script>',html,re.S))
subprocess.run(['node','--input-type=module','--check'],input=inline.encode('utf-8'),check=True,capture_output=True)
worker=json.loads(re.search(r'const BUILD = (.*);',(app/'sw.js').read_text(encoding='utf-8')).group(1));assert worker['version']==build['version']
assert {e['path'] for e in worker['resources']}=={e['path'] for e in build['files']}-{'sw.js'}
for e in worker['resources']:assert sha((app/e['path']).read_bytes())==e['sha256']
for row in changed:
    target=OUT/'final-source'/row['path'];target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/row['path'],target)
with zipfile.ZipFile(old) as z:
    delta=[e['path'] for e in build['files'] if z.read(e['path'])!=(app/e['path']).read_bytes()]
    assert set(delta)<=({'index.html','sw.js'}|allowed),delta
archive=OUT/('roofcalc-static-'+build['version']+'.zip')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for e in build['files']:
        b=(app/e['path']).read_bytes();assert sha(b)==e['sha256'] and len(b)==e['size'];info=zipfile.ZipInfo(e['path'],(2026,10,24,0,0,0));info.external_attr=0o644<<16;z.writestr(info,b,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(archive) as z:assert z.testzip() is None
save('integrity.json',{'protectedUnchanged':len(protected),'changedSources':changed,'runtimeDelta':delta,'contextChangedExternally':external,'snapshotsUnchanged':True,'buildVersion':build['version'],'buildIdentityRecomputed':True,'allPrecacheDigestsVerified':True,'syntaxChecked':syntax+['index.html inline module'],'archive':archive.name,'sha256':sha(archive.read_bytes()),'taskDiffSha256':sha((OUT/'task.diff').read_bytes())})
print(json.dumps({'protectedUnchanged':len(protected),'runtimeDelta':delta,'archive':archive.name}))
