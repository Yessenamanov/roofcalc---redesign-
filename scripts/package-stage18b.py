"""Deterministic candidate; exact ZIP/runtime/source diffs, SHA and replay proof."""
from pathlib import Path
import json,hashlib,zipfile,io,re,difflib,subprocess,sys
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage18b'
BASE=ROOT/'verification/length01/roofcalc-static-c9f78badb0af7679035500cf.zip'
sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha(BASE.read_bytes())=='becadaac9a3bcc57fff8485254510351205ff46726ec6ea14c4eaff34d08c99c'
build=json.loads((OUT/'build.json').read_text('utf-8-sig'));again=json.loads((OUT/'rebuild.json').read_text('utf-8-sig'));assert build['version']==again['version']
files={p.relative_to(OUT/'app').as_posix():p.read_bytes() for p in (OUT/'app').rglob('*') if p.is_file()}
copies={p.relative_to(OUT/'rebuild').as_posix():p.read_bytes() for p in (OUT/'rebuild').rglob('*') if p.is_file()};assert files==copies
with zipfile.ZipFile(BASE) as z:assert z.testzip() is None;before={n:z.read(n) for n in z.namelist()}
assert before.keys()==files.keys()
changed=sorted(n for n in files if files[n]!=before[n]);assert changed==['index.html','prototype/connected-stock-draft.mjs','prototype/connected-stock-ui.mjs','sw.js']
assert files['prototype/cover-layout.mjs']==before['prototype/cover-layout.mjs']
config=json.loads(re.search(r'const BUILD = (\{.*\});',files['sw.js'].decode()).group(1));assert config['version']==build['version']
for f in build['files']:assert sha(files[f['path']])==f['sha256'] and len(files[f['path']])==f['size']
for f in config['resources']:assert sha(files[f['path']])==f['sha256']
def archive(items):
 stream=io.BytesIO()
 with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for n,b in sorted(items.items()):
   info=zipfile.ZipInfo(n,(2026,10,26,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.create_system=3;info.external_attr=0o100644<<16;z.writestr(info,b,compresslevel=9)
 return stream.getvalue()
payload=archive(files);assert payload==archive(copies);name=f"roofcalc-static-{build['version']}.zip";(OUT/name).write_bytes(payload)
with zipfile.ZipFile(io.BytesIO(payload)) as z:assert z.testzip() is None;assert {n:z.read(n) for n in z.namelist()}==files
def diff(a,b,name,old=None):return ''.join(difflib.unified_diff(a.decode().splitlines(True),b.decode().splitlines(True),fromfile=old or 'a/'+name,tofile='b/'+name))
runtime=''.join(diff(before[n],files[n],n) for n in changed);(OUT/'runtime.diff').write_bytes(runtime.encode())
sourcePaths=['prototype/connected-stock-draft.mjs','prototype/connected-stock-ui.mjs','prototype/physical-sheet-sim.html']
source=''.join(diff((OUT/'source-before'/n).read_bytes(),(ROOT/n).read_bytes(),n) for n in sourcePaths)
(OUT/'source.diff').write_bytes(source.encode())
task=source+diff((OUT/'source-before/connected-stock.test.mjs').read_bytes(),(ROOT/'prototype/connected-stock.test.mjs').read_bytes(),'prototype/connected-stock.test.mjs')
if (OUT/'source-before/PROJECT_CONTEXT.md').exists():task+=diff((OUT/'source-before/PROJECT_CONTEXT.md').read_bytes(),(ROOT/'PROJECT_CONTEXT.md').read_bytes(),'PROJECT_CONTEXT.md')
for n in ['prototype/connected-stock-s12.test.mjs','scripts/check-stage18b-browser.mjs','scripts/check-stage18b-pdf.py','scripts/package-stage18b.py']:
 task+=diff(b'',(ROOT/n).read_bytes(),n,'/dev/null')
(OUT/'task.diff').write_bytes(task.encode())
taskReplay=OUT/'task-replay';taskReplay.mkdir(exist_ok=True)
starting={n:(OUT/'source-before'/n).read_bytes() for n in sourcePaths}
starting['prototype/connected-stock.test.mjs']=(OUT/'source-before/connected-stock.test.mjs').read_bytes()
if (OUT/'source-before/PROJECT_CONTEXT.md').exists():starting['PROJECT_CONTEXT.md']=(OUT/'source-before/PROJECT_CONTEXT.md').read_bytes()
added=['prototype/connected-stock-s12.test.mjs','scripts/check-stage18b-browser.mjs','scripts/check-stage18b-pdf.py','scripts/package-stage18b.py']
for n in added:
 p=taskReplay/n
 if p.exists():assert p.resolve().is_relative_to(taskReplay.resolve());p.unlink()
for n,b in starting.items():p=taskReplay/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
subprocess.run(['git','apply','--no-index',str(OUT/'task.diff')],cwd=taskReplay,check=True,capture_output=True)
assert all((taskReplay/n).read_bytes()==(ROOT/n).read_bytes() for n in [*starting,*added])
replay=OUT/'runtime-replay';replay.mkdir(exist_ok=True)
for n,b in before.items():p=replay/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
# Apply exact patch against extracted mandatory baseline. No Git index or repo writes.
subprocess.run(['git','apply','--no-index',str(OUT/'runtime.diff')],cwd=replay,check=True,capture_output=True)
assert {p.relative_to(replay).as_posix():p.read_bytes() for p in replay.rglob('*') if p.is_file()}==files
sourceReplay=OUT/'source-replay';sourceReplay.mkdir(exist_ok=True)
for n in sourcePaths:p=sourceReplay/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes((OUT/'source-before'/n).read_bytes())
subprocess.run(['git','apply','--no-index',str(OUT/'source.diff')],cwd=sourceReplay,check=True,capture_output=True)
assert all((sourceReplay/n).read_bytes()==(ROOT/n).read_bytes() for n in sourcePaths)
sourceBefore=json.loads((OUT/'source-before.json').read_text())
missing=[n for n in sourceBefore if not (ROOT/n).exists()]
if missing:
 assert '--review-snapshot' in sys.argv,'Full host source inventory unavailable; use explicit --review-snapshot for the bounded portable evidence bundle'
 assert all(n.startswith('scripts/') or n in ['poc/README.md','delivery/INSTALL.md'] for n in missing),missing
after={n:sha((ROOT/n).read_bytes()) for n in sourceBefore if (ROOT/n).exists()};delta=sorted(n for n in after if after[n]!=sourceBefore[n])
allowed=set(sourcePaths+['prototype/connected-stock.test.mjs','PROJECT_CONTEXT.md']);assert set(delta)<=allowed,delta
(OUT/'source-after.json').write_text(json.dumps(after,indent=2))
result={'status':'PASS','version':build['version'],'candidate':name,'sha256':sha(payload),'bytes':len(payload),'baselineSHA256':sha(BASE.read_bytes()),'runtimeFiles':len(files),'runtimeDelta':changed,'unchangedRuntimeFiles':len(files)-len(changed),'LENGTH01SHA256':sha(files['prototype/cover-layout.mjs']),'serviceWorkerResourceHashes':len(config['resources']),'twoBuildsByteIdentical':True,'zipBytesReproducible':True,'runtimeDiffReplayFiles':len(files),'sourceDiffReplay':True,'taskDiffReplay':True,'sourceDelta':delta,'preflightFilesChecked':len(after),'omittedHistoricalEvidenceFiles':missing,'newProductionDependencies':0}
(OUT/'package.json').write_text(json.dumps(result,indent=2)+'\n');(OUT/'SHA256SUMS.txt').write_text(sha(payload)+'  '+name+'\n')
print(json.dumps(result))
