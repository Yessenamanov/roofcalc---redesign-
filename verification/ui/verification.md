# UX/UI и компактная печать, 23.10.2026

**IMPLEMENTED / VERIFIED LOCALLY.** Обновлён существующий калькулятор. Независимая Main acceptance нового UX не заявлена. Commit, push, deploy и публикация не выполнялись. `orderExportAllowed=false`.

## Результат

- Desktop: компактный ввод слева, сводка и рабочая область справа. Ввод разделён на «Крыша» и «Материал и раскрой»; результат переключается между общей крышей, раскладкой и ведомостью.
- Mobile 390/320 px: последовательные этапы ввода, доступный расчёт в нижней панели, возврат к параметрам. Схемы прокручиваются внутри своей области, есть масштаб 100/150/200%; страница не выходит за экран.
- Выбор ската и листа связан со схемой и ведомостью. В ведомости есть фильтр по скату, поиск ID и переход к выбранному листу. Длина стоит сразу после ID, чтобы её было видно на узком экране.
- Причины ограничений собраны в раскрываемом разделе. Критические ошибки и нарушения длины видны сразу. Машинные статусы в snapshot сохранены.
- Изменение ввода очищает числа, SVG, ведомость и печатный DOM. Отклонённая тестовая симуляция и нарушение явных правил длины не допускаются к печати.
- Печать использует frozen snapshot и копии его SVG. Таблицы 9 pt, повторяемые заголовки, неразрывные строки, предупреждение и номера физических страниц.

## S11 до и после

Одинаковый ввод: S11, L=12000, W=8000, h=3000, a=3000 мм; полная/рабочая ширина 1150/1100 мм; выпуск F1=100 мм; min/max/step=500/3000/10 мм; end-lap=200 мм; AUTO, до 8 частей.

| Проверка | Результат |
| --- | --- |
| PDF до / после | **29 / 14 страниц A4 landscape**, сокращение на 52% |
| ID листов | **62/62** найдены в PDF и совпадают со snapshot |
| ID стыков | **24/24** найдены в PDF |
| Предупреждение | **14/14 страниц** |
| Snapshot до / после | Побайтно одинаков, SHA-256 `550d850014039cd0b6603aab69fed7ef40a6a33db92d0a054bc2fb87c88a6ae6` |
| Визуальный просмотр | Все 14 страниц отрендерены Poppler и просмотрены; наложения предупреждения на строки исправлены; обрезанных таблиц и потерянных схем не обнаружено |

[PDF до](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/S11-before.pdf>) · [PDF после](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/S11-after.pdf>)

## Демонстрация рабочего пути

1. **Крыша:** выбрать вальмовую форму, проверить обозначения L/W/h и размеры. [Экран ввода 390 px](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/mobile-roof-input.png>).
2. **Материал:** задать ширины, выпуск, нахлёст и ограничения длин. [Экран материала](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/mobile-material-input.png>).
3. **Рассчитать:** получается 62 листа и 24 стыка. [Сводка desktop](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/desktop-S11-overview.png>).
4. **Раскладка:** выбрать F1 и лист; длина и резы появляются под схемой. [Раскладка S11](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/desktop-S11-layout.png>).
5. **Ведомость:** перейти к выбранному листу, отфильтровать скат или найти ID. [Компактная таблица 320 px](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/final-320-schedule.png>) показывает окончательный порядок столбцов на контрольном S19.
6. **Печать:** кнопка вверху приложения формирует предварительный документ. Для S11 итоговый артефакт: [14 страниц PDF](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/S11-after.pdf>).

## Проверка

Исходный и финальный полный Node gate: **455 PASS / 6 SKIP / 0 FAIL**, всего 461 тест. Шесть исторических browser gates остаются opt-in и в эту команду не включены; они не заявляются пройденными на новом DOM. Проверки нового интерфейса выполнены отдельными сценариями ниже, без изменения или ослабления расчётных тестов.

- `browser-check.mjs`: **18 записей PASS**. Пять шаблонов S19/S20/S11/S12/S13 на desktop 1440, mobile 390 и 320 px; оба материала; отказы цельных рядов, неизвестный нахлёст, несовместимые индивидуальные HIP-выпуски, правила торцов металлочерепицы; прежние RECTANGLE/TRAPEZOID; offline, Enter, IDs схемы/ведомости, выделение, фильтры и stale safety. **0 page/console errors, 0 внешних запросов**.
- `edge-check.mjs`: **3 набора PASS**, desktop/390/320. Legacy TEST и REAL, фильтр F1 (11 из 22 строк), запрет печати отклонённого кандидата, явное нарушение max, видимая ошибка ввода, печать из всех трёх представлений, reduced motion. Для 390/320 навигация, расчёт и выбор листа дополнительно проверены настоящими Playwright `tap`-событиями.
- `check-pdf.py`: PDF pages/IDs/warnings/text bounds PASS; визуальный просмотр всех страниц выполнен отдельно.
- JS syntax и `git diff --check` с учётом исходных CRLF: PASS.
- Независимый ограниченный review не выявил оставшихся блокирующих регрессий. Выявленные legacy filter и print refusal исправлены и воспроизведены локально.

Impeccable: найден локальный EXE, SHA-256 сверён с sidecar (`38e09451694973ba664a24e67e1502a6913e6d0e533a0a5ae1e04c5963a804b1`), прямой запуск с `IMPECCABLE_SKILL_DIR`. Launcher VERSION=0.1.14, EXE `--version`=4.0.0. Context выполнен один раз. Detector выполнен один раз: 5 warnings (мелкие вспомогательные подписи и таблица без внешнего inset); они не скрывались. Это подсказки статического сканера; компактные подписи и табличные ячейки оценены по реальным экранам. Основной текст 14 px, мобильные поля 16 px, печатные таблицы 9 pt.

## Скриншоты семейств

| Семейство | Desktop | Mobile 390 px |
| --- | --- | --- |
| Двухскатная S19 | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/desktop-S19-layout.png>) | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/mobile-S19-layout.png>) |
| Трёхскатная S20 | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/desktop-S20-layout.png>) | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/mobile-S20-layout.png>) |
| Вальма S11 | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/desktop-S11-layout.png>) | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/mobile-S11-layout.png>) |
| Вальма S12 | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/desktop-S12-layout.png>) | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/mobile-S12-layout.png>) |
| Шатёр S13 | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/desktop-S13-layout.png>) | [Раскладка](<C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли/verification/ui/mobile-S13-layout.png>) |

## Исходники и граница изменений

Baseline: чистый `main`, HEAD `c1b855a10eaa16dae925665a992a77cff08b23ee`. Допустимый исходный diff: `prototype/physical-sheet-sim.html`, `prototype/cover-print.mjs`, `prototype/serve-preview.mjs`, новый `prototype/workspace-ui.mjs`, актуализация канонического `PROJECT_CONTEXT.md`; evidence только в `verification/ui/`.

**35/35 защищённых файлов и 44/44 прежних JSON совпадают по SHA-256.** POC03–06, геометрия RequiredCover, вычислительные контракты, листы/стыки, подбор и баланс не изменены. Новых runtime-зависимостей и внешних ресурсов нет.

Точный diff: `own-changes.diff`, SHA-256 `cc57655e4d7b2971e75bbe903674800c63463dac0468cf00f21d4dfea63ee93c`. Полные SHA: `integrity.json`, `source-sha256.json`, `baseline-sha256.json`. Логи: `final-tests.txt`, `browser-results.json`, `edge-results.json`, `pdf-results.json`.

Во время работы появились внешние изменения `README.md` и удаления `verification/cover.rar`, `ARCHITECTURE_MEASUREMENTS_REVIEW.md`, `CODEX_POC_03_GO.md`, `CODEX_TASKS_GATED.md`, `DESIGN_EXECUTION_PACKAGE.md`. Они не выполнялись этим этапом, не восстанавливались и не включены в его diff. Общий Git status сохранён в `git-status.txt`.

## Ограничения

Проверены установленный Chrome 155 и эмуляция mobile/touch, не физический телефон. Печатные margin boxes и пагинация подтверждены в этом Chrome; другие браузеры и физический принтер не проверялись. Часть коротких краевых листов имеет маленькую подпись внутри геометрической схемы; полные ID и точные длины доступны в читаемой 9 pt ведомости. Предварительный статус, непроверенный производственный профиль и запрет заказного экспорта сохранены.

Локальный просмотр: `node prototype/serve-preview.mjs 4182`, затем `http://127.0.0.1:4182/`. В этой сессии сервер запущен. Проверки: `node --test poc/*.test.mjs prototype/*.test.mjs`, `node verification/ui/browser-check.mjs`, `node verification/ui/edge-check.mjs`; PDF: bundled Python + `verification/ui/check-pdf.py`.
