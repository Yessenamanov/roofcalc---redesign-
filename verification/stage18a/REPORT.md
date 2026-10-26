# Stage18A · локальная сдача Main

`STAGE18A_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING`

`ENGINEERING_VERIFIED_LOCALLY / HUMAN_UX_INTERNAL_ONLY`

Выполнена одна полная S11 профлиста: 38 индивидуальных исходников 6000 мм, общий ledger, план по XYZ, четыре развёртки, физический раскрой, ведомость и печать из одного frozen snapshot.

## Артефакты и границы

Runtime: `roofcalc-static-12c64e4d81e5a4f2850a82c1.zip`
SHA-256: `6ab57d8e49d530c51036fcf2f80247cb8b7687108ff8f78b7f2cc92444a2773b`

Исходная Main-accepted Stage17 база: `roofcalc-static-518a31d9e274c993ddf59997.zip`, SHA-256 `54e3dccb0228e44f7a8b3225292b36c4dade78a96df034342b0a4df37585f60a`. Текущие runtime sources до задачи побайтно совпали с этой базой.

`task.diff` содержит только изменения Stage18A к сохранённому исходному WIP; `runtime.diff` применим к принятому runtime Stage17. Оба diff применены к копиям baseline и побайтно сверены. `source-sha256.json` содержит before/after SHA, `protected-sha256.json` подтверждает неизменность 165 источников. В runtime изменены index.html, standard-sheet-ui.mjs и sw.js; добавлены два connected-stock модуля. Allowlist preview и builder расширены ровно этими модулями.

## Числовой результат

| Скат | Карниз | Исходников | Закупка, м | Брутто, м² | Оставлено, м² | Нахлёст, м² | Удалено, м² |
|---|---|---:|---:|---:|---:|---:|---:|
| F1 | E0→E1 | 11 | 66 | 75.9 | ≈47.033333333 | ≈2.033333333 | ≈28.866666667 |
| F2 | E1→E2 | 8 | 48 | 55.2 | ≈17.732912247 | ≈0.762349498 | ≈37.467087753 |
| F3 | E2→E3 | 11 | 66 | 75.9 | ≈47.033333333 | ≈2.033333333 | ≈28.866666667 |
| F4 | E3→E0 | 8 | 48 | 55.2 | ≈17.732912247 | ≈0.762349498 | ≈37.467087753 |

Всего: **38 × 6000 мм = 228 м, 262,2 м² брутто**. Истинное покрытие ≈123,941125497 м²; retained ≈129,532491161; lap ≈5,591365664; removed ≈132,667508839 м². План 96 м² и сумма выбранных длин под размер 131,1 м не выдаются за закупку. Подробно по каждому исходнику: `all-38-sources.csv` и `independent-oracle.json`.

F2-04: u=3300…4450, выбранные 4250 мм; A=(0;2475√2), B=(700;3000√2), C=(1150;2662,5√2). SOURCE_LENGTH=2,0125 м²; FINISH_LENGTH≈0,008463210; CONTOUR_TRIM≈0,367253584, две отдельные контурные области.

## Проверка

- Независимый Python oracle по XYZ и точному квадратичному полю Q(√d): у всех 38 retained+offcuts точно заполняют blank, внутренние пересечения нулевые, unique cover/lap точны. Все исходники сверены с неизменным Main oracle. 252 уникальных физических ID.
- 19 focused Node PASS. Широкий запуск: 532 PASS / 4 HTTP EACCES / 7 SKIP; четыре HTTP-теста затем отдельно PASS вне sandbox с разрешённым loopback. Итог объединённой регрессии 536 PASS / 7 SKIP; это не два полных запуска.
- h4492 → требуется ≈6014,820363, выбрано6020: отказ всей закупки без частичной ведомости/печати. Проверены точные6000, следующий grid, apex на границе, положительная узкая полоса, G=W/G=2W, G>2W, неверные ID/оси/контуры, пустые/hex/underflow поля, неизвестные правила, S12/S13/S20 отказ. S13 без ridge, S20 без F4.
- Playwright с установленным Chrome: native click/fill/select/keyboard, synthetic context; S11 путь и trace, desktop1440/1024, mobile390/320, stale-инвалидация входов, выбранный лист/строка/PDF. Дополнительно реальный S19 22/132м/151,8м² и T17 6/36м/41,4м² с F1-06. Штатный source preview также вычисляет S11. Шесть standalone SVG: XML/parser/render PASS.
- Zoom evidence: 720 CSS px reflow (эквивалент 1440 при 200%) + CDP pageScaleFactor=2. Нативный desktop browser zoom через меню Chrome отдельно не проверен.
- D1/D2/CAS: 17 проверок прежних runtime listeners с synthetic ports PASS; native IndexedDB/project-store/survey checks в отдельном Chrome PASS. JSON round-trip7 записей; V1 downgrade supply-mode SAFE_STOP. Это не проверка настоящего профиля/данных владельца.
- PDF: по44 страницы A4 landscape, все252 ID, min glyph height≈8pt, без одиночных переносов источников/выхода текста за лист. Все88 страниц отрендерены. Цвет/монохром просмотрены на контактных листах и крупно F2-04; raster channel spread grayscale=0. SVG pattern IDs печати отделены от экрана.
- Main kit manifest36/36 PASS; SW hashes35/35; повторная сборка36/36 побайтно PASS.

## Ревью и ограничения

Два ограниченных независимых agent review по `code-review`: Standards и Spec. Ошибки пустого индивидуального выпуска и допуска в no-grid length validation исправлены и повторно проверены. Нет оставшихся подтверждённых findings в bounded delta. `REVIEW.md` фиксирует детали.

Детектор Impeccable отметил два существовавших CSS предупреждения в HTML (табличный inset и shadow). Они вне diff Stage18A и не являются изменением новой геометрии или основанием для общего redesign.

HUMAN UX оценён только исполнителем. Независимая Main/монтажная приёмка, физический принтер, SKU/kerf/замок/монтажная применимость UNKNOWN/NOT_VERIFIED. DRAFT+UNVERIFIED_PROFILE; orderExportAllowed=false, reuse OFF. Настоящие IndexedDB/PWA/установка не затронуты. Commit/push/merge/deploy/заказного экспорта нет. Старый WIP, удаления исторических архивов и другие файлы сохранены.

**Следующий единственный шаг:** независимая Main acceptance. Stage18B/3D/release не начинались.

## Воспроизведение

В корне исходного проекта: `node --test prototype/connected-stock.test.mjs`; `node scripts/check-stage18a-browser.mjs` (разрешённый localhost); `node scripts/check-stage18a-browser.mjs --additional`; `python scripts/check-stage18a-oracle.py`; bundled Python: `scripts/check-stage18a-pdf.py`; `node scripts/check-stage18a-integrity.mjs`.

`source-final/` содержит конечные исходники. Новый unit-тест читает предоставленный Main oracle из `verification/stage18a/kit/.../data`; при запуске source-final отдельно скопировать туда эту неизменную fixture. `source-before/` сохраняет исходный локальный baseline. Evidence ZIP не является установщиком или разрешением release.
