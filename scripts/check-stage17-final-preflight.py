"""Freeze the existing working sources and verify both owner-pinned archives."""
from pathlib import Path
import hashlib, json, subprocess, zipfile
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
out = root / 'verification/stage17-final-corrective'
out.mkdir()  # Existing evidence must never be overwritten.
sha = lambda b: hashlib.sha256(b).hexdigest()
archives = [
    ('candidate', 'verification/stage17/roofcalc-static-7d84efc2b85d91f71bb670b8.zip', '4a34d78a72137004e669ac76bb8fe0762550f474f668bfe294279a8a0882246c'),
    ('accepted', 'verification/compatibility-d2-corrective-2026-10-25/roofcalc-static-4cc3bb749f253a1c313f4cc1.zip', 'fa8867606332dfa678f327dfaf8ed8d40c50c05b82615a0dd222a88f267724bc'),
]
verified = []
for name, path, expected in archives:
    archive = root / path
    assert sha(archive.read_bytes()) == expected
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        z.extractall(out / name)
        if name == 'candidate':
            for rel in z.namelist():
                if rel.startswith(('prototype/', 'poc/')):
                    assert z.read(rel) == (root / rel).read_bytes(), ('candidate drift', rel)
    verified.append(dict(name=name, path=path, sha256=expected))
files = [root / 'PROJECT_CONTEXT.md']
for folder in ['prototype', 'poc', 'scripts', 'delivery']:
    files.extend(p for p in (root / folder).rglob('*') if p.is_file())
rows = []
for p in files:
    rel = p.relative_to(root).as_posix()
    dest = out / 'source-before' / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(p.read_bytes())
    rows.append(dict(path=rel, sha256=sha(p.read_bytes())))
for name, args in [('status.txt', ['status', '--short']), ('working.diff', ['diff', '--binary']), ('staged.diff', ['diff', '--cached', '--binary'])]:
    (out / name).write_bytes(subprocess.check_output(['git', *args], cwd=root))
red = []
for name in ['roof.svg', 'F1-06-cut.svg']:
    p = root / 'verification/stage17' / name
    try:
        ET.parse(p)
        raise AssertionError('Expected the reported baseline XML failure')
    except ET.ParseError as e:
        assert 'undefined entity' in str(e)
        red.append(dict(file=name, result='XML FAIL (expected baseline defect)', error=str(e)))
assert '500 мм' not in (root / 'verification/stage17/F1-06-cut.svg').read_text('utf-8')
report = dict(root=str(root), branch=subprocess.check_output(['git', 'branch', '--show-current'], cwd=root, text=True).strip(), head=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(), archives=verified, files=rows, baselineRed=red, baselineF106MarkingDimensions=False)
(out / 'preflight.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({k: report[k] for k in ['branch', 'head', 'archives', 'baselineRed', 'baselineF106MarkingDimensions']}, ensure_ascii=False))
