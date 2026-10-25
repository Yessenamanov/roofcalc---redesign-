"""Package the bounded local UX delta; never stage, commit or touch installed data."""
from pathlib import Path
import difflib, hashlib, json, subprocess, zipfile, shutil

root = Path(__file__).resolve().parents[1]
out = root / 'verification/stage16'
load = lambda p: json.loads(p.read_text('utf-8-sig'))
sha = lambda b: hashlib.sha256(b).hexdigest()
save = lambda p, v: p.write_text(json.dumps(v, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
allowed = {'prototype/physical-sheet-sim.html', 'prototype/workspace-ui.mjs', 'prototype/standard-sheet-ui.mjs', 'prototype/cover-print.mjs'}
changed, protected, patch = [], [], []
for row in load(out / 'baseline-sha256.json'):
    rel = row['path']; before = (out / 'baseline' / rel).read_bytes(); after = (root / rel).read_bytes()
    assert sha(before) == row['sha256'], rel
    if before == after:
        protected.append(row)
        continue
    assert rel in allowed, ('unexpected source change', rel)
    changed.append({'path': rel, 'before': sha(before), 'after': sha(after)})
    patch.extend(difflib.unified_diff(before.decode('utf-8').splitlines(True), after.decode('utf-8').splitlines(True), fromfile='a/' + rel, tofile='b/' + rel))
assert {r['path'] for r in changed} == allowed
for p in sorted((root / 'scripts').glob('*stage16*')):
    rel = p.relative_to(root).as_posix(); after = p.read_bytes()
    assert not (out / 'baseline' / rel).exists(), rel
    changed.append({'path': rel, 'before': None, 'after': sha(after)})
    patch.extend(difflib.unified_diff([], after.decode('utf-8').splitlines(True), fromfile='/dev/null', tofile='b/' + rel))
with (out / 'task.diff').open('w', encoding='utf-8', newline='') as f:
    f.write(''.join(patch))
save(out / 'source-sha256.json', changed); save(out / 'protected-sha256.json', protected)
replay = out / ('diff-replay-' + sha((out / 'task.diff').read_bytes())[:12])
if not replay.exists():
    shutil.copytree(out / 'baseline', replay)
    subprocess.run(['git', 'apply', '--no-index', '--whitespace=nowarn', '--directory=' + replay.relative_to(root).as_posix(), str(out / 'task.diff')], cwd=root, check=True, capture_output=True)
for row in changed:
    assert sha((replay / row['path']).read_bytes()) == row['after'], row['path']
for r in changed:
    path = out / 'final-source' / r['path']; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes((root / r['path']).read_bytes())
preflight = load(out / 'preflight.json')
assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip() == preflight['head']
assert subprocess.check_output(['git', 'diff', '--cached', '--binary'], cwd=root) == (out / 'preflight-staged.diff').read_bytes()
build = load(out / 'build.json')
rebuilt = json.loads(subprocess.check_output(['node', str(replay / 'scripts/prepare-static.mjs'), str(replay / 'app')], cwd=root, text=True, encoding='utf-8'))
assert rebuilt['version'] == build['version']
assert rebuilt['files'] == build['files']
assert load(out / 'browser.json')['status'] == 'PASS'
assert load(out / 'browser.json')['build'] == build['version']
assert load(out / 'library.json')['status'] == 'PASS'
assert load(out / 'legacy/print-matrix.json')['status'] == 'PASS'
assert load(out / 'visual.json')['status'] == 'PASS'
assert load(out / 'numbers.json')['status'] == 'PASS'
assert load(out / 'pdf-results.json')['status'] == 'PASS'
archive = out / ('roofcalc-static-' + build['version'] + '.zip')
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
    for r in sorted(build['files'], key=lambda r: r['path']):
        body = (out / 'app' / r['path']).read_bytes(); assert sha(body) == r['sha256']
        info = zipfile.ZipInfo(r['path'], date_time=(2026, 10, 25, 0, 0, 0)); info.compress_type = zipfile.ZIP_DEFLATED; z.writestr(info, body)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None and len(z.namelist()) == 32
    for r in build['files']: assert sha(z.read(r['path'])) == r['sha256']
for r in build['files']:
    if r['path'].endswith(('.mjs', '.js')):
        subprocess.run(['node', '--check', str(out / 'app' / r['path'])], check=True, capture_output=True)
sw = (out / 'app' / 'sw.js').read_text(encoding='utf-8')
# The immutable manifest is the first JSON argument in the generated worker.
start = sw.index('{"version":'); decoder = json.JSONDecoder(); manifest, _ = decoder.raw_decode(sw[start:])
assert manifest['version'] == build['version']
for row in manifest['resources']:
    assert sha((out / 'app' / row['path']).read_bytes()) == row['sha256']
result = {'status': 'STAGE16_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING', 'version': build['version'], 'zip': archive.name, 'sha256': sha(archive.read_bytes()), 'runtimeFiles': 32, 'changedRuntimeSources': sorted(allowed), 'protectedFilesUnchanged': len(protected), 'swResourcesVerified': len(manifest['resources']), 'diffReplayByteEquivalent': True, 'replayRebuildAll32FilesEqual': True, 'head': preflight['head'], 'commitPushDeployInstall': False, 'orderExportAllowed': False, 'offcutReuse': 'OFF', 'releaseBlocker': 'supply-mode downgrade remains unresolved'}
save(out / 'package.json', result)
(out / 'SHA256SUMS.txt').write_text(result['sha256'] + '  ' + archive.name + '\n', encoding='ascii')
(out / 'final-status.txt').write_bytes(subprocess.check_output(['git', 'status', '--short'], cwd=root))
print(json.dumps(result, ensure_ascii=False))
