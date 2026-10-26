from pathlib import Path
import hashlib, json, shutil, subprocess, zipfile
root=Path(__file__).resolve().parents[1]
out=root/'verification/stage17'
out.mkdir(exist_ok=True)
assert not (out/'preflight.json').exists(), 'preflight already frozen'
sha=lambda b:hashlib.sha256(b).hexdigest()
archive=root/'verification/compatibility-d2-corrective-2026-10-25/roofcalc-static-4cc3bb749f253a1c313f4cc1.zip'
assert sha(archive.read_bytes())=='fa8867606332dfa678f327dfaf8ed8d40c50c05b82615a0dd222a88f267724bc'
with zipfile.ZipFile(archive) as z:
    z.extractall(out/'accepted')
    for name in z.namelist():
        if name.startswith(('prototype/','poc/')) and name.endswith('.mjs'):
            assert (root/name).read_bytes()==z.read(name), ('baseline mismatch', name)
files=[root/'PROJECT_CONTEXT.md',*root.glob('*.json'),*root.glob('*.py')]
for folder in ['prototype','poc','scripts','delivery']:
    files.extend(p for p in (root/folder).rglob('*') if p.is_file())
rows=[]
for p in files:
    rel=p.relative_to(root).as_posix(); dest=out/'baseline'/rel
    dest.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(p,dest)
    rows.append({'path':rel,'sha256':sha(p.read_bytes())})
for name,args in [('preflight-status.txt',['status','--short']),('preflight.diff',['diff','--binary']),('preflight-staged.diff',['diff','--cached','--binary'])]:
    (out/name).write_bytes(subprocess.check_output(['git',*args],cwd=root))
report={'root':str(root),'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'branch':subprocess.check_output(['git','branch','--show-current'],cwd=root,text=True).strip(),'baselineZip':str(archive),'baselineSHA256':sha(archive.read_bytes()),'files':rows,'allowedExisting':['prototype/physical-sheet-sim.html','prototype/standard-sheet-ui.mjs','prototype/cover-print.mjs','scripts/prepare-static.mjs'],'allowedNew':['prototype/trapezoid-stock-draft.mjs','prototype/trapezoid-stock-ui.mjs','prototype/trapezoid-stock.test.mjs','scripts/*stage17*'],'publicationAllowed':False}
(out/'preflight.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'baselineVerified':True,'sourceFilesFrozen':len(rows),'head':report['head']}))
