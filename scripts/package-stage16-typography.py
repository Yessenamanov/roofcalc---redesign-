"""Freeze the print-only typography corrective and its measured PDF evidence."""
from pathlib import Path
import difflib, hashlib, json, shutil, subprocess, zipfile

root = Path(__file__).resolve().parents[1]
out = root / 'verification/stage16-pdf-typography'
sha = lambda b: hashlib.sha256(b).hexdigest()
load = lambda p: json.loads(p.read_text('utf-8-sig'))
save = lambda p, data: p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
runtime = {'prototype/cover-print.mjs'}
allowed = runtime
changed, protected, patch = [], [], []
for row in load(out / 'baseline-sha256.json'):
    rel = row['path']; before = (out / 'baseline' / rel).read_bytes(); after = (root / rel).read_bytes()
    assert sha(before) == row['sha256']
    if before == after:
        protected.append(row)
        continue
    assert rel in allowed, ('out of scope', rel)
    changed.append({'path': rel, 'before': sha(before), 'after': sha(after)})
    patch.extend(difflib.unified_diff(before.decode('utf-8').splitlines(True), after.decode('utf-8').splitlines(True), fromfile='a/' + rel, tofile='b/' + rel))
assert {r['path'] for r in changed} == allowed
for p in sorted((root / 'scripts').glob('*stage16-typography*')):
    rel = p.relative_to(root).as_posix(); data = p.read_bytes()
    assert not (out / 'baseline' / rel).exists()
    changed.append({'path': rel, 'before': None, 'after': sha(data)})
    patch.extend(difflib.unified_diff([], data.decode('utf-8').splitlines(True), fromfile='/dev/null', tofile='b/' + rel))
with (out / 'task.diff').open('w', encoding='utf-8', newline='') as f: f.write(''.join(patch))
save(out / 'source-sha256.json', changed); save(out / 'protected-sha256.json', protected)
for row in changed:
    p = out / 'final-source' / row['path']; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes((root / row['path']).read_bytes())
replay = out / ('diff-replay-' + sha((out / 'task.diff').read_bytes())[:12])
if not replay.exists():
    shutil.copytree(out / 'baseline', replay)
    subprocess.run(['git', 'apply', '--no-index', '--whitespace=nowarn', '--directory=' + replay.relative_to(root).as_posix(), str(out / 'task.diff')], cwd=root, check=True, capture_output=True)
for row in changed: assert sha((replay / row['path']).read_bytes()) == row['after']
pre = load(out / 'preflight.json')
assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip() == pre['head']
assert subprocess.check_output(['git', 'diff', '--cached', '--binary'], cwd=root) == (out / 'preflight-staged.diff').read_bytes()
build = load(out / 'build.json')
rebuilt = json.loads(subprocess.check_output(['node', str(replay / 'scripts/prepare-static.mjs'), str(replay / 'app')], cwd=root, text=True, encoding='utf-8'))
assert rebuilt['version'] == build['version'] and rebuilt['files'] == build['files']
browser = load(out / 'browser.json'); assert browser['status'] == 'PASS' and browser['version'] == build['version']
zoom = load(out / 'after-zoom.json'); assert zoom['status'] == 'NO_DOM_CLIPPING' and all(t['visible'] and t['receivesPointer'] for t in zoom['hitTargets'])
pdf = load(out / 'pdf-results.json'); assert pdf['status'] == 'PASS' and pdf['allCandidatePagesAtLeastNominal8pt']; assert load(out / 'matrix/print-matrix.json')['status'] == 'PASS'
archive = out / ('roofcalc-static-' + build['version'] + '.zip')
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
    for row in sorted(build['files'], key=lambda row: row['path']):
        data = (out / 'app' / row['path']).read_bytes(); assert sha(data) == row['sha256']
        info = zipfile.ZipInfo(row['path'], date_time=(2026, 10, 25, 0, 0, 0)); info.compress_type = zipfile.ZIP_DEFLATED; z.writestr(info, data)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None and len(z.namelist()) == 32
    for row in build['files']: assert sha(z.read(row['path'])) == row['sha256']
sw = (out / 'app/sw.js').read_text('utf-8'); manifest, _ = json.JSONDecoder().raw_decode(sw[sw.index('{"version":'):])
assert manifest['version'] == build['version']
for row in manifest['resources']: assert sha((out / 'app' / row['path']).read_bytes()) == row['sha256']
for row in build['files']:
    if row['path'].endswith(('.mjs', '.js')): subprocess.run(['node', '--check', str(out / 'app' / row['path'])], check=True, capture_output=True)
baseline_zip = root / 'verification/stage16-main-corrective/roofcalc-static-f1ec79d31fb3311b5e52b3e2.zip'
with zipfile.ZipFile(baseline_zip) as old, zipfile.ZipFile(archive) as new:
    assert set(old.namelist()) == set(new.namelist())
    delta = [name for name in sorted(old.namelist()) if old.read(name) != new.read(name)]
assert set(delta) == runtime | {'index.html', 'sw.js'}, delta
result = {'status': 'VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING', 'scope': 'CUT_TO_SIZE print typography; finite whole/edge/compound fixtures and standard6m regression', 'boundedAcceptanceChecksPass': True, 'pdfFontGate': 'PASS: minimum7.995pt (nominal8pt footer), normalized diagram labels8.5425pt', 'version': build['version'], 'zip': archive.name, 'sha256': sha(archive.read_bytes()), 'runtimeFiles': 32, 'runtimeDeltaFromBaseline': delta, 'protectedSourceFilesUnchanged': len(protected), 'sourceDiffReplayAndRebuildByteEquivalent': True, 'swResourcesChecked': len(manifest['resources']), 'head': pre['head'], 'commitPushDeployInstall': False, 'orderExportAllowed': False}
save(out / 'package.json', result)
(out / 'SHA256SUMS.txt').write_text(result['sha256'] + '  ' + archive.name + '\n', encoding='ascii')
(out / 'final-status.txt').write_bytes(subprocess.check_output(['git', 'status', '--short'], cwd=root))
print(json.dumps(result, ensure_ascii=False))
