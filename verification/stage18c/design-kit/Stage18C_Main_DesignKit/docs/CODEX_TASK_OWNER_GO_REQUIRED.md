# STAGE 18C / S13 — PROPOSED CODEX TASK (OWNER GO REQUIRED)

**THIS DOCUMENT IS NOT AN IMPLEMENTATION GO.** Передача архивa для изучения сама по себе не разрешает работу, пока владелец явно не разрешил этот scope. После OWNER GO действовать WIP=1.

## GOAL

Локально реализовать целолистовую физическую раскладку всей шатровой S13 `STANDARD_6000` по одному существующему `CONNECTED_ROOF_DRAFT` без изменения геометрического ядра: 4 треугольных ската, одна общая вершина A, ни одного RIDGE, 6000×G blank каждого листа, реальные полигональные offcuts, все ID, информативная 2D, PDF и правильный полный отказ.

## FACTS

Прочитать `PROJECT_CONTEXT.md §0, §§1–5,8,11,15,16.10,18.5–18.6`, затем весь архив и независимые scripts. Действующий принятый baseline Stage18B `roofcalc-static-8fb4c162c0146563117345ef.zip` SHA `db16309c3197e6766bcaba7c6b49f54a175b36455ee9f195997c08b64f67f11d`. Корневая `dist/` в Windows старая Stage16 и не служит baseline. Тщательный read-only preflight actual Git/root/status/WIP/source SHA обязателен.

## SCOPE / MINIMUM DIFF

Только узкое расширение `prototype/connected-stock-draft.mjs` и `prototype/connected-stock-ui.mjs` существующим шаблоном S13, соответствующий guard/routing/helper texts в `prototype/physical-sheet-sim.html` либо реальном генераторе статического `index.html`, целевые tests, генерируемые `index.html/sw.js`. Верить реальному checkout о source path. Инвариант: **S11/S12 тексты про конёк остаются, S13 текст — «конька нет, вершина A»**. При необходимости изменить любое защищённое ядро — STOP, не делать «сопутствующий» рефакторинг.

## DO NOT CHANGE

`poc/geometry`, `multi-slope-preview`, `connected-roof-draft`, `required-cover`, `cover-layout` (LENGTH-01 byte-for-byte), профили металлочерепицы, stock прямоугольника/трапеции, data DTO, storage/library/CAS/D1/D2, SW logic, IndexedDB, реальные объекты, old `dist/`, offcut reuse, factory data, максимумы завода, схемы будущего S20/3D. Никакого commit/push/merge/deploy/install/миграции/очистки/release/order.

## ACCEPTANCE / NEGATIVE

1. P13 `10000×8000×3000 G1150 W1100 step10`: 10/8/10/8=36 source blanks, 216м, 248,4м²; `true cover≈96,647615158762`, retained≈100,990613495972, lap≈4,342998337210, removed≈147,409386504028 м², selected sum109,56м (НЕ source). Сверить **каждый sheetID** с JSON oracle.
2. N13 historical `12000×8000×3000`: base геометрия PASS, selected F2/F4 **6710 мм** → **entire stock FAIL**, никаких частичных списков/PDF.
3. h3316 PASS (max6000) против h3317 FAIL (max6010, F2/F4). Никаких произвольных epsilon.
4. L9950→34 sources, L9951→36; F1-10 P13 сохраняет 0,005м²/даёт 0,00125м² нового покрытия и риск крепления, без удаления покупки.
5. Ни RIDGE в S13, ни R0/R1 в UI/SVG/PDF, все HIP и directed eaves. Тот же sheetId во всех видах, x/y A/B/C совпадают с oracle.
6. Per-source Shapely or equivalent independent polygon subtraction: each `blank = kept + disjoint removed`; offcuts polygon and unique IDs, whole-roof union covers triangle faces, sideLap computed on union of previous physical footprint, reuse OFF.
7. Входовые невалидности, corruption, repeated stock application, product/wave direction unknown, nonzero eave/ridge, metal tile, joints/compound rows ⇒ safe explicit reject without stale UI/print.
8. Regression unaffected S11/S12 stock, S19, T17, LENGTH-01, JSON/CAS/D2, existing screens and both material selectors. Stale after changing `family/params/height/supply` clears print/list/draw.
9. Browser human path desktop/mobile 320/390 and 200% if actual browser accessible; PDF color + grayscale and standalone XML. Если localhost EACCES or browser admin-blocked, report `NOT_VERIFIED` instead of fake PASS. No artificial screenshot as geometry truth.

## VERIFICATION / STOP

Compare baseline SHA/unique diff, run `source/verify_main_s13_oracle.py` against actual S13 base, `source/verify_future_s13_stock.py` against **fresh** stock snapshot (if shapely not available, do not install external packages without allowed scope; distinguish missing evidence), negative tests h3317/default, all existing relevant tests, actual output bytes, 35 SW resource SHAs. No checkout overwrite of accumulated WIP. If any field of drawing/print cannot be derived from frozen snapshot, STOP rather than hardcoding SVG or oracle values in runtime.

## V2 SCOPE CLARIFICATION (MANDATORY)

**НЕ реализовывать «20 исходников» или переключатель «Базовый/Экономный» в этом Stage18C.** Отдельная математическая альтернатива доказана в `docs/04_PLANNED_MULTI_PIECE_DESIGN_ONLY.md` и `oracle/PLANNED_20_SOURCES_P13.json`, но это **проект будущего** и не разрешение менять source allocation, `offcutReuseAllowed`, DTO, расчётную ведомость/PDF или визуальные ID. Исходные 36 установленных sheetID сохраняются, текущая покупка в режиме `DEDICATED_ONE_SOURCE_PER_SHEET` = **36×6000**, не *глобально оптимальная*. Главный экран должен однозначно обозначать «Без совмещения деталей», если это легко делается локальным UI-текстом без расширения diff; иначе STOP с объяснением, не строить глобальный новый UI. НЕ активировать гипотетические карточки из `svg/13..16` в реальном продукте.

## DELIVER

A reproducible ZIP candidate, SHA-256, exact logical/runtime diff vs Stage18B, focused red/green test results, independent per-source oracle verification, JSON snapshot, SVG, PDF color+grayscale, mobile/desktop screen evidence, boundary failures, and read-only `dist/` status. Report actual proofs vs unavailable tests separately. Final `STAGE18C_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING`; stop. Do not start S20, compact PDF, 3D or release.
