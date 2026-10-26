# Stage18A HUMAN UX / PRINT corrective

`STAGE18A_UX_CORRECTIVE_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING`

ENGINEERING: VERIFIED LOCALLY. HUMAN UX: INTERNAL VISUAL REVIEW COMPLETE; независимая Main/owner acceptance PENDING. Прикреплённый ZIP использован как визуальный референс; старые task-инструкции внутри архива не заменяют актуальный OWNER GO и PROJECT_CONTEXT v7.12.

## Результат

U18-1: полный физический исходник и увеличенный контур из одних snapshot-полигонов, без зеркалирования. На F2-04 крупные A/B/C и размеры от явно названных кромок. Для граничного треугольника с одной верхней точкой увеличенная область включает карниз. На mobile крупная схема прокручивается клавиатурой/вбок; размеры и действия доступны вне SVG.

U18-2: рядом с 38 листами и на первой странице PDF явно указано: «Расчёт по контуру скатов без добавленных свесов и отступов». Только validated S11 stock adapter. S19, T17 и CUT_TO_SIZE этого предупреждения не получают. Ненулевой свес по-прежнему отклоняется.

U18-3: первый уровень содержит форму, размеры и статус DRAFT, площади округлены с ≈. Точный ledger, исходные floating/rational координаты, SOURCE_LENGTH/FINISH_LENGTH/CONTOUR_TRIM, все 252 ID сохранены в раскрываемом разделе и полном печатном приложении. Геометрические линии не заявлены порядком станочных операций; 4250 / ≈4242,641 / ≈7,359 мм показаны раздельно.

Один выбранный ID проходит через план, развёртку, раскрой, ведомость и PDF. Переход F2-04 → F1 → F3 → F4 → F2 восстанавливает F2-04.

## Исходная база и кандидат

Root: `C:\Users\ASUS\Documents\ChatGPT\Калькулятор кровли`. Git `main`, HEAD `7f6248d45c1528f7bbc3b99b543d37aed7449daf`. Рабочее дерево было существенно изменено до задачи; исходный статус/diff сохранены. Staged не изменён.

Baseline: `roofcalc-static-12c64e4d81e5a4f2850a82c1.zip`

SHA-256: `6ab57d8e49d530c51036fcf2f80247cb8b7687108ff8f78b7f2cc92444a2773b`

Candidate: `roofcalc-static-02f35e0425cdb236db512c3c.zip`

SHA-256: `c4c5db1975627c70f4dd44d1b243d6e914b71d124bf5e34b4150c00947088d53`

Исходный runtime-diff: только `prototype/connected-stock-ui.mjs`; производные `index.html`/`sw.js`. `standard-sheet-ui.mjs` не менялся. 178 прочих preflight-файлов прежние, три числовых корневых оракула совпадают с baseline source-final. Store/DTO/D1/D2/JSON/geometry/материал/ledger/ID не менялись.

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
