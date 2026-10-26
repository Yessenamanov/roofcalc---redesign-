"""Reproducible local package. Checks scope, SHA, rebuild, and diff replay."""
from pathlib import Path
import hashlib,json,shutil,subprocess,zipfile,difflib
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'verification/stage18a-ux-corrective'
sha=lambda b:hashlib.sha256(b).hexdigest()
read=lambda p:json.loads(p.read_text('utf-8-sig'))
assert read(OUT/'browser/results.json')['status']=='PASS'
assert read(OUT/'browser/results-final-visual.json')['status']=='PASS'
assert read(OUT/'pdf-results.json')['status']=='PASS'
baseline=read(OUT/'baseline-source-sha256.json'); build=read(OUT/'build.json')
changed=[p for p,h in baseline.items() if sha((ROOT/p).read_bytes())!=h]
assert changed==['prototype/connected-stock-ui.mjs'],changed
assert subprocess.check_output(['git','diff','--cached','--binary'],cwd=ROOT)==(OUT/'preflight-staged.diff').read_bytes()
for p in ['ROOF_GEOMETRY_ORACLES.json','ROOF_TEST_CONTRACT.json','FACTORY_RULE_EVIDENCE.json']:
    assert (ROOT/p).read_bytes()==(ROOT/'verification/stage18a/source-final'/p).read_bytes()
runtime={p.relative_to(OUT/'app').as_posix():p for p in (OUT/'app').rglob('*') if p.is_file()}
runtime_delta=[p for p in runtime if runtime[p].read_bytes()!=(OUT/'baseline-app'/p).read_bytes()]
assert set(runtime_delta)=={'prototype/connected-stock-ui.mjs','index.html','sw.js'},runtime_delta
assert len(runtime)==36
for row in build['files']:assert sha(runtime[row['path']].read_bytes())==row['sha256']
rebuild=OUT/'rebuild'
subprocess.run(['node','scripts/prepare-static.mjs',str(rebuild)],cwd=ROOT,check=True,capture_output=True)
for rel,p in runtime.items():assert p.read_bytes()==(rebuild/rel).read_bytes()
new=['scripts/check-stage18a-ux-browser.mjs','scripts/check-stage18a-ux-pdf.py','scripts/package-stage18a-ux.py']
source=sorted(set(baseline)|set(new)); source_sha={}
for rel in source:
    target=OUT/'source-final'/rel;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes((ROOT/rel).read_bytes());source_sha[rel]=sha(target.read_bytes())
for rel in ['ROOF_GEOMETRY_ORACLES.json','ROOF_TEST_CONTRACT.json','FACTORY_RULE_EVIDENCE.json']:
    shutil.copyfile(ROOT/rel,OUT/'source-final'/rel)
def diff(a,b,rel):
    return ''.join(difflib.unified_diff(a.read_bytes().decode('utf-8').splitlines(True) if a.exists() else [],b.read_bytes().decode('utf-8').splitlines(True),fromfile='a/'+rel if a.exists() else '/dev/null',tofile='b/'+rel))
(OUT/'task.diff').write_bytes(''.join(diff(OUT/'source-before'/rel,ROOT/rel,rel) for rel in changed+new).encode('utf-8'))
(OUT/'runtime.diff').write_bytes(''.join(diff(OUT/'baseline-app'/rel,runtime[rel],rel) for rel in sorted(runtime_delta)).encode('utf-8'))
for name,old,patch,paths,target in [('source-replay','source-before','task.diff',source,ROOT),('runtime-replay','baseline-app','runtime.diff',runtime,OUT/'app')]:
    replay=OUT/name
    if replay.exists():raise RuntimeError('Refuse overwriting replay: '+str(replay))
    shutil.copytree(OUT/old,replay)
    args=['git','apply','--check','--directory='+replay.relative_to(ROOT).as_posix(),str(OUT/patch)]
    subprocess.run(args,cwd=ROOT,check=True,capture_output=True)
    subprocess.run([a for a in args if a!='--check'],cwd=ROOT,check=True,capture_output=True)
    for rel in paths:assert (replay/rel).read_bytes()==(target/rel).read_bytes(),rel
def archive(path,files):
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for rel,p in sorted(files.items()):
            info=zipfile.ZipInfo(rel,(2026,10,26,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o100644<<16;z.writestr(info,p.read_bytes())
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        for rel,p in files.items():assert z.read(rel)==p.read_bytes()
candidate=OUT/f"roofcalc-static-{build['version']}.zip";archive(candidate,runtime)
basefile=read(OUT/'preflight.json')['baseline'];shutil.copyfile(ROOT/'verification/stage18a'/basefile,OUT/basefile)
meta={'status':'STAGE18A_UX_CORRECTIVE_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING','baseline':read(OUT/'preflight.json'),'candidate':candidate.name,'candidateSha256':sha(candidate.read_bytes()),'build':build['version'],'runtimeFiles':len(runtime),'runtimeDelta':sorted(runtime_delta),'sourceDelta':changed,'addedEvidenceScripts':new,'protectedSourcesUnchanged':len(baseline)-len(changed),'sourceSHA256':source_sha,'rebuild':'36/36 byte-identical','diffReplay':'PASS','nodeTests':60,'d2HarnessTests':17,'d2Scope':'synthetic Node IDB/DOM adapters, not native browser IDB','pdfPages':83,'physicalIDs':252}
(OUT/'package.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8')
(OUT/'REPORT.md').write_text(f'''# Stage18A HUMAN UX / PRINT corrective

`STAGE18A_UX_CORRECTIVE_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING`

ENGINEERING: VERIFIED LOCALLY. HUMAN UX: INTERNAL VISUAL REVIEW COMPLETE; независимая Main/owner acceptance PENDING. Прикреплённый ZIP использован как визуальный референс; старые task-инструкции внутри архива не заменяют актуальный OWNER GO и PROJECT_CONTEXT v7.12.

## Результат

U18-1: полный физический исходник и увеличенный контур из одних snapshot-полигонов, без зеркалирования. На F2-04 крупные A/B/C и размеры от явно названных кромок. Для граничного треугольника с одной верхней точкой увеличенная область включает карниз. На mobile крупная схема прокручивается клавиатурой/вбок; размеры и действия доступны вне SVG.

U18-2: рядом с 38 листами и на первой странице PDF явно указано: «Расчёт по контуру скатов без добавленных свесов и отступов». Только validated S11 stock adapter. S19, T17 и CUT_TO_SIZE этого предупреждения не получают. Ненулевой свес по-прежнему отклоняется.

U18-3: первый уровень содержит форму, размеры и статус DRAFT, площади округлены с ≈. Точный ledger, исходные floating/rational координаты, SOURCE_LENGTH/FINISH_LENGTH/CONTOUR_TRIM, все 252 ID сохранены в раскрываемом разделе и полном печатном приложении. Геометрические линии не заявлены порядком станочных операций; 4250 / ≈4242,641 / ≈7,359 мм показаны раздельно.

Один выбранный ID проходит через план, развёртку, раскрой, ведомость и PDF. Переход F2-04 → F1 → F3 → F4 → F2 восстанавливает F2-04.

## Исходная база и кандидат

Root: `{ROOT}`. Git `main`, HEAD `{meta['baseline']['HEAD']}`. Рабочее дерево было существенно изменено до задачи; исходный статус/diff сохранены. Staged не изменён.

Baseline: `{meta['baseline']['baseline']}`

SHA-256: `{meta['baseline']['baselineSha256']}`

Candidate: `{candidate.name}`

SHA-256: `{meta['candidateSha256']}`

Исходный runtime-diff: только `prototype/connected-stock-ui.mjs`; производные `index.html`/`sw.js`. `standard-sheet-ui.mjs` не менялся. {meta['protectedSourcesUnchanged']} прочих preflight-файлов прежние, три числовых корневых оракула совпадают с baseline source-final. Store/DTO/D1/D2/JSON/geometry/материал/ledger/ID не менялись.

## Проверки

- 60/60 целевых Node tests PASS: S11/S19/T17, JSON/form/survey и исходные stock UX.
- 17/17 D2 harness PASS, включая CAS, stale, ошибки/pending saves и D1 safe refusal. Это synthetic Node IDB/DOM adapters с настоящими runtime-модулями.
- Chrome browser PASS: одинаковый snapshot до/после; обратные SVG преобразования восстанавливают физические A/B/C; связанный ID; клавиатура; 1440/1024/390/320 CSS px; 200% reflow/scale; открытие точных данных; stale; отказ всей крыши 6020; реальный участок длиной 1 мм с почти нулевой высотой; предупреждение только в нужном режиме.
- Финальный проверочный просмотр: все 38 crop bounds, треугольник включает карниз, keyboard scroll и повторная печать. Последняя после основного browser PASS правка меняла только print font и область увеличения граничных треугольников, не F2-04/выбор/инвалидацию.
- Цветная и grayscale PDF: по 83 страницы, 38 основных схем, полный ledger/252 ID. Text и vector paths совпадают. Все текстовые bbox внутри страниц. Минимальный извлечённый размер шрифта ≈7,995 pt (номинально 8 pt). 7 standalone SVG XML PASS. Grayscale raster chroma=0.
- Rebuild 36/36 byte-identical; runtime и source diff replay PASS. ZIP CRC/SHA проверены.
- Impeccable detector: `[]`.

S11 осталась 38 × 6000 = 228 м; брутто 262,2 м²; cover≈123,941125497; retained≈129,532491161; lap≈5,591365664; removed≈132,667508839 м². `orderExportAllowed=false`, offcut reuse OFF. Отказ h=4492 → 6020 не создаёт частичную закупку/PDF.

## Воспроизведение

Из корня исходного workspace:

1. `node scripts/prepare-static.mjs verification/stage18a-ux-corrective/app`
2. `node scripts/check-stage18a-ux-browser.mjs` (локальный HTTP 4394 + установленный Chrome; sandbox может требовать разрешение loopback)
3. `node scripts/check-stage18a-ux-browser.mjs --final-visual`
4. bundled Python: `scripts/check-stage18a-ux-pdf.py` (pdfplumber/Pillow/pypdf + pdftoppm)

Полные команды Node/D2 сохранены в regression/results.json. `task.diff` применяется к `source-before`, `runtime.diff` к ZIP baseline. Финальные источники и SHA находятся в source-final/package.json. Packaging скрипт намеренно отказывает перезаписи replay-папок.

## UNKNOWN / границы

Понимание схемы реальным пользователем и Main acceptance остаются PENDING. Физический принтер, реальный SKU/kerf/станочные проходы/допуски/монтаж не аттестованы. Native browser IDB не перепроверялась в corrective; D2 доказательство ограничено synthetic harness и неизменностью owning sources. 200% проверено CSS reflow + CDP page scale, не отдельным аппаратным browser-toolbar zoom. Настоящие профили/PWA/проекты не открывались. Нет commit/push/merge/deploy/install/миграции/очистки IDB/заказного экспорта. Stage18B/3D не начат.

STOP после локальной сдачи. Следующий шаг: независимая Main HUMAN UX acceptance.
''',encoding='utf-8')
html='''<!doctype html><html lang="ru"><meta charset="utf-8"><title>Stage18A corrective · до и после</title><style>body{font:16px/1.5 Segoe UI,sans-serif;margin:24px;background:#f3f6f7;color:#183b50}section{padding:24px 0;border-top:1px solid #b9ccd5}.pair{display:grid;grid-template-columns:1fr 1fr;gap:24px}img{max-width:100%;height:auto;background:white}a{color:#185775}@media(max-width:800px){.pair{grid-template-columns:1fr}}</style><h1>Stage18A: те же входные данные, новый UI/PRINT</h1><p>Локальная проверка исполнителя; Main acceptance pending. Размеры и физический snapshot до/после совпадают.</p>'''
for title,left,right in [('F2-04 · до / после','browser/before-F2-04-1440.png','browser/after-F2-04-1440.png'),('Референс Main / PDF кандидата','kit/Stage18_Main_DesignKit/png/03_F2-04_source_cut.png','pdf-render/color/F2-04.png'),('320 CSS px / 1024 CSS px','browser/after-F2-04-320.png','browser/after-F2-04-1024.png'),('Цвет / grayscale','pdf-render/color/F2-04.png','pdf-render/grayscale/F2-04.png')]:
    html+=f'<section><h2>{title}</h2><div class="pair"><a href="{left}"><img src="{left}"></a><a href="{right}"><img src="{right}"></a></div></section>'
html+='<section><h2>Вся крыша и четыре ската</h2><img src="pdf-render/color/plan.png"><div class="pair">'+''.join(f'<a href="browser/face-F{i}.png"><img src="browser/face-F{i}.png"></a>' for i in range(1,5))+'</div></section><p><a href="REPORT.md">Отчёт</a> · <a href="S11-color.pdf">Цветной PDF</a> · <a href="S11-grayscale.pdf">Grayscale PDF</a></p></html>'
(OUT/'BEFORE_AFTER.html').write_text(html,encoding='utf-8')
(OUT/'final-status.txt').write_bytes(subprocess.check_output(['git','status','--short'],cwd=ROOT))
excluded={'app','baseline-app','source-replay','runtime-replay','rebuild'}
files={p.relative_to(OUT).as_posix():p for p in OUT.rglob('*') if p.is_file() and not any(part in excluded for part in p.relative_to(OUT).parts) and p.name not in {'stage18a-ux-evidence.zip','evidence-sha256.txt','evidence-manifest.json'} and p.name!='failure.png'}
entries={rel:sha(p.read_bytes()) for rel,p in files.items()}
(OUT/'evidence-manifest.json').write_text(json.dumps(entries,ensure_ascii=False,indent=2),encoding='utf-8');files['evidence-manifest.json']=OUT/'evidence-manifest.json'
evidence=OUT/'stage18a-ux-evidence.zip';archive(evidence,files)
(OUT/'evidence-sha256.txt').write_text(sha(evidence.read_bytes())+'  '+evidence.name+'\n'+meta['candidateSha256']+'  '+candidate.name+'\n',encoding='utf-8')
print(json.dumps({k:meta[k] for k in ['status','candidate','candidateSha256','runtimeDelta','protectedSourcesUnchanged','rebuild','diffReplay']},ensure_ascii=False));print('Evidence SHA-256:',sha(evidence.read_bytes()),'bytes:',evidence.stat().st_size)
