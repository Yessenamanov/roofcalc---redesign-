# Stage18E S20: передача на независимую Main/CTO-приёмку

**STAGE18E_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING. RELEASE_STOP.** 26.10.2026.

После отдельного OWNER GO реализована локальная DRAFT-вертикаль S20: три физических кровельных ската F1/F2/F3, без четвёртого ската на левом фронтоне. Эталон: **30 отдельных исходников 6000×1150 мм, 180 м / 207 м²**. Производственное подтверждение, заказ, установка и release не разрешались и не выполнялись.

## Точные байты и исходное состояние

- Кандидат: `roofcalc-static-d79f5d345115c8326df0fc10.zip`, **236283 bytes**.
- SHA-256: `fee625fd1d738b2ca03162a86c8be82439f355f013b8c6c9b2b9ec6caf68cd02`.
- Main-accepted baseline Stage18D: `roofcalc-static-2207cab3ef38e43114cef6ab.zip`, SHA-256 `9fd87da2dc05c610f1cbe23aea75bfeab8934e5a6e59a37bfcf912e5729fab93`.
- DesignKit: пользовательский `roof_s20_stage18e_design.zip`, SHA-256 `08b949fd7d77de2b60282a91bc659d66db9c94f189f3f97ea79eaf79b81ff998`. Проверены все 32 записи manifest; прочитаны задание, ENGINEERING/HUMAN UX/risk contracts, оракулы, исходники проверщиков и девять макетов. Архив сам не являлся разрешением: основанием реализации был текущий явный OWNER GO.
- Реальный root: `C:\Users\ASUS\Documents\ChatGPT\Калькулятор кровли`; `main`, HEAD `7f6248d45c1528f7bbc3b99b543d37aed7449daf`. Прежний большой WIP сохранён. Фактический baseline проверялся по принятому ZIP, а не HEAD или старой root dist.

## Инженерное решение

Изменён существующий connected stock splitter, без второго движка или общей перестройки stock-архитектуры. S20 входит в явный allowlist. Число граней берётся из строго проверенного `templateInput`; для S20 дополнительно проверяются три грани, шесть исходных вершин и граф 1 RIDGE / 2 HIP / 5 EXTERIOR. Исходная геометрия, RequiredCover и LENGTH-01 не менялись.

На каждый цельный установленный sheet выделяется свой источник 6000×G с прежней схемой ID. Сохраняемый контур берётся из точного пересечения всей полосы, а не по её центру. Удаляемые области SOURCE_LENGTH / FINISH_LENGTH / CONTOUR_TRIM раздельны; каждый положительный полигон получает ID, нулевые области не создаются. Направление профиля/карниза и точные координаты остаются прежними. Полоса не заменяется bounding box, не вращается и не зеркалится.

Проверка geometryInput, направленных eaves, local charts, true surface scale, selected lengths, обязательного полного состава полос, площадей и ID сохранена. Добавлена проверка габаритов истинной развёртки S20. Любая деталь >6000 отвергает всю закупку: частичный ledger не возвращается и режим не переключается. 6000 мм остаётся ограничением stock-режима, не максимальной длиной завода.

S20 не создаёт source-allocation comparison. Фиксированный P13 `source-allocation-draft.mjs` и UI сравнения побайтно сохранены. Запросы co-cut, diagonal reuse, end-lap, металлочерепицы, изменённого контура/ненулевых дополнительных отступов в S20 stock отвергаются. Новых persisted DTO, режима снабжения, schema или миграции нет.

## Номинальный эталон и границы

L12000 / W8000 / r4000 / c3000 / h3000 мм; полная ширина 1150, рабочая 1100, шаг длины 10 мм, дополнительные свесы/верхние отступы 0.

| Показатель | Проверенный результат |
|---|---:|
| Скаты и детали | F1 трапеция 11; F2 треугольник 8; F3 трапеция 11 |
| Источники | 30 отдельных 6000×1150 |
| Закупка | 180 м / 207 м² |
| Сумма выбранных индивидуальных длин | 120550 мм; не закупочный метраж |
| Истинное покрытие | ≈121,970562748477 м² |
| Сохраняемый металл | ≈127,266245580277 м² |
| Боковой нахлёст | ≈5,295682831800 м² |
| Номинальное удаление | ≈79,733754419723 м² |
| Полные физические sheet/source/offcut/cut ID | 172 уникальных |
| Граф | 1 RIDGE, 2 HIP, 5 EXTERIOR |

R0–R1 является коньком. E1–R1 и E2–R1 являются HIP. Три карниза: E0→E1, E1→E2, E2→E3. E0–R0 и E3–R0 являются свободными наклонными внешними краями. E0–E3 обозначен как фронтонная граница в плане, а не карниз или четвёртый скат; это не дополнительное ребро физического roof ledger.

| Вход при остальных эталонных параметрах | Максимальная выбранная длина | Результат |
|---|---:|---|
| h3000 / c3000 | 5000 | 30 источников |
| h4472 | 6000 | вся закупка доступна как DRAFT |
| h4473 | 6010 | whole-roof STOP |
| c5196 при h3000 | 6000 | вся закупка доступна как DRAFT |
| c5200 при h3000 | 6010 | whole-roof STOP |

Для изменённых r/W/G/рабочей ширины число и длины вычисляются заново. 30 не является фиксированной константой семейства. Проверен отдельный случай рабочей ширины 1150; он не подменяет номинальный 1150/1100.

Очень узкий положительный случай L12151: F1-12 сохраняет 2167,5 мм² металла, новое покрытие ≈0,833333 мм², истинный локальный треугольник [(0,0),(51,0),(0,85)], выбранная длина 90 мм. Он и соответствующая деталь F3 не удаляются из результата и требуют отдельных шестиметровых исходников. Возможность крепления не подтверждена.

## Реальный UX и печать

Основной ответ показывает три ската, 30 источников, 180 м / 207 м² и предварительный статус. На плане есть один конёк, две вальмы, три зелёных карниза и два отличимых свободных края; слева подписан фронтон. Выбор/фильтры содержат F1/F2/F3, без F4. План, развёртка, cut card и ведомость используют один и тот же sheetID.

На 1440/390/320 px проверены native keyboard face selection и Enter по листу, все 30 source/card/schedule связи, текстовая разметка вне SVG не меньше 14 px и отсутствие глобального горизонтального overflow. Отдельная большая схема на mobile может прокручиваться внутри собственной рамки, но ключевые размеры доступны текстом. Проверен layout, эквивалентный 200% desktop zoom: 720 CSS px для desktop 1440. **Native OS/browser zoom отдельно не проверялся**; этот результат не выдаётся за такой тест.

Любое изменение входа очищает старый snapshot, SVG, карточки и print root; печать отключается до пересчёта. h4473/c5200 показывают 6010 и whole-roof отказ, без частичных строк и без автоматического переключения на CUT_TO_SIZE. Крайние детали помечены как не подтверждённые для крепления. Для S20 co-cut UI отсутствует.

Цветной и grayscale PDF: **по 66 страниц A4 landscape**, самодостаточная первая страница с итогом 30 / 180 м / 207 м², тремя карнизами, нулевыми отступами и запретом заказа. Далее прежняя подробная структура с планом, тремя развёртками, 30 рабочими source/cut pages и полным техническим appendix. Все 172 ID присутствуют; выбранный F2-04 совпадает с экраном. F4, P13-SRC и подсказки про прокрутку в PDF отсутствуют.

Все страницы отрендерены. Текст внутри A4, минимум ≈8 pt; тексты и векторная геометрия color/gray совпадают, grayscale растры не содержат цвета. Сохранены contact sheets и крупные страницы первой ведомости/F2-04/F1-11. Физический принтер не проверялся. Глобальный redesign/compact PDF не выполнялся; 66 страниц являются измеренным результатом текущего подробного приложения, а не обещанным объёмом любого S20.

**66 standalone SVG XML-valid**: план, три истинные развёртки, весь источник и увеличение для всех 30 деталей, два SVG для тонкого F1-12. Для всех точек разметки проверено обратное преобразование SVG→physical coordinates с ошибкой <1e-8 мм.

## Фактическая верификация и ограничения доказательств

- **33/33** новых S20 Node-теста. Включены 28 повреждений исходного snapshot, отсутствующая F2/ложная F4, граф, XYZ, eave/ориентация/масштаб, недостаточный center cut, ID/контуры/длины, NaN/Infinity, end-lap, co-cut, reuse/order flags и ошибочная coverage; отдельно материал/отступы/неполные boundaries/повторный stock, асимметрия и тонкая полоса.
- Полный локальный Node gate: **623 теста, 616 PASS, 7 SKIP, 0 FAIL**. SKIP относятся к прежним opt-in/browser gates и не считаются выполненными. После исправления malformed-geometry guard повторены focused S12/S20 40/40, затем весь gate. Финальная дополнительная правка касалась только текста предупреждения крайних S20 деталей и проверена финальным browser/PDF gate; расчётные байты после полного Node gate не менялись.
- Предоставленный Main design verifier запущен без изменения oracle. Provided `verify_future_s20_stock.py` проверил actual runtime nominal source polygons и все 172 ID. Собственный независимый Python/Shapely checker из XYZ заново построил полигоны всех полос в шести случаях: nominal, h4472, c5196, asymmetric r3500/c2500, thin L12151, working1150. Per-source kept+disjoint removed=6000×G, face union=cover, retained=cover+lap проверены. Численный area epsilon 2e-5 мм² не является производственным допуском.
- **12/12** дополнительных повреждённых runtime source snapshots отвергнуты предоставленным независимым checker. По каждому nominal source есть `source-balances.csv` и `oracle.json`.
- S11/S12/P13 полные snapshots deep-equal принятому Stage18D. P13 comparison совпадает с accepted co-cut и остаётся AVAILABLE_TEST_ONLY только для своего фиксированного входа. Исторический S13 12×8×3 продолжает отвергать 6710. S19 22/132м/151,8м² и T17 6/36м/41,4м² подтверждены Node и Chrome. S20 CUT_TO_SIZE сохранён.
- Печатные DOM S11/S12/P13 при том же выбранном F2-04 byte-equal baseline ZIP, проверены в одном реальном Chrome. Это не замена проверки PDF S20, которая выполнена отдельно.
- Browser проверял именно final packaged bytes на `/` и `/app/`: SHA всех 38 ресурсов, browser/Node snapshot equality, все ID, desktop/mobile/stale/boundaries, без page errors и внешних HTTP запросов. Synthetic IndexedDB: **13 project-store +6 survey-store PASS** в disposable context; реальная база/установка не открывалась.
- Две сборки побайтно одинаковы. ZIP использует фиксированные порядок/время/атрибуты, CRC и SHA всех файлов проверены. **37 SW resource hashes** проверены. Runtime/source/task diff действительно применены через `git apply --no-index` к сохранённым основаниям и полностью воспроизвели целевые байты.

При первом общем gate обнаружен настоящий corrective: вычисление числа граней обращалось к `.model.faces` до проверки malformed input. Исправлено через safe lookup и прежний StockInputError. Тестовые assertions не ослаблены. При первом browser replay тест не сбрасывал r/c после S12; это была ошибка QA-конфигурации, исправлена явным вводом r4000/c3000, без изменения поведения приложения. Затем тест тонкой детали выявил, что предупреждение по общей ширине не охватывало почти полностью перекрытую крайнюю полосу; предупреждение теперь применяется ко всем крайним S20 деталям, не вводя монтажных порогов и не меняя закупку.

Impeccable detector сохранил две старые warnings в неизменённом CSS HTML: tablewrap padding и colored glow. CSS в task diff не менялся; эти предупреждения не стали поводом расширять scope. Изменённый JS UI визуально проверен вместе с desktop/mobile и PDF. Это evidence Codex, **не Main acceptance**.

## Diff, WIP и защищённые границы

Runtime ZIP содержит те же 38 файлов. Изменены только `prototype/connected-stock-draft.mjs`, `prototype/connected-stock-ui.mjs`, generated `index.html` и `sw.js`; **остальные 34 файла побайтно совпадают с Stage18D**, новых runtime файлов нет.

Authoring runtime изменён только в трёх разрешённых файлах: stock draft, stock UI и HTML маршрутизации/справки. Builder и SW template не менялись. Два существующих теста обновлены только в устаревшей проверке, которая ожидала UNSUPPORTED для S20; независимые новые S20 tests заменяют эту прежнюю границу. Остальные прежние tests сохранены. Canonical PROJECT_CONTEXT обновлён до 7.25 с различением local verification и Main pending.

Переданы `runtime.diff`, `source.diff`, `task.diff`, `source-before`, preflight status/diffs/SHA и protected runtime SHA. Diff от Git HEAD содержит исторический WIP и поэтому не является delta этой задачи.

LENGTH-01 SHA-256: `4e3545fef2955bb9fabf2284e1ed43937bd2f3dd3d821cf5759a066f2a5888c5`.

HEAD, staged contents и все 32 файла старой корневой dist сохранены. Не менялись POC05/connected-roof/RequiredCover/CoverLayout, SKU/rules, P13 source allocation, persisted DTO/project store/library/IndexedDB/CAS/D1/D2 и PWA механизм. Никаких commit/push/merge/deploy, установки/обновления PWA, реальных data changes, продуктовых миграций, удаления объектов или заказного экспорта.

## Что остаётся UNKNOWN

Точный SKU и наличие шестиметрового материала; применимый разрешённый способ/последовательность реза; kerf и торцевые припуски; обработка/защита кромок; ограничения замков и стороны профилирования; допустимость крепления/опирания крайних узких деталей; фактические нагрузки, обмеры объекта, монтаж и внешний вид; стоимость и сроки. Ни полигональный баланс, ни эта сборка не дают производственного разрешения. `DRAFT + UNVERIFIED_PROFILE`, `offcutReuseAllowed=false`, `orderExportAllowed=false` остаются обязательными.

D1 полный backup/downgrade реальной установки, native OS zoom, независимый Main Chrome, физический принтер и практическое понимание монтажником не доказаны этой работой. Это не закрывает существующие release gates.

## Воспроизведение и переносимый комплект

Из project root:

```powershell
node scripts/prepare-static.mjs verification/stage18e/app > verification/stage18e/build.json
node scripts/prepare-static.mjs verification/stage18e/rebuild > verification/stage18e/rebuild.json
node --test prototype/connected-stock-s20.test.mjs
node scripts/check-stage18e-numbers.mjs
node scripts/check-stage18e-browser.mjs
python -m pip install --target verification/stage18e/qa-deps shapely==2.2.0 numpy==2.5.4
$env:PYTHONPATH=(Resolve-Path verification/stage18e/qa-deps).Path
python -X utf8 verification/stage18e/design/source/verify_main_s20_oracle.py
python -X utf8 verification/stage18e/design/source/verify_future_s20_stock.py verification/stage18e/S20-snapshot.json
python -X utf8 scripts/check-stage18e-oracle.py
python scripts/check-stage18e-pdf.py
python scripts/package-stage18e.py --bundle
```

Для Chrome QA нужен localhost и пути bundled Playwright/локального Chrome из скрипта. Для PDF verifier использованы bundled Python 3.12, pypdf/pdfplumber/Pillow и Poppler. Shapely 2.2.0/numpy 2.5.4 доступны локально в QA dependencies под Python 3.14; это не production dependencies. SW заблокирован в disposable Chrome context: PWA lifecycle и real profile этого этапа не испытываются.

`stage18e-main-review.zip` содержит candidate, принятый ZIP и извлечённый baseline, исходники для повторного build, неизменённый DesignKit, focused S20 tests, точные diff и evidence. Полный исторический WIP и QA binaries не включены. В извлечённом review snapshot package verifier запускается с `--review-snapshot`; этот режим не делает claims о HEAD/index/dist другого компьютера. Полный исторический Node gate воспроизводится в исходном checkout; portable focused gate использует `prototype/connected-stock-s20.test.mjs`. Файлы защищены `MANIFEST_STAGE18E_SHA256.json`.

Следующий единственный результат: независимая Main ENGINEERING/HUMAN UX приёмка финального ZIP. Исполнитель остановлен; другие этапы не начаты.

Контроль переносимости завершён: review ZIP распакован в отдельную копию; manifest SHA/CRC проверены. Из включённых authoring sources заново собраны app и rebuild; focused S20 tests 33/33 PASS, `package-stage18e.py --review-snapshot` воспроизвёл тот же SHA-256 кандидата и runtime/source/task diff replay. Логи: `portable-focused-tests.txt`, `portable-package-log.txt`. Финальный review-пакет дополнен этими evidence; authoring и runtime байты проверенной копии не менялись.
