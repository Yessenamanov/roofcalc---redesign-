"""Package only this local outcome; no Git mutation, install, or publication."""
from pathlib import Path
import json,hashlib,shutil,difflib,subprocess,zipfile
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'verification/stage18a'
sha=lambda b:hashlib.sha256(b).hexdigest()
meta=json.loads((OUT/'runtime-package.json').read_text('utf-8'))
integrity=json.loads((OUT/'integrity.json').read_text('utf-8'));assert integrity['status']=='PASS' and integrity['build']==meta['build']
assert json.loads((OUT/'browser/results.json').read_text())['status']=='PASS'
assert json.loads((OUT/'browser/results-additional.json').read_text())['status']=='PASS'
assert json.loads((OUT/'pdf-results.json').read_text())['status']=='PASS'
assert json.loads((OUT/'independent-oracle.json').read_text())['status']=='PASS'
baseline=json.loads((OUT/'baseline-sha256.json').read_text())
added=['prototype/connected-stock-draft.mjs','prototype/connected-stock-ui.mjs','prototype/connected-stock.test.mjs',
       'scripts/check-stage18a-browser.mjs','scripts/check-stage18a-oracle.py','scripts/check-stage18a-pdf.py','scripts/check-stage18a-integrity.mjs','scripts/package-stage18a.py']
source=sorted(set(baseline)|set(added));delta=[];source_sha=[]
for rel in source:
    before=OUT/'source-before'/rel;after=ROOT/rel
    a=before.read_bytes() if before.exists() else b'';b=after.read_bytes()
    if a!=b:delta.append(rel)
    source_sha.append({'path':rel,'beforeSha256':sha(a) if before.exists() else None,'afterSha256':sha(b),'changed':a!=b})
    dest=OUT/'source-final'/rel;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(b)
for name in ['ROOF_GEOMETRY_ORACLES.json','ROOF_TEST_CONTRACT.json','FACTORY_RULE_EVIDENCE.json']:
    shutil.copy2(ROOT/name,OUT/'source-final'/name)

def diff_file(before,after,path):
    a=before.read_bytes().decode('utf-8').splitlines(True) if before.exists() else []
    b=after.read_bytes().decode('utf-8').splitlines(True)
    return ''.join(difflib.unified_diff(a,b,fromfile='a/'+path if before.exists() else '/dev/null',tofile='b/'+path))
task=''.join(diff_file(OUT/'source-before'/p,ROOT/p,p) for p in delta)
(OUT/'task.diff').write_bytes(task.encode('utf-8'))
runtime_paths=integrity['runtimeDelta']['changed']+integrity['runtimeDelta']['added']
(OUT/'runtime.diff').write_bytes(''.join(diff_file(OUT/'accepted'/p,OUT/'app'/p,p) for p in runtime_paths).encode('utf-8'))
# Replay both diffs onto their real baselines and compare every final byte.
for name,old,patch,paths,target in [('source-replay','source-before','task.diff',source,None),('runtime-replay','accepted','runtime.diff',[f.relative_to(OUT/'app').as_posix() for f in (OUT/'app').rglob('*') if f.is_file()],OUT/'app')]:
    replay=OUT/name
    if not replay.exists():
        shutil.copytree(OUT/old,replay)
        args=['git','apply','--check','--directory='+replay.relative_to(ROOT).as_posix(),str(OUT/patch)]
        subprocess.run(args,cwd=ROOT,check=True,capture_output=True)
        subprocess.run([x for x in args if x!='--check'],cwd=ROOT,check=True,capture_output=True)
    for rel in paths:assert (replay/rel).read_bytes()==((target or ROOT)/rel).read_bytes(),(name,rel)
(OUT/'diff-replay.json').write_text(json.dumps({'status':'PASS','sourceFiles':len(source),'runtimeFiles':36,'sourceDelta':delta,'runtimeDelta':runtime_paths},ensure_ascii=False,indent=2),encoding='utf-8')
(OUT/'source-sha256.json').write_text(json.dumps(source_sha,ensure_ascii=False,indent=2),encoding='utf-8')

oracle=json.loads((OUT/'independent-oracle.json').read_text('utf-8'))
table='| Скат | Карниз | Исходников | Закупка, м | Брутто, м² | Оставлено, м² | Нахлёст, м² | Удалено, м² |\n|---|---|---:|---:|---:|---:|---:|---:|\n'
for f in oracle['faces']:table+=f"| {f['faceId']} | {'→'.join(f['eave'])} | {f['count']} | {f['sourceLengthMm']/1000:g} | {f['grossAreaMm2']/1e6:g} | ≈{f['retainedMm2']/1e6:.9f} | ≈{f['lapMm2']/1e6:.9f} | ≈{f['removedMm2']/1e6:.9f} |\n"
report=f'''# Stage18A · локальная сдача Main\n\n`STAGE18A_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING`\n\n`ENGINEERING_VERIFIED_LOCALLY / HUMAN_UX_INTERNAL_ONLY`\n\nВыполнена одна полная S11 профлиста: 38 индивидуальных исходников 6000 мм, общий ledger, план по XYZ, четыре развёртки, физический раскрой, ведомость и печать из одного frozen snapshot.\n\n## Артефакты и границы\n\nRuntime: `{meta['runtimeZip']}`\nSHA-256: `{meta['runtimeSha256']}`\n\nИсходная Main-accepted Stage17 база: `roofcalc-static-518a31d9e274c993ddf59997.zip`, SHA-256 `54e3dccb0228e44f7a8b3225292b36c4dade78a96df034342b0a4df37585f60a`. Текущие runtime sources до задачи побайтно совпали с этой базой.\n\n`task.diff` содержит только изменения Stage18A к сохранённому исходному WIP; `runtime.diff` применим к принятому runtime Stage17. Оба diff применены к копиям baseline и побайтно сверены. `source-sha256.json` содержит before/after SHA, `protected-sha256.json` подтверждает неизменность 165 источников. В runtime изменены index.html, standard-sheet-ui.mjs и sw.js; добавлены два connected-stock модуля. Allowlist preview и builder расширены ровно этими модулями.\n\n## Числовой результат\n\n{table}\nВсего: **38 × 6000 мм = 228 м, 262,2 м² брутто**. Истинное покрытие ≈123,941125497 м²; retained ≈129,532491161; lap ≈5,591365664; removed ≈132,667508839 м². План 96 м² и сумма выбранных длин под размер 131,1 м не выдаются за закупку. Подробно по каждому исходнику: `all-38-sources.csv` и `independent-oracle.json`.\n\nF2-04: u=3300…4450, выбранные 4250 мм; A=(0;2475√2), B=(700;3000√2), C=(1150;2662,5√2). SOURCE_LENGTH=2,0125 м²; FINISH_LENGTH≈0,008463210; CONTOUR_TRIM≈0,367253584, две отдельные контурные области.\n\n## Проверка\n\n- Независимый Python oracle по XYZ и точному квадратичному полю Q(√d): у всех 38 retained+offcuts точно заполняют blank, внутренние пересечения нулевые, unique cover/lap точны. Все исходники сверены с неизменным Main oracle. 252 уникальных физических ID.\n- 19 focused Node PASS. Широкий запуск: 532 PASS / 4 HTTP EACCES / 7 SKIP; четыре HTTP-теста затем отдельно PASS вне sandbox с разрешённым loopback. Итог объединённой регрессии 536 PASS / 7 SKIP; это не два полных запуска.\n- h4492 → требуется ≈6014,820363, выбрано6020: отказ всей закупки без частичной ведомости/печати. Проверены точные6000, следующий grid, apex на границе, положительная узкая полоса, G=W/G=2W, G>2W, неверные ID/оси/контуры, пустые/hex/underflow поля, неизвестные правила, S12/S13/S20 отказ. S13 без ridge, S20 без F4.\n- Playwright с установленным Chrome: native click/fill/select/keyboard, synthetic context; S11 путь и trace, desktop1440/1024, mobile390/320, stale-инвалидация входов, выбранный лист/строка/PDF. Дополнительно реальный S19 22/132м/151,8м² и T17 6/36м/41,4м² с F1-06. Штатный source preview также вычисляет S11. Шесть standalone SVG: XML/parser/render PASS.\n- Zoom evidence: 720 CSS px reflow (эквивалент 1440 при 200%) + CDP pageScaleFactor=2. Нативный desktop browser zoom через меню Chrome отдельно не проверен.\n- D1/D2/CAS: 17 проверок прежних runtime listeners с synthetic ports PASS; native IndexedDB/project-store/survey checks в отдельном Chrome PASS. JSON round-trip7 записей; V1 downgrade supply-mode SAFE_STOP. Это не проверка настоящего профиля/данных владельца.\n- PDF: по44 страницы A4 landscape, все252 ID, min glyph height≈8pt, без одиночных переносов источников/выхода текста за лист. Все88 страниц отрендерены. Цвет/монохром просмотрены на контактных листах и крупно F2-04; raster channel spread grayscale=0. SVG pattern IDs печати отделены от экрана.\n- Main kit manifest36/36 PASS; SW hashes35/35; повторная сборка36/36 побайтно PASS.\n\n## Ревью и ограничения\n\nДва ограниченных независимых agent review по `code-review`: Standards и Spec. Ошибки пустого индивидуального выпуска и допуска в no-grid length validation исправлены и повторно проверены. Нет оставшихся подтверждённых findings в bounded delta. `REVIEW.md` фиксирует детали.\n\nДетектор Impeccable отметил два существовавших CSS предупреждения в HTML (табличный inset и shadow). Они вне diff Stage18A и не являются изменением новой геометрии или основанием для общего redesign.\n\nHUMAN UX оценён только исполнителем. Независимая Main/монтажная приёмка, физический принтер, SKU/kerf/замок/монтажная применимость UNKNOWN/NOT_VERIFIED. DRAFT+UNVERIFIED_PROFILE; orderExportAllowed=false, reuse OFF. Настоящие IndexedDB/PWA/установка не затронуты. Commit/push/merge/deploy/заказного экспорта нет. Старый WIP, удаления исторических архивов и другие файлы сохранены.\n\n**Следующий единственный шаг:** независимая Main acceptance. Stage18B/3D/release не начинались.\n\n## Воспроизведение\n\nВ корне исходного проекта: `node --test prototype/connected-stock.test.mjs`; `node scripts/check-stage18a-browser.mjs` (разрешённый localhost); `node scripts/check-stage18a-browser.mjs --additional`; `python scripts/check-stage18a-oracle.py`; bundled Python: `scripts/check-stage18a-pdf.py`; `node scripts/check-stage18a-integrity.mjs`.\n\n`source-final/` содержит конечные исходники. Новый unit-тест читает предоставленный Main oracle из `verification/stage18a/kit/.../data`; при запуске source-final отдельно скопировать туда эту неизменную fixture. `source-before/` сохраняет исходный локальный baseline. Evidence ZIP не является установщиком или разрешением release.\n'''
(OUT/'REPORT.md').write_text(report,encoding='utf-8')
(OUT/'REVIEW.md').write_text('''# Bounded review Stage18A\n\n## Standards\n\nПодтверждён P2: Number(value)===0 принимал пустые/hex/underflow индивидуальные параметры. Исправлено строгим zero grammar, сохранён валидатор maxParts; негативные unit-тесты и реальная UI-проверка пустого F1 PASS. Отдельное замечание о подмене выбранной длины без сетки на −1e−9 мм устранено строгим сравнением с выбором принятого core. Ревьюер повторил9 новых тестов: PASS.\n\n## Spec\n\nНезакрытых материальных нарушений контракта в bounded delta не найдено. Независимый reviewer проверил162 попарных пересечения частей38 источников: max intersection0, max численная ошибка баланса9,31e−10 мм². Основной Python oracle дополнительно подтвердил точные квадратичные разбиения.\n\n## Final corrective\n\nПечатные pattern IDs префиксованы print-, screen/print не имеют дубликатов ID. Это устраняет исчезновение штриховки при скрытом экранном SVG. Отдельный source-preview allowlist изменён ровно для двух новых модулей. Оба reviewer просмотрели corrective delta и не подтвердили оставшихся findings. Browser/PDF evidence выполнены основным исполнителем, не приписываются reviewer/Main.\n''',encoding='utf-8')
comparisons=[('01','S11_plan','browser/standalone-01-S11-plan.svg.png'),('02','S11_unfolded','browser/02-unfolded-F2.png'),('03','F2-04_source_cut','browser/F2-04-panel.png'),('04','T17_trapezoid_orientation','browser/04-T17-F1-06.png'),('05','desktop_connected','browser/desktop-plan-1440.png'),('06','mobile_sheet_navigation','browser/mobile-cut-390.png'),('07','print_sheet','pdf-render/S11-color/page-07.png'),('08','no_partial_purchase','browser/08-refusal-6020.png')]
html='''<!doctype html><meta charset="utf-8"><title>Stage18A · Main reference / candidate</title><style>body{font:16px/1.5 Segoe UI,sans-serif;margin:30px;background:#f3f6f7;color:#143349}section{border-top:1px solid #bbcbd4;padding:20px 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:24px}img{display:block;max-width:100%;max-height:700px;object-fit:contain;background:white}a{color:#185775}@media(max-width:800px){.pair{grid-template-columns:1fr}}</style><h1>Stage18A: эталон Main и реализация</h1><p>Слева авторский дизайн Main, справа реальные артефакты кандидата. Это не сравнение двух работающих S11 stock версий: принятая Stage17 база отказала S11 STANDARD_6000. Её фактический экран отказа: <a href="browser/before-unsupported-1440.png">baseline</a>. Геометрия кандидата исходит из расчётного snapshot, не из PNG.</p>'''
for number,title,candidate in comparisons:
    reference=f'kit/Stage18_Main_DesignKit/png/{number}_{title}.png';assert (OUT/candidate).exists()
    html+=f'<section><h2>{number} · {title}</h2><div class="pair"><div><h3>Эталон Main</h3><a href="{reference}"><img src="{reference}"></a></div><div><h3>Кандидат Stage18A</h3><a href="{candidate}"><img src="{candidate}"></a></div></div></section>'
html+='<p>Все четыре развёртки: '+ ' · '.join(f'<a href="browser/02-unfolded-F{i}.png">F{i}</a>' for i in range(1,5))+'</p>'
(OUT/'REFERENCE_COMPARISON.html').write_text(html,encoding='utf-8')
(OUT/'STATUS.txt').write_text('STAGE18A_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING\nENGINEERING_VERIFIED_LOCALLY / HUMAN_UX_INTERNAL_ONLY\n',encoding='utf-8')
(OUT/'final-status.txt').write_bytes(subprocess.check_output(['git','status','--short'],cwd=ROOT))
assert subprocess.check_output(['git','diff','--cached','--binary'],cwd=ROOT)==(OUT/'preflight-staged.diff').read_bytes()
excluded_dirs={'accepted','app','rebuild','source-replay','runtime-replay'}
excluded_names={'package.json','evidence-sha256.txt','evidence-manifest.json','review.diff','initial-snapshot.json','failure.png','browser-smoke-log.txt','preflight.diff','preflight-staged.diff'}
files=[p for p in OUT.rglob('*') if p.is_file() and not any(part in excluded_dirs for part in p.relative_to(OUT).parts) and p.name not in excluded_names and not p.name.endswith('-evidence.zip')]
entries=[{'path':p.relative_to(OUT).as_posix(),'sha256':sha(p.read_bytes()),'bytes':p.stat().st_size} for p in sorted(files)]
(OUT/'evidence-manifest.json').write_text(json.dumps({'files':entries},ensure_ascii=False,indent=2),encoding='utf-8');files.append(OUT/'evidence-manifest.json')
archive=OUT/'stage18a-evidence.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for p in sorted(files):
        info=zipfile.ZipInfo(p.relative_to(OUT).as_posix(),(2026,10,25,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o100644<<16;z.writestr(info,p.read_bytes())
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    for row in entries:assert sha(z.read(row['path']))==row['sha256']
result={**meta,'status':'STAGE18A_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING','evidenceZip':archive.name,'evidenceSha256':sha(archive.read_bytes()),'evidenceFiles':len(files),'evidenceBytes':archive.stat().st_size,'diffReplay':'PASS'}
(OUT/'package.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
(OUT/'evidence-sha256.txt').write_text(result['evidenceSha256']+'  '+archive.name+'\n'+meta['runtimeSha256']+'  '+meta['runtimeZip']+'\n',encoding='utf-8')
print(json.dumps(result,ensure_ascii=False))
