"""Verify protected bytes, package the exact runtime, and produce a replayable diff."""
from pathlib import Path
import hashlib,json,subprocess,difflib,zipfile,shutil,re
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage15';BASE=OUT/'baseline'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text(encoding='utf-8-sig'))
save=lambda name,obj:(OUT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
pre=load(OUT/'preflight.json');assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==pre['head']
allowed={'prototype/physical-sheet-sim.html','prototype/cover-print.mjs','prototype/workspace-ui.mjs','prototype/project-data.mjs','prototype/survey-ui.mjs','scripts/prepare-static.mjs','PROJECT_CONTEXT.md'}
changed=[];protected=[];patch=[]
for row in load(OUT/'baseline-sha256.json'):
 rel=row['path'];a=(BASE/rel).read_bytes();b=(ROOT/rel).read_bytes();assert sha(a)==row['sha256']
 if a==b:protected.append(row);continue
 assert rel in allowed,('Unexpected task change',rel)
 changed.append({'path':rel,'before':sha(a),'after':sha(b)})
 patch.extend(difflib.unified_diff(a.decode('utf-8').splitlines(True),b.decode('utf-8').splitlines(True),fromfile='a/'+rel,tofile='b/'+rel))
assert len(protected)==81 and len(changed)==7
added=[ROOT/'prototype/standard-sheet-draft.mjs',ROOT/'prototype/standard-sheet-ui.mjs',ROOT/'prototype/standard-sheet-draft.test.mjs',OUT/'design-contract.md']+sorted((ROOT/'scripts').glob('*stage15*'))
for p in added:
 rel=p.relative_to(ROOT).as_posix();b=p.read_bytes();changed.append({'path':rel,'before':None,'after':sha(b)})
 patch.extend(difflib.unified_diff([],b.decode('utf-8').splitlines(True),fromfile='/dev/null',tofile='b/'+rel))
(OUT/'task.diff').write_bytes(''.join(patch).encode('utf-8'));save('source-sha256.json',changed);save('protected-sha256.json',protected)
# Additional accepted Stage14 protected references include the root numeric/factory oracles.
old_protected=[]
for row in load(ROOT/'verification/stage14/protected-sha256.json'):
 if row['path'] in allowed:continue
 assert sha((ROOT/row['path']).read_bytes())==row['sha256'],row['path'];old_protected.append(row)
save('accepted-protected-sha256.json',old_protected)
build=load(OUT/'build.json');app=OUT/'app';version=build['version']
for name in ['browser','numbers','cold','update']:
 r=load(OUT/(name+'.json'));assert r['status']=='PASS',name
 if name=='browser':assert r['buildVersion']==version
 if name=='cold':assert r['version']==version
 if name=='update':assert all(c['newVersion']==version for c in r['cases'])
assert load(OUT/'pdf-results.json')['status']=='PASS'
legacy=load(OUT/'legacy/print-matrix.json');assert legacy['status']=='PASS' and legacy['buildVersion']==version and len(legacy['cases'])==23
html=(app/'index.html').read_bytes().decode('utf-8');identity=hashlib.sha256((ROOT/'delivery/service-worker.js').read_bytes());identity.update(html.replace(version,'__VERSION__').encode('utf-8'))
syntax=[]
for e in build['files']:
 body=(app/e['path']).read_bytes();assert sha(body)==e['sha256'] and len(body)==e['size']
 if e['path'] not in ['index.html','sw.js']:identity.update(e['path'].encode());identity.update(body)
 if e['path'].endswith(('.mjs','.js')):
  subprocess.run(['node','--check',str(app/e['path'])],check=True,capture_output=True);syntax.append(e['path'])
assert identity.hexdigest()[:24]==version
inline='\n'.join(re.findall(r'<script type="module">(.*?)</script>',html,re.S));subprocess.run(['node','--input-type=module','--check'],input=inline.encode('utf-8'),check=True,capture_output=True)
worker=json.loads(re.search(r'const BUILD = (.*);',(app/'sw.js').read_text(encoding='utf-8')).group(1));assert worker['version']==version
assert {e['path'] for e in worker['resources']}=={e['path'] for e in build['files']}-{'sw.js'}
for e in worker['resources']:assert sha((app/e['path']).read_bytes())==e['sha256']
archive=OUT/('roofcalc-static-'+version+'.zip')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for e in build['files']:
  info=zipfile.ZipInfo(e['path'],(2026,10,25,0,0,0));info.external_attr=0o644<<16;z.writestr(info,(app/e['path']).read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(archive) as z:
 assert z.testzip() is None
 for e in build['files']:assert sha(z.read(e['path']))==e['sha256']
with zipfile.ZipFile(pre['acceptedArchive']) as z:
 runtime_delta=[e['path'] for e in build['files'] if e['path'] not in z.namelist() or z.read(e['path'])!=(app/e['path']).read_bytes()]
for row in changed:
 p=OUT/'final-source'/row['path'];p.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/row['path'],p)
save('integrity.json',{'status':'PASS','buildVersion':version,'protectedUnchanged':len(protected),'acceptedProtectedUnchanged':len(old_protected),'changedSources':changed,'runtimeDelta':runtime_delta,'runtimeFiles':len(build['files']),'syntaxChecked':syntax+['index.html inline module'],'buildIdentityRecomputed':True,'allPrecacheDigestsVerified':True,'archive':archive.name,'sha256':sha(archive.read_bytes()),'taskDiffSha256':sha((OUT/'task.diff').read_bytes())})
print(json.dumps({'status':'PASS','version':version,'protectedUnchanged':len(protected),'acceptedProtectedUnchanged':len(old_protected),'archive':archive.name,'sha256':sha(archive.read_bytes())}))
