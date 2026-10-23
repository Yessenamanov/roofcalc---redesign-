from pathlib import Path
import hashlib,json,subprocess
root=Path(__file__).resolve().parents[2];out=root/'verification/ui'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
owned=['PROJECT_CONTEXT.md','prototype/physical-sheet-sim.html','prototype/cover-print.mjs','prototype/serve-preview.mjs','prototype/workspace-ui.mjs']
baseline=json.loads((out/'baseline-sha256.json').read_text(encoding='utf-8-sig'))
protected=[]
for item in baseline:
    p=item['path']
    if p.startswith(('poc/','prototype/')) and p not in owned or p.endswith('.json'):
        after=sha(root/p)
        protected.append({'path':p,'before':item['sha256'],'after':after,'unchanged':after==item['sha256']})
assert all(p['unchanged'] for p in protected)
tracked=subprocess.check_output(['git','-c','core.quotePath=false','ls-files'],cwd=root).decode('utf-8').splitlines()
goldens=[]
for p in tracked:
    if p.endswith('.json') and p.startswith('verification/'):
        before=hashlib.sha256(subprocess.check_output(['git','show','HEAD:'+p],cwd=root)).hexdigest()
        after=sha(root/p);goldens.append({'path':p,'before':before,'after':after,'unchanged':before==after})
assert all(p['unchanged'] for p in goldens)
diff=subprocess.check_output(['git','diff','--binary','--',*owned[:-1]],cwd=root)
new=subprocess.run(['git','diff','--no-index','--binary','--','/dev/null',owned[-1]],cwd=root,stdout=subprocess.PIPE).stdout
(out/'own-changes.diff').write_bytes(diff+new)
sources={p:sha(root/p) for p in owned};(out/'source-sha256.json').write_text(json.dumps(sources,indent=2),encoding='utf-8')
report={'branch':subprocess.check_output(['git','branch','--show-current'],cwd=root).decode().strip(),'baselineHEAD':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root).decode().strip(),'ownedChanges':owned,'protectedCount':len(protected),'protectedUnchanged':True,'goldenJsonCount':len(goldens),'goldenJsonUnchanged':True,'protected':protected,'jsonFixtures':goldens,'snapshotS11Before':sha(out/'S11-before.json'),'snapshotS11After':sha(out/'S11-after.json'),'diffSha256':sha(out/'own-changes.diff'),'committed':False,'pushed':False,'deployed':False}
assert report['snapshotS11Before']==report['snapshotS11After']
(out/'integrity.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
(out/'git-status.txt').write_bytes(subprocess.check_output(['git','status','--short'],cwd=root))
print(json.dumps({k:v for k,v in report.items() if k not in ['protected','jsonFixtures']},ensure_ascii=False))
