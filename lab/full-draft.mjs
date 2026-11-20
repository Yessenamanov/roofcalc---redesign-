import {renderPrint} from '/prototype/cover-print.mjs';

const $ = id => document.getElementById(id);
const shapes = [
  ['S19','Двухскатная'], ['S20','Трёхскатная'], ['S11','Симметричная вальмовая'],
  ['S12','Несимметричная вальмовая'], ['S13','Шатровая'],
  ['TRAPEZOID','Скат-трапеция'], ['RECTANGLE','Два ската по замерам']
];
const connected = id => shapes.slice(0,5).some(([key]) => key === id);
const dimensions = ['connected-L','connected-W','connected-r','connected-h','connected-a','connected-c',
  'trap-bottom','trap-top','trap-height','trap-offset','width','slope1','slope2'];
const conditions = ['eave','ridge','min-length','max-length','step-length','cover-eave','cover-ridge',
  'cover-mode','cover-endLapMm','cover-maxParts','cover-metalJoint'];
const number = new Intl.NumberFormat('ru-RU', {maximumFractionDigits:6});
const format = value => number.format(value);
const formatMm = value => {
  const rounded = Math.round(value);
  return (rounded === value ? '' : '≈ ')+new Intl.NumberFormat('ru-RU').format(rounded);
};

function make(tag, label) {
  const element = document.createElement(tag);
  if (label !== undefined) element.textContent = label;
  if (tag === 'button') element.type = 'button';
  return element;
}

export function mountFullDraft({getSnapshot,workspaceUI,setupConnectedParams,syncMode,invalidate,
  calculate,select,coverUI,surveyUI}) {
  const controls = document.querySelector('.controls');
  const results = document.querySelector('.results');
  const shapeDrafts = new Map();
  const conditionDrafts = new Map();
  const supplies = new Map();
  const fieldValues = ids => Object.fromEntries(ids.map(id => [id,$(id).value]));
  const setValues = fields => {
    for (const [id,value] of Object.entries(fields)) {
      const input = $(id);
      if (input) input.value = value;
    }
  };
  const change = field => field.dispatchEvent(new Event('change',{bubbles:true}));
  const roof = () => $('shape').value === 'CONNECTED' ? $('family').value : $('shape').value;
  const material = () => $('material').value;
  const supply = () => $('supply-mode').value;
  const familyKey = () => roof()+'|'+material();
  const contextKey = mode => familyKey()+'|'+mode;
  const metalFields = [...$('metal-fields').querySelectorAll('input,select,textarea')].map(input => input.id);
  const readInputs = () => fieldValues([...controls.querySelectorAll('input[id],select[id],textarea[id]')]
    .filter(input => input.type !== 'file' && !/^cover-F[1-4]-/.test(input.id)).map(input => input.id));
  let customMetal = null;
  let customSheet = null;
  let lastSheetProfile = $('mode').value;
  let lastPreset = $('metal-preset').value;
  let lastMaterial = material();
  let lastSupply = supply();
  let example = null;
  let panel = null;
  let currentSnapshot = null;
  let stale = false;
  let projectLibrary;
  let printPending = false;
  let printableSnapshot = null;

  function clearDimensions() {
    setValues(Object.fromEntries(dimensions.map(id => [id,''])));
  }
  clearDimensions();
  for (const key of ['grossWidthMm','workingWidthMm','modulePitchMm','modulePhaseMm']) $('metal-'+key).value = '';
  const defaults = readInputs();
  const defaultConditions = fieldValues(conditions);
  const defaultCover = coverUI.capture();

  function saveConditions(mode) {
    conditionDrafts.set(contextKey(mode),{fields:fieldValues(conditions),cover:coverUI.capture()});
    supplies.set(familyKey(),mode);
  }
  function restoreConditions(mode) {
    const saved = conditionDrafts.get(contextKey(mode));
    setValues(saved?.fields ?? defaultConditions);
    coverUI.restore(saved?.cover ?? defaultCover);
  }
  function clearDrafts() {
    shapeDrafts.clear();
    conditionDrafts.clear();
    supplies.clear();
    customMetal = null;
    customSheet = null;
  }

  const title = $('roof-input-title');
  title.textContent = 'Рассчитайте кровлю';
  document.querySelector('.banner').textContent = 'Предварительный расчёт · не для заказа';
  $('material-input-title').textContent = 'Какой лист будете использовать?';
  $('mode').labels[0].textContent = 'Профиль профлиста';
  const eaveLabel = 'Выпуск за карниз, мм';
  const ridgeMeasure = 'Лист не доходит до конька на ';
  const ridgeHelp = 'Расстояние от линии конька до верхнего края листа по наклонной поверхности ската.';
  const ridgeSystem = 'Такой отступ может быть нужен для устройства конька, в том числе для вентиляции. Требование и размер зависят от правил выбранной кровельной системы.';
  for (const id of ['cover-eave','cover-ridge']) {
    const box = $(id).closest('.field');
    box.classList.add('full-common-boundary');
    box.nextElementSibling.classList.add('full-common-boundary');
  }
  for (const id of ['eave','cover-eave']) $(id).labels[0].textContent = eaveLabel;
  $('ridge').labels[0].textContent = 'На сколько лист не доходит до конька, мм';
  $('eave-help').textContent = 'Насколько лист выступает за карниз по наклонной поверхности ската.';
  $('cover-eave').closest('.field').nextElementSibling.textContent = 'Измерьте выступ листа за карниз по поверхности ската 1. На других скатах он может отличаться.';
  const coverRidgeHelp = $('cover-ridge').closest('.field').nextElementSibling;
  coverRidgeHelp.id = 'cover-ridge-help';
  $('cover-ridge').setAttribute('aria-describedby',coverRidgeHelp.id);
  for (const help of [$('ridge-help'),coverRidgeHelp]) help.textContent = ridgeHelp;
  function ridgeGuide() {
    const figure = make('figure');
    figure.className = 'full-ridge-guide';
    const image = make('img');
    image.src = '/lab/assets/measure/ridge-gap.svg';
    image.alt = 'Стрелка вдоль ската от линии конька до верхнего края листа.';
    figure.append(image,make('figcaption',ridgeSystem));
    return figure;
  }
  $('ridge-help').after(ridgeGuide());
  const coverRidgeGuide = ridgeGuide();
  $('cover-individual').before(coverRidgeGuide);
  $('connected-W').labels[0].textContent = 'Ширина между карнизами (W, вид сверху), мм';
  $('connected-W-help').textContent = 'По горизонтали между противоположными карнизами.';
  $('connected-r').labels[0].textContent = 'Расстояние от карниза ската 1 до линии конька (r), мм';
  $('connected-r-help').textContent = 'По горизонтали вдоль W. При коньке посередине это половина W.';
  $('width').labels[0].textContent = 'Длина одного карниза, мм';
  $('width-help').textContent = 'Вдоль карниза от края до края. Оба карниза и конёк должны быть одной длины.';
  $('survey-mode').options[0].textContent = 'Ввести готовые длины скатов';
  $('survey-mode').options[1].textContent = 'Рассчитать по замерам в нескольких точках';
  const gallery = make('div');
  gallery.className = 'full-shapes';
  gallery.setAttribute('role','group');
  gallery.setAttribute('aria-label','Форма крыши');
  $('input-roof').querySelector('.input-intro').after(gallery);
  const draftNote = make('p','В объекте сохраняются замеры выбранной формы. Замеры других форм доступны до закрытия или перезагрузки этой вкладки.');
  draftNote.className = 'hint';
  gallery.after(draftNote);
  for (const [id,label] of shapes) {
    const tile = make('button');
    tile.dataset.roof = id;
    const icon = make('img');
    icon.src = '/lab/assets/measure/'+id+'_tile.svg';
    icon.alt = '';
    tile.append(icon,make('span',label));
    if (!connected(id)) tile.append(make('small','Профлист'));
    gallery.append(tile);
    tile.addEventListener('click',() => {
      if (id === roof()) return;
      shapeDrafts.set(roof(),fieldValues(dimensions));
      saveConditions(supply());
      const nextShape = connected(id) ? 'CONNECTED' : id;
      if (!connected(id) && material() === 'METAL_TILE') {
        $('material').value = 'PROFILED_SHEET';
        change($('material'));
      }
      $('shape').value = nextShape;
      if (nextShape === 'CONNECTED') $('family').value = id;
      setValues(shapeDrafts.get(id) ?? Object.fromEntries(dimensions.map(key => [key,''])));
      $('supply-mode').value = supplies.get(familyKey()) ?? 'CUT_TO_SIZE';
      restoreConditions(supply());
      setupConnectedParams();
      surveyUI.clearTrimAssertion();
      syncMode();
      invalidate();
      change(nextShape === 'CONNECTED' ? $('family') : $('shape'));
      refresh();
    });
  }
  const guide = make('figure');
  guide.className = 'full-guide';
  const picture = make('picture'), mobile = make('source'), image = make('img');
  mobile.media = '(max-width: 670px)';
  picture.append(mobile,image);
  const plan = make('button','План обмера'), section = make('button','Поперечное сечение крыши');
  const caption = make('figcaption');
  guide.append(plan,section,picture,caption);
  draftNote.after(guide);
  let guideView = 'plan', guideRoof = null;
  plan.addEventListener('click',() => { guideView = 'plan'; refreshGuide(); });
  section.addEventListener('click',() => { guideView = 'section'; refreshGuide(); });
  function refreshGuide() {
    const id = roof(), label = shapes.find(([key]) => key === id)?.[1];
    for (const button of gallery.children) button.setAttribute('aria-pressed',String(button.dataset.roof === id));
    guide.hidden = !label;
    if (!label) return;
    if (guideRoof !== id) { guideRoof = id; guideView = 'plan'; }
    section.textContent = id === 'S13' ? 'Сечение через вершину' : 'Поперечное сечение крыши';
    if (id === 'S20') {
      caption.textContent = guideView === 'section'
        ? 'Сечение А–А проходит поперёк конька через скаты 1 и 3. Схема показывает, как измеряется высота конька. Это не внешний вид всей крыши.'
        : 'План сверху. Измерьте положение конька (r и c) и габариты крыши (L и W). Линия А–А показывает, где сделано поперечное сечение.';
    } else {
      caption.textContent = id === 'RECTANGLE'
        ? 'Для двух прямоугольных скатов из профлиста. Измерьте каждый скат по поверхности от карниза до конька.'
        : 'Схема показывает точки обмера. Все размеры в миллиметрах.';
    }
    coverRidgeHelp.hidden = coverRidgeGuide.hidden = id === 'S13';
    $('cover-ridge').closest('.field').hidden = id === 'S13';
    section.hidden = !connected(id);
    plan.setAttribute('aria-pressed',String(guideView === 'plan'));
    section.setAttribute('aria-pressed',String(guideView === 'section'));
    const base = '/lab/assets/measure/'+id+'_'+guideView;
    if (image.getAttribute('src') !== base+'_desktop.svg') {
      mobile.srcset = base+'_mobile.svg';
      image.src = base+'_desktop.svg';
      image.alt = label+'. '+(guideView === 'plan' ? plan.textContent : section.textContent);
    }
    $('connected-h').labels[0].textContent = id === 'S13' ? 'Высота вершины над карнизами (h), мм' : 'Высота конька над уровнем карнизов (h), мм';
    $('connected-h-help').textContent = id === 'S13'
      ? 'Вертикально от уровня карнизов до вершины.' : 'Вертикально от уровня карнизов до конька.';
    if (connected(id)) $('connected-help').textContent = id === 'S19'
      ? 'Знаете длины обоих скатов из профлиста? Выберите «Два ската по замерам».'
      : 'Введите целые миллиметры. Калькулятор сам найдёт длины скатов.';
  }

  const secondary = make('div');
  secondary.className = 'full-secondary';
  const demo = make('button','Проверить на примере');
  const backFromDemo = make('button','Вернуться к своему вводу');
  const reset = make('button','Очистить ввод');
  const demoNote = make('p','Учебный пример · синтетические размеры');
  secondary.append(demo,backFromDemo,reset,demoNote);
  const cutPlanLink = make('a','Раскрой профлиста 6 м: два одинаковых ската');
  cutPlanLink.href = '/lab/gable-6m.html';
  cutPlanLink.id = 'gable-cut-plan';
  secondary.append(cutPlanLink);
  controls.after(secondary);
  const resetDialog = make('dialog');
  resetDialog.setAttribute('aria-label','Очистка ввода');
  const cancel = make('button','Отмена'), confirm = make('button','Очистить');
  resetDialog.append(make('h2','Очистить введённые размеры?'),
    make('p','Сохранённый объект останется в «Моих объектах».'),cancel,confirm);
  document.body.append(resetDialog);
  reset.addEventListener('click',() => { resetDialog.showModal(); cancel.focus(); });
  cancel.addEventListener('click',() => resetDialog.close());
  confirm.addEventListener('click',async () => {
    resetDialog.close();
    if (!await projectLibrary?.detachDraft()) return;
    stale = false;
    invalidate();
    refresh();
    title.focus();
  });
  demo.addEventListener('click',() => {
    example = {fields:readInputs(),survey:surveyUI.capture(),cover:coverUI.capture()};
    setValues({...defaults,shape:'CONNECTED',family:'S19',material:'PROFILED_SHEET',mode:'MP20',
      'supply-mode':'STANDARD_6000','connected-L':'12000','connected-W':'9000',
      'connected-r':'4000','connected-h':'3000','gross-width':'1150','working-width':'1100',
      'step-length':'10','cover-mode':'WHOLE'});
    surveyUI.restore(null);
    coverUI.restore(defaultCover);
    setupConnectedParams();
    syncMode();
    rememberSelections();
    calculate();
    controls.inert = true;
    refresh();
  });
  backFromDemo.addEventListener('click',() => {
    const saved = example;
    if (!saved) return;
    example = null;
    controls.inert = false;
    setValues(saved.fields);
    coverUI.restore(saved.cover);
    surveyUI.restore(saved.survey);
    setupConnectedParams();
    syncMode();
    rememberSelections();
    invalidate();
    refresh();
    title.focus();
  });

  const heading = $('result-title');
  const totals = make('p');
  totals.className = 'full-totals';
  const draftWarning = make('p','Предварительно · не для заказа');
  draftWarning.className = 'hint';
  const breakdown = make('details');
  const byFace = make('ul');
  breakdown.append(make('summary','Как получилось?'),byFace);
  $('status').after(totals,draftWarning,breakdown);
  const actions = make('nav');
  actions.className = 'full-result-actions';
  actions.setAttribute('aria-label','Детали расчёта');
  for (const [id,label] of [['scheme','Схема'],['cuts','Листы и резы'],['schedule','Ведомость']]) {
    const button = make('button',label);
    button.addEventListener('click',() => showPanel(id));
    actions.append(button);
  }
  const print = $('print-calculation');
  print.textContent = 'Печать / PDF';
  print.setAttribute('aria-label',print.textContent);
  actions.append(print);
  breakdown.after(actions);
  const back = make('button','К результату');
  back.className = 'full-back';
  back.addEventListener('click',() => { showPanel(null); heading.focus(); });
  $('result-tools').before(back);
  const sheet = make('section');
  sheet.className = 'panel full-sheet';
  const sheetTitle = make('h2','Листы и резы'), picker = make('select'), cutInfo = make('div');
  const pickerLabel = make('label','Лист');
  pickerLabel.append(picker);
  sheet.append(sheetTitle,pickerLabel,cutInfo);
  $('result-tools').after(sheet);
  picker.addEventListener('change',() => {
    if (!validSnapshot()) return;
    select(picker.value);
    updateSheet();
  });
  const validSnapshot = () => {
    const s = getSnapshot();
    return s?.status === 'DRAFT' && Object.isFrozen(s) &&
      s.factoryStatus !== 'EXPLICIT_LENGTH_RULES_FAILED' && s.schedule?.length ? s : null;
  };
  async function requestPrint() {
    const s = validSnapshot();
    if (!s || !projectLibrary || printPending) return;
    const fromExample = example;
    printPending = true;
    try {
      if (!fromExample && !await projectLibrary.confirmPrint()) return;
      if (s !== validSnapshot() || example !== fromExample) return;
      printableSnapshot = s;
      window.print();
    } finally {
      printableSnapshot = null;
      printPending = false;
    }
  }
  print.addEventListener('click',event => {
    event.stopImmediatePropagation();
    void requestPrint();
  },true);
  document.addEventListener('keydown',event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'p') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void requestPrint();
  },true);
  // Browser menu printing cannot wait for IndexedDB in beforeprint.
  window.addEventListener('beforeprint',event => {
    if (example || (projectLibrary && !projectLibrary.hasProject()) ||
        (printableSnapshot && printableSnapshot === validSnapshot())) return;
    event.stopImmediatePropagation();
    const root = renderPrint(null);
    root.lastElementChild.textContent = 'Сначала проверьте актуальность объекта кнопкой «Печать / PDF».';
  },true);
  const selectedSheetId = () => $('schedule').querySelector('[aria-selected="true"]')?.dataset.sheetId;
  const mm = value => value == null || value === '' ? 'не задано' : format(Number(String(value).replace(',','.')))+' мм';
  const hasRidge = (s,faceId) => !s.input.params || s.edges?.some(edge =>
    edge.kind === 'RIDGE' && edge.faceIds.includes(faceId));
  function boundaryText({eaveMm,ridgeMm}) {
    return 'выпуск '+mm(eaveMm)+(ridgeMm == null ? '' : ', '+ridgeMeasure+mm(ridgeMm));
  }
  // The shared print handler renders the current snapshot first. This adds Lab
  // metadata to that same document for both the button and browser printing.
  window.addEventListener('beforeprint',() => {
    const s = validSnapshot();
    const intro = $('cover-print-root')?.querySelector('section');
    if (!s || !intro) return;
    if (example) {
      const warning = make('p','УЧЕБНЫЙ ПРИМЕР — НЕ РАСЧЁТ ВАШЕГО ОБЪЕКТА');
      warning.className = 'print-warning';
      intro.prepend(warning);
    }
    const purchaseTotals = intro.querySelector('.print-purchase-totals');
    if (purchaseTotals) intro.querySelector('table').before(purchaseTotals);
    const raw = s.input;
    const metal = s.materialProfile;
    const params = raw.params ?? (s.kind === 'TRAPEZOID_DRAFT'
      ? {'Нижнее основание':raw.bottomMm,'Верхнее основание':raw.topMm,'Смещение':raw.offsetMm,'Длина по скату':raw.heightMm}
      : {'Общий карниз':raw.widthMm,...(s.survey ? {} : {'Первый скат':raw.slope1Mm,'Второй скат':raw.slope2Mm})});
    const profile = metal ? s.metalPreset?.label ?? 'Металлочерепица, свои размеры'
      : raw.profile === 'MP20' ? 'МП-20×1100-R' : 'Профлист, свои размеры';
    const size = metal ?? raw;
    const rules = [
      ['Минимум',size.minMm],['Максимум',size.maxMm],
      ['Шаг длины',metal ? metal.orderLengthStepMm : raw.stepMm],
      ...(metal ? [['Начало сетки длин',metal.orderLengthOriginMm],
        ['Шаг модуля',metal.modulePitchMm],['Фаза модуля',metal.modulePhaseMm]] : [])
    ];
    const bounds = s.drawings.filter(face => face.boundary).map(({faceId,boundary}) =>
      faceId+': '+boundaryText({eaveMm:boundary.eaveMm,ridgeMm:hasRidge(s,faceId) ? boundary.ridgeMm : null}));
    if (!bounds.length && raw.eaveMm !== undefined) bounds.push(boundaryText(raw));
    if (!bounds.length && s.supply && raw.params) bounds.push(boundaryText({
      eaveMm:0,ridgeMm:s.drawings.some(face => hasRidge(s,face.faceId)) ? 0 : null
    }));
    const row = s.schedule.find(item => item.id === selectedSheetId());
    const context = make('div');
    context.className = 'full-print-context';
    context.append(
      make('p','Исходные размеры'+(s.survey ? ' (по замерам, см. обмеры далее)' : '')+': '+
        Object.entries(params).map(([key,value]) => key+' '+mm(value)).join(' · ')),
      make('p','Профиль: '+profile+' · полная ширина '+mm(size.grossWidthMm)+' · рабочая ширина '+mm(size.workingWidthMm)),
      make('p',rules.map(([key,value]) => key+': '+mm(value)).join(' · '))
    );
    if (bounds.length) context.append(make('p','Границы покрытия: '+bounds.join(' · ')));
    if (row) context.append(make('p','Выбранный лист: '+row.id+(row.sourceBlank ? ' · исходник '+row.sourceBlank.id : '')));
    intro.append(context);
  });
  function updateSheet() {
    const s = validSnapshot();
    if (!s) return;
    const selected = selectedSheetId();
    const row = s.schedule.find(item => item.id === selected) ?? s.schedule[0];
    picker.value = row.id;
    if (s.supply || results.dataset.metalPhysical) {
      cutInfo.replaceChildren();
      return;
    }
    const cuts = row.cuts ?? [];
    cutInfo.replaceChildren(make('p',row.id+' · '+formatMm(row.lengthMm)+' мм'),
      make('p',cuts.length ? $('selection').textContent : 'В этой раскладке для листа не показаны линии реза.'),
      make('p','Ведомость содержит предварительные размеры. Допустимость резов и монтаж уточняйте по правилам профиля.'));
  }
  function showPanel(next) {
    const s = validSnapshot();
    panel = s ? next : null;
    results.dataset.fullPanel = panel ?? '';
    back.hidden = !panel;
    sheet.hidden = panel !== 'cuts';
    if (!panel) return;
    const physical = s.supply || results.dataset.metalPhysical;
    if (panel === 'cuts') {
      const id = selectedSheetId() ?? s.schedule[0].id;
      select(id);
      workspaceUI.setView(physical ? 'cut' : 'layout');
      updateSheet();
    } else workspaceUI.setView(panel === 'scheme' ? 'overview' : 'schedule');
    const target = panel === 'cuts' ? sheetTitle : panel === 'scheme' ? $('drawing-title') : document.querySelector('.schedule-panel h2');
    target.tabIndex = -1;
    target.focus();
  }
  function rememberSelections() {
    lastPreset = $('metal-preset').value;
    lastMaterial = material();
    lastSupply = supply();
    lastSheetProfile = $('mode').value;
  }
  const stock = $('supply-mode').querySelector('[value=STANDARD_6000]');
  const metal = $('material').querySelector('[value=METAL_TILE]');
  function refresh() {
    refreshGuide();
    const isMetal = material() === 'METAL_TILE';
    const badStock = isMetal && supply() === 'STANDARD_6000';
    const badRoof = isMetal && !connected(roof());
    stock.disabled = isMetal;
    stock.hidden = isMetal && !badStock;
    metal.disabled = !connected(roof());
    $('calculate').disabled = badStock || badRoof;
    $('supply-help').textContent = badStock ? 'Для металлочерепицы выберите «Листы под размер».'
      : badRoof ? 'Для этой формы выберите профлист или укажите размеры крыши в плане.'
      : isMetal ? 'Для металлочерепицы доступны листы под размер.'
      : 'Стандартные листы 6 м используются без стыков по длине.';
    demo.hidden = !!example;
    reset.hidden = !!example;
    demoNote.hidden = !example;
    backFromDemo.hidden = !example;
    if ($('project-library-open')) $('project-library-open').disabled = !!example;
    const s = validSnapshot();
    if (s !== currentSnapshot) {
      stale = !s && (stale || !!currentSnapshot);
      currentSnapshot = s;
      showPanel(null);
      picker.replaceChildren(...(s?.schedule.map(row => new Option(row.id,row.id)) ?? []));
      byFace.replaceChildren(...(s?.faces.map(face => make('li',faceLabel(face,s))) ?? []));
    }
    results.dataset.fullResult = s ? 'valid' : stale ? 'stale' : 'empty';
    actions.hidden = !s;
    totals.hidden = !s;
    draftWarning.hidden = !s;
    breakdown.hidden = !s;
    if (s) {
      stale = false;
      heading.textContent = s.supply
        ? 'Нужно '+format(s.metrics.blankCount)+' заготовок по 6 м'
        : 'Листов по расчёту: '+format(s.metrics.blankCount);
      totals.textContent = format(s.metrics.runningLengthMm/1000)+' пог. м · '+format(s.metrics.grossAreaMm2/1e6)+' м² брутто';
      updateSheet();
    } else {
      heading.textContent = 'Результат расчёта';
      $('result-empty').textContent = stale ? 'Параметры изменились. Пересчитайте кровлю.' : 'Введите размеры и нажмите «Рассчитать кровлю».';
    }
  }
  function faceLabel(face,snapshot) {
    const count = face.count ?? face.metrics.blankCount;
    const ridge = snapshot.drawings.find(drawing => drawing.faceId === face.faceId)?.boundary?.ridgeMm ?? snapshot.input.ridgeMm;
    const label = 'Скат '+face.faceId.slice(1)+' · '+format(count)+' шт.'+
      (ridge == null || !hasRidge(snapshot,face.faceId) ? '' : ' · '+ridgeMeasure+mm(ridge));
    if (!snapshot.supply) return label;
    const lengths = snapshot.schedule.filter(row => row.faceId === face.faceId).map(row => row.cutTarget?.lengthMm ?? row.lengthMm);
    if (!lengths.length) return label;
    const min = Math.min(...lengths), max = Math.max(...lengths);
    return label+' · после первого реза: '+formatMm(min)+(min === max ? '' : '–'+formatMm(max))+' мм';
  }

  // Save outgoing conditions before legacy listeners apply the new discriminator.
  controls.addEventListener('change',event => {
    const field = event.target;
    if (field.id === 'mode') {
      if (lastSheetProfile === 'CUSTOM' && field.value !== 'CUSTOM') customSheet = fieldValues(['gross-width','working-width']);
      if (field.value === 'CUSTOM' && lastSheetProfile !== 'CUSTOM' && customSheet) setValues(customSheet);
      lastSheetProfile = field.value;
    } else if (field.id === 'material') {
      const next = field.value;
      if (next === lastMaterial) { event.stopImmediatePropagation(); return; }
      field.value = lastMaterial;
      saveConditions(lastSupply);
      field.value = next;
      if (next === 'METAL_TILE') $('supply-mode').value = 'CUT_TO_SIZE';
      else $('supply-mode').value = supplies.get(familyKey()) ?? 'CUT_TO_SIZE';
      restoreConditions(supply());
    } else if (field.id === 'supply-mode' && field.value !== lastSupply) {
      saveConditions(lastSupply);
      restoreConditions(field.value);
    } else if (field.id === 'metal-preset' && lastPreset === 'CUSTOM') {
      customMetal = fieldValues(metalFields.filter(id => id !== 'metal-preset'));
    }
  },true);
  $('metal-preset').addEventListener('change',() => {
    if ($('metal-preset').value !== 'CUSTOM' || !customMetal) return;
    setValues(customMetal);
    syncMode();
  });
  // Chrome may run microtasks between native select input and change. Keep the
  // old selections until the change handlers have applied the new form state.
  controls.addEventListener('input',event => {
    if (event.target.id !== 'metal-preset' && event.target.closest('#metal-fields')) lastPreset = $('metal-preset').value;
    queueMicrotask(refresh);
  });
  controls.addEventListener('change',() => {
    rememberSelections();
    queueMicrotask(refresh);
  });
  document.addEventListener('roofcalculated',refresh);
  document.addEventListener('roofcalculated',() => {
    const renderedSnapshot = getSnapshot();
    if (!renderedSnapshot) return;
    for (const svg of $('drawing').querySelectorAll('svg')) {
      const rejectStale = event => {
        if (svg.isConnected && getSnapshot() === renderedSnapshot) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      svg.addEventListener('click',rejectStale,true);
      svg.addEventListener('keydown',rejectStale,true);
    }
  });
  new MutationObserver(refresh).observe($('schedule'),{childList:true});
  new MutationObserver(() => { if (panel === 'cuts') updateSheet(); })
    .observe($('schedule'),{attributes:true,subtree:true,attributeFilter:['aria-selected']});
  document.addEventListener('click',event => {
    if (event.target.closest('#show-selected-row')) showPanel('schedule');
    if (event.target.closest('#show-selected-sheet')) showPanel('scheme');
  });
  refresh();
  return {
    watchProjects(library) {
      projectLibrary = library;
      const conflict = $('project-conflict');
      const stopWhileConflicted = event => {
        if (conflict.hidden) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        $('project-library-open').click();
      };
      $('calculate').addEventListener('click',stopWhileConflicted,true);
      controls.addEventListener('keydown',event => {
        if (event.key === 'Enter' && event.target.matches('input')) stopWhileConflicted(event);
      },true);
      new MutationObserver(() => {
        if (!conflict.hidden && getSnapshot()) { invalidate(); refresh(); }
      }).observe(conflict,{attributes:true,attributeFilter:['hidden']});
    },
    projectBinding(form) {
      return {...form,restore(data) {
        clearDrafts();
        stale = false;
        form.restore(data);
        rememberSelections();
        refresh();
      }};
    }
  };
}
