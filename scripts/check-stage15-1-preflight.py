"""Freeze current source bytes, preserving all pre-existing WIP."""
from pathlib import Path
import hashlib,json,subprocess,shutil,zipfile
root=Path(__file__).resolve().parents[1]
out=root/'verification/stage15-1'
assert not out.exists(), 'Never overwrite the preflight'
sha=lambda b:hashlib.sha256(b).hexdigest()
accepted=root/'verification/stage15/roofcalc-static-72cb4609acff81cc08edd599.zip'
assert sha(accepted.read_bytes())=='d000beb20b47449198fc104aea3afbd5226e69fe12d2e0e225dd14c61780fbd1'
rows=json.loads((root/'verification/stage15/source-sha256.json').read_text('utf-8-sig'))
assert all(sha((root/r['path']).read_bytes())==r['after'] for r in rows if r['path']!='PROJECT_CONTEXT.md')
out.mkdir(parents=True)
files=[root/'PROJECT_CONTEXT.md']
for folder in ['prototype','poc','delivery','scripts']:
    files += [p for p in (root/folder).rglob('*') if p.is_file() and p.suffix in ['.mjs','.js','.html','.css','.json','.py','.md']]
manifest=[]
for p in files:
    rel=p.relative_to(root); dest=out/'baseline'/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dest)
    manifest.append({'path':rel.as_posix(),'sha256':sha(p.read_bytes())})
(out/'baseline-sha256.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
for name,args in [('git-status.txt',['status','--short']),('preflight.diff',['diff','--binary']),('staged.diff',['diff','--cached','--binary'])]:
    (out/name).write_bytes(subprocess.check_output(['git',*args],cwd=root))
with zipfile.ZipFile(accepted) as z:z.extractall(out/'baseline-app')
(out/'baseline-build.json').write_text((root/'verification/stage15/build.json').read_text('utf-8-sig'),encoding='utf-8')
print(json.dumps({'acceptedZipSHA':sha(accepted.read_bytes()),'sourceMatches':len(rows)-1,'canonicalContext':'v6.3 post-acceptance, intentionally differs','frozenFiles':len(manifest),'head':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()}))
