"""Check final bytes and replay the corrective against the frozen preflight."""
from pathlib import Path
import hashlib,json,re,subprocess,shutil
root=Path(__file__).resolve().parents[1];out=root/'verification/stage15-1'
load=lambda p:json.loads(p.read_text('utf-8-sig'))
sha=lambda b:hashlib.sha256(b).hexdigest()
build=load(out/'build.json');version=build['version'];checks=[]
for row in build['files']:
    p=out/'app'/row['path'];assert sha(p.read_bytes())==row['sha256']
    if p.suffix in ['.mjs','.js']:subprocess.run(['node','--check',str(p)],check=True,capture_output=True)
html=(out/'app/index.html').read_text('utf-8');inline='\n'.join(re.findall(r'<script type="module">(.*?)</script>',html,re.S))
subprocess.run(['node','--input-type=module','--check'],input=inline.encode('utf-8'),check=True,capture_output=True)
worker=json.loads(re.search(r'const BUILD = (.*);',(out/'app/sw.js').read_text('utf-8')).group(1));assert worker['version']==version
for row in worker['resources']:assert sha((out/'app'/row['path']).read_bytes())==row['sha256']
for name in ['browser','cold','update']:
    r=load(out/(name+'.json'));assert r['status']=='PASS'
    if name=='browser':assert r['buildVersion']==version
    if name=='cold':assert r['version']==version
    if name=='update':assert all(c['newVersion']==version for c in r['cases'])
assert load(out/'legacy/print-matrix.json')['buildVersion']==version
assert load(out/'pdf-results.json')['status']=='PASS'
assert 'pass 513' in (out/'tests-final.txt').read_text('utf-8') and 'fail 0' in (out/'tests-final.txt').read_text('utf-8')
# Work only in this task's dedicated replay folder. Existing snapshots are never removed.
replay=out/'diff-replay-verified';assert not replay.exists(),'Never overwrite replay evidence'
for row in load(out/'baseline-sha256.json'):
    if 'stage15-1' in row['path']:continue
    dest=replay/row['path'];dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(out/'baseline'/row['path'],dest)
subprocess.run(['git','apply','--no-index','--whitespace=nowarn','--directory=verification/stage15-1/diff-replay-verified',str(out/'task.diff')],cwd=root,check=True,capture_output=True)
for row in load(out/'source-sha256.json'):assert sha((replay/row['path']).read_bytes())==row['after'],row['path']
assert subprocess.check_output(['git','diff','--cached'],cwd=root)==(out/'staged.diff').read_bytes()
result={'status':'PASS','version':version,'runtimeFiles':len(build['files']),'precacheDigests':len(worker['resources']),'syntaxAndInlineChecked':True,'diffReplayByteEquivalent':True,'sourceFilesReplayed':len(load(out/'source-sha256.json')),'stagedUnchanged':True}
(out/'integrity.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8');print(json.dumps(result))
