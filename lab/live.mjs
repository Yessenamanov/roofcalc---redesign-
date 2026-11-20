import {calculateCoverLayout} from '/prototype/cover-layout.mjs';
import {connectedDefaults} from '/prototype/connected-roof-draft.mjs';
import {boundaryFromEave} from '/prototype/required-cover.mjs';
import {withStandardSheets, StockInputError} from '/prototype/standard-sheet-draft.mjs';
import {stockRoofSVG, stockFaceSVG, stockCutPanel, stockSnapshotLengthFailure, stockLengthMessage, installStandardSheetStyles, sheetNoun, STOCK_MOUNTING_NOTE} from '/prototype/standard-sheet-ui.mjs';
import {mountPrint} from '/prototype/cover-print.mjs';
import {openProjectStore} from '/prototype/project-store.mjs';
import {faceLabel, inputErrorText} from '/prototype/roofing-language.mjs';
import {createPresentationGate} from './assets/snapshot-presentation-gate.mjs';
import {mountTrustedExistingSVG} from './assets/trusted-existing-svg.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const fmt = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2}).format;
const mm = n => (Number(n.toFixed(2)) === n ? '' : '≈ ') + fmt(n) + ' мм';
const label = row => faceLabel(row.faceId) + ' · лист ' + row.sequence;
const dimensions = ['L', 'W', 'r', 'h'];
const defaults = {L:'', W:'', r:'', h:'', grossWidthMm:'', workingWidthMm:'', minMm:'', maxMm:'', stepMm:'', eave:'0', ridge:'0'};
const demoValues = {...defaults, ...connectedDefaults.params, grossWidthMm:connectedDefaults.grossWidthMm, workingWidthMm:connectedDefaults.workingWidthMm, stepMm:'10'};
const form = $('calculator-form');
const fields = new Map();
function addFields(target, definitions, required = false) {
  for (const [key, title, hint] of definitions) {
    const field = el('div', null, 'rc-field');
    const titleNode = el('label', title, 'rc-label');
    const wrap = el('div', null, 'rc-inputwrap');
    const input = el('input', null, 'rc-input');
    const unit = el('span', 'мм', 'rc-unit');
    const help = el('p', hint, 'rc-fieldhelp');
    const error = el('p', null, 'rc-errorline');
    input.id = 'lab-' + key;
    titleNode.htmlFor = input.id;
    input.inputMode = 'numeric';
    input.required = required;
    if (required) input.pattern = '[0-9]+';
    help.id = input.id + '-help';
    error.id = input.id + '-error';
    error.hidden = true;
    unit.setAttribute('aria-hidden', 'true');
    input.setAttribute('aria-describedby', help.id);
    wrap.append(input, unit);
    field.append(titleNode, wrap, help, error);
    $(target).append(field);
    fields.set(key, input);
  }
}
addFields('measure-fields', [
  ['L', 'Длина карниза · L', 'По горизонтали между углами карниза, мм'],
  ['W', 'Ширина между карнизами · W', 'По горизонтали между карнизами, мм'],
  ['r', 'До конька в плане · r', 'От карниза первого ската по горизонтали, мм'],
  ['h', 'Высота конька · h', 'По вертикали от плоскости карнизов, мм']
], true);
addFields('widths', [
  ['grossWidthMm', 'Полная ширина', 'От края до края листа, мм'],
  ['workingWidthMm', 'Рабочая ширина', 'Покрытие одним листом с учётом нахлёста, мм']
], true);
addFields('conditions', [
  ['eave', 'Выпуск по карнизу ската 1', 'По поверхности первого ската, мм'],
  ['ridge', 'Отступ от конька', 'По поверхности ската, мм'],
  ['minMm', 'Минимум после первого реза', 'В мм. Пусто, если минимум неизвестен'],
  ['maxMm', 'Максимум после первого реза', 'В мм. Пусто, если максимум неизвестен'],
  ['stepMm', 'Шаг длины от нуля', 'В мм. Пусто, если шаг неизвестен']
]);

let currentView = null, demo = false, suspended = null, project = null;
let snapshot = null, gate = null, selected = null, stale = false, projectRequest = 0;
installStandardSheetStyles();
const print = mountPrint({getSnapshot:() => gate?.isCurrent() ? snapshot : null, button:$('print-calculation')});
// The established renderer installs its landscape page rule at mount time.
document.head.append($('lab-layout'));
window.addEventListener('beforeprint', () => {
  if (!isCurrent()) return;
  const intro = $('cover-print-root')?.querySelector('.stock-print-intro');
  if (intro) {
    intro.querySelector('.print-warning').textContent = 'DRAFT · не для заказа' + (demo ? ' · учебный пример' : '');
    const row = snapshot.schedule.find(r => r.id === selected);
    if (row) intro.append(el('p', 'Выбранный лист: ' + label(row) + ' · ' + row.id));
    const inputs = Object.entries(snapshot.input.params).map(([key, value]) => key + ' ' + mm(Number(value)));
    intro.append(el('p', 'Исходные размеры: ' + inputs.join(' · ') + '. По введённым данным; натурный обмер не подтверждён.'));
  }
});
const read = key => fields.get(key).value.trim();
const isCurrent = () => gate?.isCurrent() === true;

function focusAt(id, smooth = false) {
  const node = $(id);
  node.focus({preventScroll:true});
  const animate = smooth && matchMedia('(max-width: 980px) and (prefers-reduced-motion: no-preference)').matches;
  const scrollTarget = id === 'result-title' ? $('result') : node;
  scrollTarget.scrollIntoView({block:'start', behavior:animate ? 'smooth' : 'instant'});
}

function syncResult() {
  const current = isCurrent();
  $('result').hidden = !current;
  $('empty-result').hidden = current || stale;
  $('stale').hidden = current || !stale;
  print.sync();
  $('demo-banner').hidden = !demo;
  $('input-fields').disabled = demo;
  $('clear-input').disabled = demo;
  $('project-note').hidden = !project || demo;
  $('project-note').textContent = project ? project.name + ' · рабочая копия в этой вкладке' : '';
}

function showDetails(view, {focus = true, openSelected = false} = {}) {
  currentView = isCurrent() ? view : null;
  $('details-panel').hidden = !currentView;
  $('sheets').hidden = currentView !== 'scheme' && currentView !== 'cuts';
  $('bill').hidden = currentView !== 'bill';
  for (const button of $('result').querySelectorAll('[data-view]')) {
    button.disabled = !isCurrent();
    button.setAttribute('aria-expanded', String(button.dataset.view === currentView));
  }
  if (!currentView) return;
  $('details-title').textContent = {scheme:'Схема листов', cuts:'Резы листа', bill:'Ведомость'}[currentView];
  if (currentView === 'bill') renderBill({openSelected});
  else renderSheets();
  if (focus) focusAt('details-title');
}

function clearFailure() {
  $('failure').hidden = true;
  $('failure').textContent = '';
  for (const input of fields.values()) {
    if (!input.hasAttribute('aria-invalid')) continue;
    input.removeAttribute('aria-invalid');
    input.setAttribute('aria-describedby', input.id + '-help');
    $(input.id + '-error').hidden = true;
    $(input.id + '-error').textContent = '';
  }
}

function showFailure(input, message) {
  if (input) {
    if ($('conditions').contains(input)) $('advanced').open = true;
    const error = $(input.id + '-error');
    error.textContent = message;
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', error.id + ' ' + input.id + '-help');
    focusAt(input.id);
    return;
  }
  $('failure').textContent = message;
  $('failure').hidden = false;
  focusAt('failure');
}

function invalidate({edited = false} = {}) {
  if (edited && snapshot) stale = true;
  gate?.invalidate();
  gate = snapshot = selected = null;
  for (const id of ['result-title','purchase-note','purchase-metrics','purchase-faces','purchase-conditions',
    'breakdown-content','sheet-picker','sheet-heading','drawing','cut-view','bill-groups','bill-selection']) $(id).replaceChildren();
  $('breakdown-title').textContent = 'Как получилось?';
  $('breakdown').open = false;
  showDetails(null);
  print.clear();
  clearFailure();
  syncResult();
}

function syncCombination() {
  const metal = form.elements.material.value === 'METAL_TILE';
  const sizing = form.elements.supply.value === 'CUT_TO_SIZE';
  $('unsupported').hidden = !metal && !sizing;
  $('unsupported').replaceChildren();
  if (metal || sizing) {
    const a = el('a', 'Открыть основной калькулятор Lab', 'rc-hintlink');
    a.href = '/';
    const message = metal && !sizing ? 'Отдельные заготовки по 6 м здесь можно рассчитать только для профлиста.'
      : 'В этом расчёте доступен профлист отдельными заготовками по 6 м.';
    $('unsupported').append(el('p', message), a);
  }
  $('calculate').disabled = $('recalculate').disabled = demo || metal || sizing;
}

function setForm(values) {
  for (const [key, input] of fields) input.value = values[key] ?? '';
  form.elements.material.value = 'PROFILED_SHEET';
  form.elements.supply.value = 'STANDARD_6000';
  $('advanced').open = false;
  syncCombination();
}
function trow(left, right) {
  const row = el('div', null, 'rc-purchase-line');
  row.append(el('span', left), el('strong', right));
  return row;
}
function perFace(s) {
  return s.drawings.map(face => [face, s.schedule.filter(row => row.faceId === face.faceId)]);
}
function sheetsLabel(count) {
  return fmt(count) + ' ' + sheetNoun(count);
}
function renderResult(s) {
  const count = s.metrics.blankCount;
  const length = s.supply.sourceLengthMm;
  $('result-title').textContent = 'Нужно ' + sheetsLabel(count) + ' по ' + fmt(length / 1000) + ' м';
  $('purchase-note').textContent = 'Каждый лист покупается целиком, по ' + mm(length) + '.';
  const faces = perFace(s);
  $('purchase-faces').replaceChildren(...faces.map(([face, rows]) => {
    const tile = el('div', null, 'rc-face');
    tile.append(el('small', faceLabel(face.faceId)), el('strong', sheetsLabel(rows.length)));
    return tile;
  }));
  $('breakdown-title').textContent = 'Как получилось это количество?';
  $('breakdown-content').replaceChildren(...faces.map(([face, rows]) => {
    const groups = new Map();
    for (const row of rows) {
      const len = row.cutTarget.lengthMm;
      groups.set(len, (groups.get(len) ?? 0) + 1);
    }
    const line = el('p');
    const cuts = [...groups].map(([len, qty]) => fmt(qty) + ' × ' + mm(len));
    line.append(el('strong', faceLabel(face.faceId) + '. '), 'После первого реза: ' + cuts.join(', ') + '.');
    return line;
  }));
  $('purchase-metrics').replaceChildren(
    trow('Закупочный метраж', fmt(s.metrics.runningLengthMm / 1000) + ' м'),
    trow('Закупочная площадь', fmt(s.metrics.grossAreaMm2 / 1e6) + ' м²')
  );
  const {eaveMm, ridgeMm} = s.drawings[0].boundary;
  const condition = key => s.input[key] === '' ? 'не указан' : mm(Number(s.input[key]));
  $('purchase-conditions').textContent = 'Условия расчёта. Выпуск по скату 1: ' + mm(eaveMm) + ', отступ: ' + mm(ridgeMm)
    + '. Шаг длины: ' + condition('stepMm') + ', минимум: ' + condition('minMm') + ', максимум: ' + condition('maxMm') + '.';
}
function pick(id, ticket, restoreFocus = false) {
  if (!ticket?.isCurrent()) return;
  selected = ticket.assertSheet(id);
  if (currentView === 'scheme' || currentView === 'cuts') {
    renderSheets();
    if (restoreFocus) {
      const newTarget = $('drawing').querySelector('[data-rc-selected=true]');
      (newTarget ?? $('sheet-picker')).focus();
    }
  }
  if (currentView === 'bill') renderBill({openSelected:true});
}
function renderSheets() {
  const ticket = gate;
  const s = ticket.assertCurrent();
  const row = s.schedule.find(r => r.id === selected);
  const scheme = currentView === 'scheme';
  for (const id of ['drawing-control','drawing','to-cuts']) $(id).hidden = !scheme;
  $('cut-view').hidden = scheme;
  const picker = $('sheet-picker');
  if (!picker.options.length) for (const r of s.schedule) picker.add(new Option(label(r) + ' · ' + r.id, r.id));
  picker.value = row.id;
  $('sheet-heading').replaceChildren(document.createTextNode(label(row) + ' '), el('span', row.id, 'rc-tag'));
  if (scheme) {
    const faceView = $('drawing-view').value === 'face';
    const onSelect = id => pick(id, ticket, $('drawing').contains(document.activeElement));
    const svg = faceView ? stockFaceSVG(s, s.drawings.find(f => f.faceId === row.faceId), onSelect) : stockRoofSVG(s, onSelect);
    mountTrustedExistingSVG({target:$('drawing'), svg, gate:ticket, view:faceView ? 'face' : 'roof', selectedSheetId:row.id,
      title:faceView ? faceLabel(row.faceId) + ' · по поверхности ската' : 'Вся крыша',
      description:'Нажмите лист или выберите его номер в списке.' + (faceView ? ' ' + STOCK_MOUNTING_NOTE : '')});
    return;
  }
  const panel = stockCutPanel(row);
  const cut = panel.querySelector('svg');
  const details = cut.parentElement;
  const graphic = el('div');
  panel.append(graphic);
  mountTrustedExistingSVG({target:graphic, svg:cut, gate:ticket, view:'cut',
    title:'Схема резов · ' + row.id, description:'Расположение резов показано на заготовке. Повторное использование обрезков не подтверждено.'});
  $('cut-view').replaceChildren(panel);
  details.open = false;
}
function renderBill({openSelected = false} = {}) {
  const ticket = gate;
  const s = ticket.assertCurrent();
  const groups = [];
  const picked = s.schedule.find(row => row.id === selected);
  for (const [face, rows] of perFace(s)) {
    const lengths = new Map();
    for (const row of rows) {
      if (!lengths.has(row.cutTarget.lengthMm)) lengths.set(row.cutTarget.lengthMm, []);
      lengths.get(row.cutTarget.lengthMm).push(row);
    }
    for (const [length, group] of lengths) {
      const details = el('details', null, 'bill-group');
      details.open = openSelected && group.includes(picked);
      details.append(el('summary', faceLabel(face.faceId) + ' · ' + group.length + ' шт. · ' + mm(length) + ' после первого реза'));
      for (const row of group) {
        const button = el('button', row.id + ' · ' + label(row), 'rc-outline');
        button.type = 'button';
        button.dataset.sheetId = row.id;
        button.setAttribute('aria-pressed', String(row.id === selected));
        button.addEventListener('click', () => {
          if (!ticket.isCurrent()) return;
          selected = ticket.assertSheet(row.id);
          showDetails('scheme');
        });
        details.append(button);
      }
      groups.push(details);
    }
  }
  $('bill-groups').replaceChildren(...groups);
  $('bill-selection').textContent = label(picked) + ' · ' + picked.id;
}
function calculate() {
  invalidate({edited:true});
  if (form.elements.material.value !== 'PROFILED_SHEET' || form.elements.supply.value !== 'STANDARD_6000') return;
  const invalid = [...fields.values()].find(input => !input.validity.valid);
  if (invalid) {
    showFailure(invalid, invalid.validity.valueMissing ? 'Укажите значение в миллиметрах.' : 'Введите целое число в миллиметрах.');
    return;
  }
  const roof = {template:connectedDefaults.template, profile:connectedDefaults.profile,
    params:Object.fromEntries(dimensions.map(key => [key, read(key)])),
    ...Object.fromEntries(['grossWidthMm','workingWidthMm','minMm','maxMm','stepMm'].map(key => [key, read(key)]))};
  try {
    const base = calculateCoverLayout({roof, material:'PROFILED_SHEET', metalProfile:null,
      boundary:boundaryFromEave(roof, read('eave'), read('ridge')),
      rows:{mode:'WHOLE', endLapMm:'', maxParts:'1', metalJoint:'UNKNOWN'}});
    const failure = stockSnapshotLengthFailure(base);
    if (failure) throw new StockInputError(failure, 'maxMm');
    const s = withStandardSheets(base);
    if (s.status !== 'DRAFT' || s.factoryStatus !== 'UNVERIFIED_PROFILE' || s.orderExportAllowed !== false || s.offcutReuseAllowed !== false
      || !s.geometryInput?.model || !s.schedule.length) throw new Error('Не удалось подтвердить результат для этой формы.');
    snapshot = s;
    gate = createPresentationGate({getSnapshot:() => snapshot, snapshot:s, rows:s.schedule});
    selected = gate.ids[0];
    $('drawing-view').value = 'roof';
    renderResult(s);
    stale = false;
    syncResult();
    showDetails(null);
    focusAt('result-title', true);
  } catch (error) {
    invalidate();
    const rawKey = error.field?.replace(/^params\./, '');
    const key = rawKey === 'eaveMm' ? 'eave' : rawKey === 'ridgeMm' ? 'ridge' : rawKey;
    showFailure(fields.get(key), (error.lengthFailure && stockLengthMessage(error.lengthFailure))
      || inputErrorText(error, {known:!!error.field}));
  }
}

const savedKeys = {L:'connected-L', W:'connected-W', r:'connected-r', h:'connected-h', grossWidthMm:'gross-width',
  workingWidthMm:'working-width', minMm:'min-length', maxMm:'max-length', stepMm:'step-length', eave:'cover-eave', ridge:'cover-ridge'};
function compatible({fields:f, cover}) {
  return f.shape === 'CONNECTED' && f.family === 'S19' && f.material === 'PROFILED_SHEET' && f.mode === 'CUSTOM'
    && f['supply-mode'] === 'STANDARD_6000' && !cover.expanded && !f['cover-endLapMm'];
}
async function loadProjects() {
  const request = ++projectRequest;
  const list = $('project-list');
  list.replaceChildren(el('p', 'Читаем список проектов…'));
  let store;
  const active = () => request === projectRequest && !$('projects').hidden;
  try {
    store = await openProjectStore();
    const rows = await store.list();
    if (!active()) return;
    list.replaceChildren();
    if (!rows.length) list.append(el('p', 'В этом браузере пока нет сохранённых проектов.'));
    for (const item of rows) {
      const button = el('button', item.name || 'Без названия', 'rc-outline');
      button.disabled = !item.readable;
      button.addEventListener('click', async () => {
        const version = ++projectRequest;
        let reader;
        try {
          reader = await openProjectStore();
          const saved = await reader.get(item.id);
          if ($('projects').hidden || version !== projectRequest) return;
          if (!saved || saved.revision !== item.revision) { await loadProjects(); return; }
          if (!compatible(saved.data)) {
            $('project-open-note').textContent = 'Этот проект использует параметры прежнего интерфейса. Откройте его там.';
            return;
          }
          if (demo) closeDemo();
          stale = false;
          invalidate();
          project = saved;
          setForm(Object.fromEntries(Object.entries(savedKeys).map(([key, id]) => [key, saved.data.fields[id] ?? defaults[key]])));
          syncResult();
          showCalculator('lab-L');
        } catch {
          if (!$('projects').hidden && version === projectRequest) $('project-open-note').textContent = 'Не удалось открыть проект. Сохранённые данные не изменены.';
        } finally { reader?.close(); }
      });
      list.append(button);
    }
    const note = el('p');
    note.id = 'project-open-note';
    note.setAttribute('role', 'status');
    list.append(note);
  } catch {
    if (active()) list.replaceChildren(el('p', 'Не удалось прочитать проекты.'));
  } finally { store?.close(); }
}
function closeDemo() {
  demo = false;
  stale = suspended.stale;
  invalidate();
  for (const [key, input] of fields) input.value = suspended.values[key];
  form.elements.material.value = suspended.material;
  form.elements.supply.value = suspended.supply;
  $('advanced').open = suspended.advanced;
  suspended = null;
  syncCombination();
}

function showCalculator(focus) {
  projectRequest++;
  $('projects').hidden = true;
  $('calculator').hidden = false;
  if (focus) focusAt(focus);
}

$('open-demo').addEventListener('click', () => {
  showCalculator();
  if (demo) {
    if (isCurrent()) focusAt('result-title');
    return;
  }
  suspended = {values:Object.fromEntries([...fields].map(([key, input]) => [key, input.value])),
    material:form.elements.material.value, supply:form.elements.supply.value,
    advanced:$('advanced').open, stale:stale || !!snapshot};
  demo = true;
  stale = false;
  setForm(demoValues);
  calculate();
});
$('exit-demo').addEventListener('click', () => {
  closeDemo();
  focusAt('lab-L');
});
$('open-projects').addEventListener('click', () => {
  $('calculator').hidden = true;
  $('projects').hidden = false;
  focusAt('projects-title');
  void loadProjects();
});
$('close-projects').addEventListener('click', () => showCalculator('open-projects'));
$('clear-input').addEventListener('click', () => {
  $('reset-dialog').returnValue = '';
  $('reset-dialog').showModal();
});
$('reset-dialog').addEventListener('close', event => {
  if (event.target.returnValue !== 'reset' || demo) return;
  stale = false;
  project = null;
  setForm(defaults);
  $('advanced').open = false;
  invalidate();
  focusAt('lab-L');
});
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!demo) calculate();
});
function onInput() {
  if (demo) return;
  invalidate({edited:true});
  syncCombination();
}
form.addEventListener('input', onInput);
form.addEventListener('change', event => { if (event.target.matches('select') && snapshot) onInput(); });
for (const button of $('result').querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => showDetails(button.dataset.view, {openSelected:true}));
}
$('back-to-result').addEventListener('click', () => {
  showDetails(null);
  if (isCurrent()) focusAt('result-title');
});
$('drawing-view').addEventListener('change', () => {
  if (isCurrent() && currentView === 'scheme') renderSheets();
});
$('sheet-picker').addEventListener('change', event => pick(event.target.value, gate));
$('to-cuts').addEventListener('click', () => showDetails('cuts'));
$('to-row').addEventListener('click', () => {
  showDetails('bill', {openSelected:true});
  $('bill-groups').querySelector('[aria-pressed=true]')?.focus();
});
setForm(defaults);
syncResult();
showDetails(null);
