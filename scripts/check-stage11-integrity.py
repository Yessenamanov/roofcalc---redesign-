"""Stage11 exact source delta, protected bytes, syntax and deterministic ZIP."""
from pathlib import Path
import hashlib,json,subprocess,difflib,zipfile,re
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage11';BASE=OUT/'baseline'
sha=lambda b:hashlib.sha256(b).hexdigest()
load=lambda p:json.loads(p.read_text(encoding='utf-8-sig'))
def save(name,value):(OUT/name).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
before=load(OUT/'baseline-sha256.json')
allowed={'PROJECT_CONTEXT.md','poc/multi-slope-preview.mjs','prototype/connected-roof-draft.mjs','prototype/connected-roof-draft.test.mjs','prototype/cover-ui.mjs','scripts/check-odd-millimeters.mjs','scripts/check-calculation-regression.mjs'}
added=['prototype/odd-millimeters.test.mjs','scripts/check-stage11-numbers.mjs','scripts/check-stage11-oracle.py','scripts/check-stage11-browser.mjs','scripts/check-stage11-cold.mjs','scripts/check-stage11-integrity.py']
protected=[];sources=[];patch=[]
for path,expected in before.items():
    original=(BASE/path).read_bytes();current=(ROOT/path).read_bytes();assert sha(original)==expected
    if path not in allowed:assert sha(current)==expected,('Protected file changed',path)
    protected.append({'path':path,'before':expected,'after':sha(current),'unchanged':original==current,'authorized':path in allowed})
    if original!=current:assert path in allowed;sources.append(path)
sources+=added
for path in sources:
    a=(BASE/path).read_bytes() if path in before else b'';b=(ROOT/path).read_bytes()
    patch.extend(difflib.unified_diff(a.decode('utf-8').splitlines(True),b.decode('utf-8').splitlines(True),fromfile='a/'+path if a else '/dev/null',tofile='b/'+path))
(OUT/'task.diff').write_text(''.join(patch),encoding='utf-8',newline='')
save('source-sha256.json',[{'path':p,'before':before.get(p),'after':sha((ROOT/p).read_bytes())}for p in sources])
# Syntax is checked in the real runtime, including the shipped inline module.
checked=[]
for folder in ['poc','prototype','scripts','delivery']:
    for p in (ROOT/folder).glob('*'):
        if p.suffix not in ['.mjs','.js']:continue
        result=subprocess.run(['node','--check',str(p)],capture_output=True,text=True);assert result.returncode==0,(p,result.stderr);checked.append(str(p.relative_to(ROOT)))
html=(ROOT/'dist/index.html').read_bytes().decode('utf-8')
inline='\n'.join(re.findall(r'<script type="module">(.*?)</script>',html,re.S))
result=subprocess.run(['node','--input-type=module','--check'],input=inline,capture_output=True,text=True,encoding='utf-8');assert result.returncode==0,result.stderr
build=load(OUT/'build.json');expected={e['path']:e for e in build['files']}
assert {p.relative_to(ROOT/'dist').as_posix() for p in (ROOT/'dist').rglob('*') if p.is_file()}==set(expected)
identity=hashlib.sha256((ROOT/'delivery/service-worker.js').read_bytes())
identity.update(html.replace(build['version'],'__VERSION__').encode('utf-8'))
for name in expected:
    if name not in ['index.html','sw.js']:identity.update(name.encode('utf-8'));identity.update((ROOT/'dist'/name).read_bytes())
assert identity.hexdigest()[:24]==build['version'],'Build identity mismatch'
archive=OUT/('roofcalc-static-'+build['version']+'.zip')
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9)as z:
    for name,entry in expected.items():
        data=(ROOT/'dist'/name).read_bytes();assert sha(data)==entry['sha256'] and len(data)==entry['size']
        info=zipfile.ZipInfo(name,date_time=(2026,10,24,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o644<<16;z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(archive)as z:
    assert z.testzip()is None and z.namelist()==list(expected)
    for name,entry in expected.items():assert sha(z.read(name))==entry['sha256'] and len(z.read(name))==entry['size']
    worker=z.read('sw.js').decode();manifest=json.loads(next(s for s in worker.splitlines() if s.startswith('const BUILD = '))[14:-1])
    assert manifest['version']==build['version'] and {e['path']for e in manifest['resources']}==set(expected)-{'sw.js'}
    for entry in manifest['resources']:assert sha(z.read(entry['path']))==entry['sha256']
    accepted=ROOT/'verification/installer/roofcalc-static-afac4e74fd123e9fc89817bf.zip'
    with zipfile.ZipFile(accepted)as old:
        assert sha(accepted.read_bytes())=='a5670cbb5d18849ab22535276b2317dfb0f1111d3276b5a3f64fd860af6dfd78'
        assert set(old.namelist())==set(z.namelist())
        runtime_delta=[name for name in z.namelist()if old.read(name)!=z.read(name)]
        assert set(runtime_delta)=={'poc/multi-slope-preview.mjs','prototype/connected-roof-draft.mjs','prototype/cover-ui.mjs','index.html','sw.js'},runtime_delta
save('package.json',{'archive':archive.name,'version':build['version'],'files':len(expected),'size':archive.stat().st_size,'sha256':sha(archive.read_bytes()),'allZipBytesAndPrecacheVerified':True,'runtimeDeltaFromAcceptedStage10':runtime_delta})
save('integrity.json',{'protected':protected,'syntaxChecked':checked,'inlineModuleSyntax':True,'buildIdentityRecomputed':True,'sourceDeltaFiles':len(sources),'diffSha256':sha((OUT/'task.diff').read_bytes()),'gitHead':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'schemaAndStoreUnchanged':True})
print(json.dumps({'protectedUnchanged':sum(p['unchanged']for p in protected),'sourceDelta':len(sources),'syntax':len(checked)+1,'zip':archive.name,'sha256':sha(archive.read_bytes())}))
