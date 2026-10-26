# Stage18D: передача на независимую Main/CTO-приёмку

Статус: **STAGE18D_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING**. RELEASE_STOP сохранён. Дата: 26.10.2026.

Реализовано только локальное неактивное TEST_ONLY сравнение для эталонного P13. Главный ответ остаётся: **на крышу 36 деталей, действующая закупка 36 исходников, 216 м / 248,4 м²**. Сравнение с 20 исходниками закрыто по умолчанию и не является выбором, рекомендацией к покупке или разрешением производства.

## Кандидат и основание

- Кандидат: `roofcalc-static-2207cab3ef38e43114cef6ab.zip`, 235197 байт.
- SHA-256: `9fd87da2dc05c610f1cbe23aea75bfeab8934e5a6e59a37bfcf912e5729fab93`.
- Принятый Stage18C: `roofcalc-static-36e619b59ac463245bfa3233.zip`, SHA-256 `8aaa07d5ba74f787556522b6a642ad9dff0a62552c42656da6b36b3a54fcd49c`.
- DesignKit распакован из предоставленного `roof_cocut_stage18d_design.zip`; проверены все 24 записи его MANIFEST_SHA256.txt. Прочитаны инженерные/UX-контракты, оракулы, исходники проверщиков и макеты. Исторический NO CODE GO внутри ZIP заменён явным OWNER GO текущей задачи только в разрешённом scope.
- Checkout: `C:\Users\ASUS\Documents\ChatGPT\Калькулятор кровли`, ветка `main`, HEAD `7f6248d45c1528f7bbc3b99b543d37aed7449daf`. Обнаружен и сохранён большой WIP предыдущих этапов. Эталон определяется принятым ZIP, а не Git HEAD или старой корневой dist.

## Реализация и архитектурная граница

`source-allocation-draft.mjs` создаёт отдельный immutable candidate над завершённым исходным stock snapshot. Существующие stock, геометрия, LENGTH-01, sheet/source/cut/offcut ID и способы расчёта закупки не менялись.

Поддерживается исключительно фиксированный CUSTOM P13: L=10000, W=8000, h=3000, G=1150, рабочая ширина=1100, шаг=10, пустые min/max, без дополнительных свесов/отступов/стыков. MP20, иные размеры и другие варианты входов намеренно не получают co-cut сравнение. Базовый расчёт продолжает работать в своих прежних границах.

Защита от stale/corrupt данных использует полное структурное сравнение snapshot с эталоном P13, полученным существующими неизменёнными модулями. Это также проверяет дублированные представления в drawings, topology, safety flags и ledger. Эталон вычисляется лениво один раз на загрузку модуля. Геометрия деталей берётся только из переданного валидированного snapshot; второй геометрический движок не вводился.

Порядок назначения соответствует предъявленному Main witness. Это фиксированный свидетель существования, а не универсальный оптимизатор. Каждая деталь целиком занимает полный продольный слот; преобразование только translate(0,slotStart). Оставляемый контур настоящий. Номинальные slot removals берутся из прежних contour/finish regions, а полный хвост строится отдельно. Эти области удаления не объявляются пригодными повторными деталями.

Отдельный validator проверяет все 36 назначений, новые source ID, длины/слоты/ширины, ориентацию, идентичность контуров, convex containment, попарное отсутствие пересечений и баланс каждой заготовки. Изменённые capability flags/summary/schema также отвергаются. Ошибка отвергает candidate целиком и не меняет базовую закупку.

`coCutEnabled=false`, `offcutReuseAllowed=false`, `orderExportAllowed=false`, `factoryVerified=false`, `kerfMm=null`, `edgePermission=UNKNOWN`, `materialSku=UNVERIFIED`. Никаких новых DTO полей, сохранённых режимов или миграций не добавлено. Candidate живёт только в памяти UI.

## Инженерный результат

| Показатель | Действующий расчёт | Только сравнение P13 |
|---|---:|---:|
| Цельные установленные детали | 36 | те же 36 |
| Исходники 6000 × 1150 мм | 36 старых sourceBlankID | 20 новых P13-SRC-01..20 |
| Продольные пары / одиночные | 0 / 36 | 16 / 4 |
| Метраж исходников | 216 м | 120 м |
| Брутто | 248,4 м² | 138 м² |
| Сохраняемый металл с боковым нахлёстом | ≈100,990613496 м² | то же |
| Покрытие крыши | ≈96,647615159 м² | то же |
| Боковой нахлёст | ≈4,342998337 м² | то же |
| Номинальное удаление | ≈147,409386504 м² | ≈37,009386504 м² |
| Новые монтажные торцевые стыки | 0 | 0 |

Сумма selected lengths: 109560 мм. Полный нераспределённый хвост: 10440 мм; площадь полных хвостов: 12,006 м². Slot contour/finish removal: ≈25,003386504 м². Минимальный хвост пары: 350 мм; одиночной заготовки: 160 мм. Эти значения не являются технологическим припуском и не доказывают известную ширину пропила.

20 сегментов строго длиннее 3000 мм доказывают нижнюю границу 20 только для фиксированной full-width sequential модели P13. Глобальная оптимальность произвольного 2D раскроя, другие размеры/профили/крыши и стоимость не заявляются.

## UX и прямые потребители

Основной stock summary и ведомость прежние. Отдельное details показывает 36/20 с разными статусами, 20 source→sheet строк, истинные контуры, длины и габариты, полный/рабочий размер, профильное направление, хвост и предупреждения. Для малой детали есть увеличенный настоящий контур. Новый карнизный торец второй детали и неизвестность крепления не скрываются.

Все 36 ID связаны с прежним планом крыши, cut card и строкой ведомости. Проверен выбор всех 20 sources и всех 36 деталей; обратный выбор с крыши выполнен клавиатурой. Отдельный native Enter/Tab/Home сценарий проверяет открытие details, select и выбор F1-10. Найденная потеря фокуса при замене DOM исправлена; логический фокус сохраняется, страница принудительно не прокручивается.

Chrome проверен на 1440, 390 и 320 px. Основные числа, размеры и предупреждения находятся вне SVG; проверены отсутствие горизонтального выхода страницы и шрифт текста не меньше 14 px. Сохранены desktop/mobile collapsed и expanded screenshots. Детальные схемы при этом сохраняют реальные координаты; увеличение малого контура отдельно подписано.

Изменение любого входа немедленно удаляет optional comparison, устаревшие SVG и печать; печать блокируется до нового расчёта. Новый валидный неподдержанный вход получает UNAVAILABLE без частичного плана. Возврат к P13 требует пересчёта и снова закрывает details. h3317 вызывает прежний whole-roof STOP.

Preview allowlist и список ресурсов builder дополнены только двумя новыми модулями. Запрет записи/доступа к произвольным документам сохранён; прямой реальный preview `/` проверен отдельно. PWA/SW механизм не менялся и не устанавливался.

## Фактическая проверка

- Общий финальный Node gate: **590 тестов, 583 PASS, 7 SKIP, 0 FAIL**. Пропуски относятся к существующим opt-in/browser-тестам; они не выданы за PASS. После финальной правки фокуса gate выполнен заново.
- Целевой файл: **41/41 PASS**, включая точный Main witness, 37 вариантов повреждения candidate, 16 повреждений base snapshot, неподдержанные входы и read-only HTTP модули. Каждый испорченный candidate отвергается целиком.
- Оба Shapely проверщика DesignKit выполнены; **12/12** design mutations отвергнуты. Сам DesignKit оставлен неизменным.
- Новый независимый Shapely checker фактического `allocation.json` сравнил все 36 исходных полигонов и все 20 объединений с Main oracle. Пересечения/дыры/выходы отсутствуют в пределах численной проверки 1e-5 мм²; это численный epsilon, не допуск резки. **15/15** дополнительных повреждённых runtime-планов отвергнуты. Данные и баланс каждого source находятся в `runtime-oracle.json` и `source-balances.csv`.
- S11, S12, P13 и L9950/L9951/H3316: полные stock snapshots deep-equal принятому Stage18C stock. N13 и H3317 сохраняют общий STOP. Сравнение никогда не меняет base snapshot, старые sourceBlankID, 36-source метрики или строки ведомости.
- Финальный браузер работал с exact packaged bytes на `/` и `/app/`: проверены SHA всех 38 ресурсов, Node/browser snapshot equality, отсутствие page errors и внешних HTTP запросов. Отдельно проверен actual source preview и native keyboard flow.
- Существующие реальные browser IndexedDB suites: **13 project-store + 6 survey-store сценариев PASS**, включая JSON, CAS, readonly backup, rollback и reopen. Только disposable synthetic databases в отдельном Chrome context; реальный профиль/база/установка не открывались. Это не acceptance D1/D2 реальной установки.
- Два static build совпадают побайтно. ZIP с фиксированным порядком/временем/атрибутами воспроизводим. Проверены CRC, размеры/SHA всех файлов и **37 SW resource hashes**. Runtime/source/task diff действительно применены через `git apply --no-index` к сохранённым основаниям; итоговые байты полностью совпали.
- Impeccable mechanical detector для изменённых UI файлов вернул `[]`. Выполнен визуальный просмотр desktop/mobile и страниц печати; это evidence исполнителя, не независимая Main acceptance.

Первый sandbox запуск Chrome/четырёх HTTP-тестов блокировал loopback. Повторный разрешённый локальный запуск прошёл. В grayscale QA исправлен обработчик, обращавшийся к удалённому после afterprint DOM. Эти отказы классифицированы как среда/тестовый инструмент; приложение и проверки безопасности не ослаблялись.

## Печать и SVG

Печатный DOM при выбранном F2-04 **byte-equal принятому Stage18C**, полученному из baseline ZIP в том же Chrome. Co-cut не включён в active print root; P13-SRC отсутствуют в PDF. Новый режим печати не создавался.

Цветной и grayscale PDF: **по 79 страниц A4 landscape**, все **256** старых физических ID, **36** рабочих cut diagrams и прежний технический appendix. Совпадают тексты и векторная геометрия; текст находится внутри бумаги, минимальный размер около 8 pt. Все страницы отрендерены; сохранены contact sheets и крупные purchase/F2-04/F1-05/F1-10. Grayscale растры проверены на отсутствие цвета. Физический принтер не использовался.

**21 standalone SVG** успешно разобраны XML: 20 источников и прежний план крыши. Для всех 36 retained polygons обратное преобразование source SVG совпало с runtime координатами с погрешностью менее 1e-8 мм. ID элементов DOM уникальны; увеличенная маленькая деталь сохраняет форму и ориентацию.

## Точный diff и защита WIP

В runtime ZIP от Stage18C изменены только `prototype/connected-stock-ui.mjs`, генерируемые `index.html`/`sw.js`; добавлены два source-allocation модуля. **33/36 старых runtime файла побайтно сохранены**, всего стало 38. В частности stock/geometry/LENGTH-01, SKU/rules, DTO/store/project library, CAS/D1/D2 и PWA client неизменны. SW template сохраняет прежнюю логику; generated resource list закономерно содержит два новых файла.

LENGTH-01 SHA-256: `4e3545fef2955bb9fabf2284e1ed43937bd2f3dd3d821cf5759a066f2a5888c5`.

Только четыре существовавших authoring-файла отличаются от preflight: `connected-stock-ui.mjs`, `serve-preview.mjs`, `prepare-static.mjs`, `PROJECT_CONTEXT.md`. Новые authoring-файлы ограничены двумя runtime модулями, тестом и скриптами Stage18D. Полный Git diff от HEAD включает чужой исторический WIP и поэтому не является diff этой задачи. Для задачи переданы отдельные `runtime.diff`, `source.diff`, `task.diff` и сохранённые `source-before`.

HEAD и staged contents неизменны. Все 32 файла старой корневой dist сохранены. Никаких commit/push/merge/deploy, PWA install/update, реальных data changes, миграций продукта или заказного экспорта.

## Неподтверждённые производственные условия

| Условие | Статус |
|---|---|
| Точный SKU, заводская линия и доступность реального 6000-мм stock | UNKNOWN |
| Разрешённый инструмент/способ и последовательность реза | UNKNOWN |
| Kerf и реальные припуски каждой детали | UNKNOWN; null, ноль не подразумевается |
| Обработка/защита покрытия новых поперечных кромок | UNKNOWN |
| Разрешение нового поперечного торца в качестве карнизного | UNKNOWN |
| Правильный верх/низ профилирования, фаза, сторона/целостность замков | UNKNOWN |
| Допустимый старт и направление монтажа второй детали | UNKNOWN |
| Крепление малых клиньев, опирание, ветер/снег | UNKNOWN |
| Физический внешний вид, однородность, долговечность после реза | UNKNOWN |
| Фактическая стоимость, время изготовления/монтажа, денежная выгода | UNKNOWN |
| Обмер, условия и пригодность конкретного реального объекта | НЕ ПРОВЕРЯЛИСЬ |

Одно имеющееся монтажное свидетельство касается обмеров, а не разрешения co-cut. Оно не использовалось как производственное согласование. Геометрическая неизменность крыши подтверждена только в расчётной модели.

## Воспроизведение и содержимое пакета

Основные evidence: `package.json`, `SHA256SUMS.txt`, `numbers.json`, `allocation.json`, `snapshot.json`, `runtime-oracle.json`, `source-balances.csv`, `focused-tests.txt`, `regression-tests.txt`, `browser.json`, `preview.json`, `pdf-results.json`, `protected-runtime-sha256.json`, три replayed diff, `browser/`, `pdf-render/` и два PDF.

Из project root, Windows Node 24 / Chrome и Python с указанными зависимостями:

```powershell
node scripts/prepare-static.mjs verification/stage18d/app > verification/stage18d/build.json
node scripts/prepare-static.mjs verification/stage18d/rebuild > verification/stage18d/rebuild.json
node --test prototype/source-allocation.test.mjs
node scripts/check-stage18d-numbers.mjs
node scripts/check-stage18d-browser.mjs
node scripts/check-stage18d-preview.mjs
python -m pip install --target verification/stage18d/qa-deps shapely==2.2.0 numpy==2.5.4
$env:PYTHONPATH=(Resolve-Path verification/stage18d/qa-deps).Path
python verification/stage18d/design/Stage18D_Main_CoCut_DesignKit/source/check_planned_allocation.py --mutations
python verification/stage18d/design/Stage18D_Main_CoCut_DesignKit/source/original_stage18c_oracle_checker.py
python scripts/check-stage18d-oracle.py
python scripts/check-stage18d-pdf.py
python scripts/package-stage18d.py --bundle
```

Для PDF verifier нужны pypdf/pdfplumber/Pillow и Poppler из bundled runtime. Shapely/numpy установлены только в QA-папку под Python 3.14, не в приложение. Browser scripts используют проверенные локальные пути bundled Playwright и Chrome; при другом окружении нужно явно адаптировать пути QA, не менять runtime. Нужен доступ к localhost. SW в disposable browser context заблокирован намеренно: PWA lifecycle этого этапа не испытывался и не изменялся.

В переносимом `stage18d-main-review.zip` есть исходники для повторного build, focused QA, принятый ZIP/извлечённый baseline, неизменённый DesignKit и evidence. Полный исторический WIP и QA binaries не включены. В распакованном review snapshot package verifier запускается с `--review-snapshot`; этот режим не делает claims о HEAD/index/dist чужого компьютера. Исходный полный Node gate воспроизводится в исходном checkout; переносимый набор рассчитан на focused Stage18D QA. SHA каждого включённого файла находится в `MANIFEST_STAGE18D_SHA256.json`.

Нужна независимая ENGINEERING/HUMAN UX Main-приёмка именно финального ZIP. До неё release запрещён. Работа остановлена; S20, металл stock, 3D, compact PDF, установка PWA и другие этапы не начаты.

Контроль переносимости выполнен: review ZIP распакован в отдельную копию; все manifest SHA/CRC проверены, focused 41/41 повторены в распакованном наборе. `package-stage18d.py --review-snapshot` там воспроизвёл тот же SHA-256 кандидата и все три diff replay. Логи: `portable-focused-tests.txt`, `portable-package-log.txt`. Итоговый пакет дополнен только этими evidence и данной записью; authoring/runtime байты проверенной переносимой копии не менялись.
