"""Exact corrective delta against the delivered Stage13 source/runtime."""
from pathlib import Path
import json,hashlib,difflib,zipfile,re,subprocess
root=Path(__file__).resolve().parents[1];out=root/'verification/stage13-p1';base=out/'baseline';app=out/'app'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text(encoding='utf-8-sig'))
def save(name,value):(out/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
allowed={'prototype/project-data.mjs','prototype/survey-draft.mjs','prototype/survey-ui.mjs','prototype/physical-sheet-sim.html','prototype/project-data.test.mjs','scripts/check-stage13-numbers.mjs','PROJECT_CONTEXT.md'}
added=['prototype/survey-confirmation.test.mjs','scripts/check-stage13-p1-browser.mjs','scripts/check-stage13-p1-integrity.py']
protected=[]
for row in load(out/'baseline-sha256.json'):
    if row['path'] in allowed or row['path'] in added:continue
    assert sha((root/row['path']).read_bytes())==row['sha256'],row['path'];protected.append(row)
patch=[];sources=[]
for name in sorted(allowed)+added:
    before=(base/name).read_bytes() if (base/name).exists() else b'';after=(root/name).read_bytes()
    if before==after:continue
    sources.append({'path':name,'before':sha(before) if before else None,'after':sha(after)})
    patch.extend(difflib.unified_diff(before.decode('utf-8').splitlines(True),after.decode('utf-8').splitlines(True),fromfile='a/'+name if before else '/dev/null',tofile='b/'+name))
(out/'corrective.diff').write_text(''.join(patch),encoding='utf-8',newline='');save('source-sha256.json',sources)
for name in [x['path']for x in sources if x['path'].endswith('.mjs')]:subprocess.run(['node','--check',str(root/name)],check=True,capture_output=True)
build=load(out/'build.json');entries={e['path']:e for e in build['files']};html=(app/'index.html').read_bytes().decode('utf-8')
inline='\n'.join(re.findall(r'<script type="module">(.*?)</script>',html,re.S));r=subprocess.run(['node','--input-type=module','--check'],input=inline,capture_output=True,text=True,encoding='utf-8');assert r.returncode==0,r.stderr
identity=hashlib.sha256((root/'delivery/service-worker.js').read_bytes());identity.update(html.replace(build['version'],'__VERSION__').encode())
for name in entries:
    if name not in ['index.html','sw.js']:identity.update(name.encode());identity.update((app/name).read_bytes())
assert identity.hexdigest()[:24]==build['version']
archive=out/('roofcalc-static-'+build['version']+'.zip')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=9)as z:
    for name,e in entries.items():
        data=(app/name).read_bytes();assert sha(data)==e['sha256'] and len(data)==e['size'];info=zipfile.ZipInfo(name,(2026,10,24,0,0,0));info.external_attr=0o644<<16;z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
old=root/'verification/stage13/roofcalc-static-167ffdc4e83519fd4ffb2c28.zip';assert sha(old.read_bytes())=='05e9d55862bae915290fe4c0fdb0384be4dd738ff9b96e0a4d5685f7274783a0'
with zipfile.ZipFile(old)as before,zipfile.ZipFile(archive)as after:
    assert set(before.namelist())==set(after.namelist())==set(entries);assert after.testzip()is None
    delta=[n for n in entries if before.read(n)!=after.read(n)]
    assert set(delta)=={'prototype/project-data.mjs','prototype/survey-draft.mjs','prototype/survey-ui.mjs','index.html','sw.js'},delta
    for name,e in entries.items():assert sha(after.read(name))==e['sha256']
    manifest=json.loads(next(s for s in after.read('sw.js').decode().splitlines()if s.startswith('const BUILD = '))[14:-1]);assert manifest['version']==build['version']
    assert {x['path']for x in manifest['resources']}==set(entries)-{'sw.js'}
    for e in manifest['resources']:assert sha(after.read(e['path']))==e['sha256']
save('package.json',{'archive':archive.name,'version':build['version'],'sha256':sha(archive.read_bytes()),'files':len(entries),'bytes':archive.stat().st_size,'runtimeDelta':delta,'allZipBytesAndPrecacheVerified':True})
save('integrity.json',{'protectedSourceUnchanged':protected,'runtimeUnchanged':len(entries)-len(delta),'sourceDeltaFiles':len(sources),'diffSha256':sha((out/'corrective.diff').read_bytes()),'inlineSyntax':True,'buildIdentity':True,'gitHead':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()})
print(json.dumps({'archive':archive.name,'sha256':sha(archive.read_bytes()),'runtimeDelta':delta,'protectedSources':len(protected),'sourceDeltaFiles':len(sources)}))
