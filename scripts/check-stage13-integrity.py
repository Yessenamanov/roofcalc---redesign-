"""Pinned baseline, exact source patch, protected SHA and reproducible PWA ZIP."""
from pathlib import Path
import hashlib,json,subprocess,difflib,zipfile,re
root=Path(__file__).resolve().parents[1];out=root/'verification/stage13';base=out/'baseline'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text(encoding='utf-8-sig'))
def save(name,value):(out/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
allowed=set('''prototype/cover-print.mjs prototype/physical-sheet-sim.html prototype/project-data.mjs prototype/project-data.test.mjs prototype/project-form.mjs prototype/project-library.mjs prototype/project-store.mjs prototype/project-store.test.mjs prototype/rectangular-draft.mjs prototype/roofing-language.mjs prototype/roofing-language.test.mjs prototype/serve-preview.mjs prototype/workspace-ui.mjs scripts/prepare-static.mjs PROJECT_CONTEXT.md'''.split())
added='''prototype/project-form.test.mjs prototype/survey-draft.mjs prototype/survey-ui.mjs scripts/check-stage13-numbers.mjs scripts/check-stage13-browser.mjs scripts/check-stage13-cold.mjs scripts/check-stage13-pdf.py scripts/check-stage13-integrity.py'''.split()
baseline=load(out/'baseline-sha256.json');protected=[];changed=[];patch=[]
for entry in baseline:
    name=entry['path'];a=(base/name).read_bytes();b=(root/name).read_bytes();assert sha(a)==entry['sha256']
    if name not in allowed:assert a==b,('Protected source changed',name)
    protected.append({'path':name,'before':sha(a),'after':sha(b),'unchanged':a==b,'allowed':name in allowed})
    if a!=b:changed.append(name)
if (base/'PROJECT_CONTEXT.md').read_bytes()!=(root/'PROJECT_CONTEXT.md').read_bytes():changed.append('PROJECT_CONTEXT.md')
for name in changed+added:
    a=(base/name).read_bytes() if (base/name).exists() else b'';b=(root/name).read_bytes()
    patch.extend(difflib.unified_diff(a.decode('utf-8').splitlines(True),b.decode('utf-8').splitlines(True),fromfile='a/'+name if a else '/dev/null',tofile='b/'+name))
(out/'task.diff').write_text(''.join(patch),encoding='utf-8',newline='')
save('source-sha256.json',[{'path':p,'before':sha((base/p).read_bytes()) if (base/p).exists() else None,'after':sha((root/p).read_bytes())}for p in changed+added])
checked=[]
for folder in ['poc','prototype','scripts','delivery']:
    for p in (root/folder).glob('*'):
        if p.suffix not in ['.mjs','.js']:continue
        r=subprocess.run(['node','--check',str(p)],capture_output=True,text=True);assert r.returncode==0,(p,r.stderr);checked.append(str(p.relative_to(root)))
app=out/'app';html=(app/'index.html').read_bytes().decode('utf-8');inline='\n'.join(re.findall(r'<script type="module">(.*?)</script>',html,re.S))
r=subprocess.run(['node','--input-type=module','--check'],input=inline,capture_output=True,text=True,encoding='utf-8');assert r.returncode==0,r.stderr
build=load(out/'build.json');expected={e['path']:e for e in build['files']}
assert {p.relative_to(app).as_posix() for p in app.rglob('*') if p.is_file()}==set(expected)
identity=hashlib.sha256((root/'delivery/service-worker.js').read_bytes());identity.update(html.replace(build['version'],'__VERSION__').encode('utf-8'))
for name in expected:
    if name not in ['index.html','sw.js']:identity.update(name.encode('utf-8'));identity.update((app/name).read_bytes())
assert identity.hexdigest()[:24]==build['version'],'Build identity mismatch'
archive=out/('roofcalc-static-'+build['version']+'.zip')
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9)as z:
    for name,entry in expected.items():
        data=(app/name).read_bytes();assert sha(data)==entry['sha256'] and len(data)==entry['size']
        info=zipfile.ZipInfo(name,date_time=(2026,10,24,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o644<<16;z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(archive)as z:
    assert z.testzip()is None and z.namelist()==list(expected)
    for name,e in expected.items():assert sha(z.read(name))==e['sha256']
    worker=z.read('sw.js').decode();manifest=json.loads(next(s for s in worker.splitlines() if s.startswith('const BUILD = '))[14:-1])
    assert manifest['version']==build['version'] and {e['path']for e in manifest['resources']}==set(expected)-{'sw.js'}
    for e in manifest['resources']:assert sha(z.read(e['path']))==e['sha256']
save('package.json',{'archive':archive.name,'version':build['version'],'files':len(expected),'size':archive.stat().st_size,'sha256':sha(archive.read_bytes()),'allZipBytesAndPrecacheVerified':True})
save('integrity.json',{'protected':protected,'syntaxChecked':checked,'inlineModuleSyntax':True,'buildIdentityRecomputed':True,'sourceDeltaFiles':len(changed+added),'diffSha256':sha((out/'task.diff').read_bytes()),'gitHead':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'dbVersion':1,'projectSchemas':[1,2],'surveyVersion':1})
print(json.dumps({'protectedUnchanged':sum(x['unchanged']for x in protected),'sourceDelta':len(changed+added),'syntax':len(checked)+1,'zip':archive.name,'sha256':sha(archive.read_bytes())}))
