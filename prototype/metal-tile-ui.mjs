import {metalProfileDefaults,MetalProfileInputError} from './metal-tile-rules.mjs';
// Material-specific form only. Existing SVG/table renderer remains the owner.
export function mountMetalControls(invalidate){
  const $=id=>document.getElementById(id),root=document.createElement('div');root.id='metal-fields';root.hidden=true;
  const note=document.createElement('p');note.className='hint';note.textContent='Синтетический профиль, не марка производителя. Все значения можно изменить. Пустое поле означает неизвестное условие; шаг модуля не задаёт сетку длин.';root.append(note);
  const make=(key,label,options,parent=root)=>{const box=document.createElement('div');box.className='field';const l=document.createElement('label');l.htmlFor='metal-'+key;l.textContent=label;
    const input=document.createElement(options?'select':'input');input.id=l.htmlFor;
    if(options)for(const [value,text]of options){const o=document.createElement('option');o.value=value;o.textContent=text;input.append(o);}
    else{input.type='text';input.inputMode='numeric';}
    input.value=metalProfileDefaults[key];box.append(l,input);parent.append(box);for(const event of ['input','change'])input.addEventListener(event,invalidate);return input;};
  for(const [key,label]of [['grossWidthMm','Полная ширина, мм'],['workingWidthMm','Рабочая ширина, мм'],['modulePitchMm','Шаг продольного модуля, мм · неизвестно = пусто'],['modulePhaseMm','Модульная линия от карниза, мм · неизвестно = пусто']])make(key,label);
  const help=document.createElement('p');help.className='hint';help.textContent='Ориентир y=0: нижний край листа на карнизе. Линии: фаза + k × шаг модуля. Общая фаза для всей крыши сохраняется при пересчёте.';root.append(help);
  make('installationDirection','Порядок монтажа',[['UNKNOWN','Неизвестен'],['LEFT_TO_RIGHT','Слева направо'],['RIGHT_TO_LEFT','Справа налево']]);
  const direction=document.createElement('p');direction.className='hint';direction.textContent='Полосы считаются от левой базы. Направление меняет порядок монтажа, но не переносит сетку к другой кромке и не подтверждает сторону нахлёста.';root.append(direction);
  const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Длины и запрещённые интервалы';details.append(summary);root.append(details);
  for(const [key,label]of [['minMm','Минимальная длина, мм'],['maxMm','Максимальная длина, мм'],['orderLengthStepMm','Шаг сетки заказных длин, мм'],['orderLengthOriginMm','Начало сетки (origin), мм']])make(key,label,null,details);
  const info=document.createElement('p');info.className='hint';info.textContent='Сетка: origin + k × шаг. Начало 0 тоже вводится явно. Модуль 350 мм и сетка 10 мм независимы; они не запрещают рез между ступеньками.';details.append(info);
  const l=document.createElement('label');l.htmlFor='metal-forbidden';l.textContent='Запрещённые интервалы, по одному в строке';const intervals=document.createElement('textarea');intervals.id=l.htmlFor;intervals.rows=3;intervals.placeholder='[720,800]';intervals.setAttribute('aria-describedby','metal-interval-help');details.append(l,intervals);
  const hint=document.createElement('p');hint.id='metal-interval-help';hint.className='hint';hint.textContent='[720,800] включает обе границы; (720,800) исключает обе; [720,800) и (720,800] смешанные. Целые мм, до 128 интервалов.';details.append(hint);for(const e of ['input','change'])intervals.addEventListener(e,invalidate);
  const ends=document.createElement('details'),es=document.createElement('summary');es.textContent='Явные правила торцов и подрезок';ends.append(es);root.append(ends);
  const endHelp=document.createElement('p');endHelp.className='hint';endHelp.textContent='Условная модель: координата торца = (y − фаза) mod шаг модуля. Низ при y=0, верх при y=длина. Заданное правило торца обязательно, пока подрезка явно не разрешена. «Неизвестно» не даёт разрешения. Положение реальной ступеньки этим не подтверждается.';ends.append(endHelp);
  make('lowerEndPhaseMm','Модульная координата нижнего торца, мм',null,ends);make('upperEndPhaseMm','Модульная координата верхнего торца, мм',null,ends);
  for(const [key,label]of [['allowLowerTrim','Подрезка нижнего торца'],['allowUpperTrim','Верхняя подрезка, включая диагонали']])make(key,label,[['UNKNOWN','Неизвестно'],['YES','Явно разрешена в модели'],['NO','Явно запрещена в модели']],ends);
  $('connected-fields').after(root);
  return {get active(){return $('material').value==='METAL_TILE';},sync(){root.hidden=!this.active;},reset(){for(const [key,value]of Object.entries(metalProfileDefaults))if(key!=='forbiddenIntervals')$('metal-'+key).value=value;intervals.value='';},read(){
    const raw=Object.fromEntries(Object.keys(metalProfileDefaults).filter(k=>k!=='forbiddenIntervals').map(k=>[k,$('metal-'+k).value]));
    const rows=intervals.value.trim()?intervals.value.trim().split(/\r?\n/):[];
    raw.forbiddenIntervals=rows.map(line=>{const m=line.trim().match(/^([[(])\s*(\d{1,6})\s*,\s*(\d{1,6})\s*([\])])$/);if(!m)throw new MetalProfileInputError('Интервал: используйте [720,800], (720,800), [720,800) или (720,800].','forbiddenIntervals');return {fromMm:m[2],toMm:m[3],includeFrom:m[1]==='[',includeTo:m[4]===']'};});return raw;
  }};
}
