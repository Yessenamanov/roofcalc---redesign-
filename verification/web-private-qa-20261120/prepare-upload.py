from pathlib import Path
from hashlib import sha256
import json
import zipfile

root = Path(__file__).parent
snapshot = root / 'https-preview'
manifest = json.loads((root / 'snapshot-manifest.json').read_text(encoding='utf-8'))
allowed = {entry['file']: entry['sha256'] for entry in manifest['files']}
assert len(allowed) == 90
actual = {p.relative_to(snapshot).as_posix() for p in snapshot.rglob('*') if p.is_file()}
assert actual == set(allowed) | {'_headers', '_redirects'}, actual - set(allowed)
for name, digest in allowed.items():
    assert sha256((snapshot / name).read_bytes()).hexdigest() == digest, name
for name in actual:
    assert not any(token in name.lower() for token in ('.git', '.env', '.rcpub', '.rcbackup', '.dpapi', '.rcl', '.rcr', '.exe', '.dll', 'studio', 'report', 'project-export'))
archive = root / 'RoofCalc_Web_Test_Upload.zip'
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
    for name in sorted(actual):
        z.write(snapshot / name, name)
with zipfile.ZipFile(archive) as z:
    assert set(z.namelist()) == actual
    for name in actual:
        assert z.read(name) == (snapshot / name).read_bytes()
result = {'file': archive.name, 'files': len(actual), 'sha256': sha256(archive.read_bytes()).hexdigest(), 'onlyApprovedSnapshot': True}
(root / 'upload-package.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps(result))
