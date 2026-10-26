"""Bundle only Stage14 evidence, excluding unrelated incoming WIP and browser caches."""
from pathlib import Path
import hashlib,json,zipfile,subprocess
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage14'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text(encoding='utf-8-sig'))
integrity=load(OUT/'integrity.json');version=integrity['buildVersion']
gates=['browser','compound-browser','edge-browser','browser-presentation','trim-browser','cold','update','print-matrix','numbers','replay']
for name in gates:assert load(OUT/(name+'.json'))['status']=='PASS',name
assert load(OUT/'edge-browser.json')['buildVersion']==version
assert load(OUT/'cold.json')['buildVersion']==version
assert load(OUT/'print-matrix.json')['buildVersion']==version
assert all(c['newVersion']==version for c in load(OUT/'update.json')['cases'])
assert integrity['protectedUnchanged']==77 and len(integrity['changedSources'])==3
for row in load(OUT/'protected-sha256.json'):assert sha((ROOT/row['path']).read_bytes())==row['sha256'],row['path']
for row in integrity['changedSources']:assert sha((ROOT/row['path']).read_bytes())==row['after'],row['path']
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==load(OUT/'preflight.json')['head']
for name in ['verification/cover.rar','verification/stage11-evidence.zip']:
    assert subprocess.check_output(['git','status','--short','--',name],cwd=ROOT,text=True).startswith(' D'),name
files={}
excluded={'app','baseline-app','replay','pwa'}
for p in OUT.rglob('*'):
    if not p.is_file():continue
    rel=p.relative_to(OUT)
    if rel.parts[0] in excluded:continue
    if p.name in {'failure.png','preflight.diff','preflight-staged.diff'}:continue
    if rel.parts[0]=='pdf-qa' and '-contact-' not in p.name:continue
    if p.suffix=='.zip' and p.name!=integrity['archive']:continue
    files['stage14/'+rel.as_posix()]=p.read_bytes()
for p in (ROOT/'scripts').glob('*stage14*'):
    if p.name=='check-stage14-pwa.mjs':continue # replaced diagnostic harness; not a passing gate
    files['scripts/'+p.name]=p.read_bytes()
files['stage14/request.md']=Path('C:/Users/ASUS/.codex/attachments/9deddb9d-615d-4ae7-b276-3713ea9e62c5/Вставленный текст.txt').read_bytes()
manifest=[{'path':n,'size':len(b),'sha256':sha(b)} for n,b in sorted(files.items())]
files['MANIFEST.json']=(json.dumps({'status':'VERIFIED LOCALLY / MAIN ACCEPTANCE PENDING','buildVersion':version,'files':manifest},ensure_ascii=False,indent=2)+'\n').encode('utf-8')
archive=ROOT/'verification/stage14-evidence.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=7) as z:
    for n,b in sorted(files.items()):
        info=zipfile.ZipInfo(n,(2026,10,24,0,0,0));info.external_attr=0o644<<16;z.writestr(info,b,compress_type=zipfile.ZIP_DEFLATED,compresslevel=7)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    for row in manifest:assert sha(z.read(row['path']))==row['sha256']
    assert sha(z.read('stage14/'+integrity['archive']))==integrity['sha256']
result={'status':'VERIFIED LOCALLY / MAIN ACCEPTANCE PENDING','archive':str(archive),'sha256':sha(archive.read_bytes()),'bytes':archive.stat().st_size,'files':len(files),'buildVersion':version,'runtimeZipSha256':integrity['sha256'],'gates':gates,'manifestAndZipCRCVerified':True}
(OUT/'delivery.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(result,ensure_ascii=False))
