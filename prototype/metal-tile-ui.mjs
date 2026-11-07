import {metalProfileDefaults,MetalProfileInputError} from './metal-tile-rules.mjs';
// Bounded DRAFT presets. Widths are published/observed family figures, not SKU
// manufacturing authorizations.
export const metalCatalogPresets=Object.freeze([
  Object.freeze({id:'GL_CLASSIC',label:'Grand Line Classic',gross:'1183',working:'1100',pitch:'350',source:'Grand Line, инструкция 03.10.2025; у КровляПрофи показано 1180/1100'}),
  Object.freeze({id:'GL_MODERN',label:'Grand Line Modern',gross:'1183',working:'1100',pitch:'350',source:'Grand Line, инструкция 08.07.2022; наличие текущего исполнения уточнять'}),
  Object.freeze({id:'GL_KAMEA',label:'Grand Line Kamea',gross:'1180',working:'1085',pitch:'350',source:'Grand Line, инструкция 03.10.2025'}),
  Object.freeze({id:'GL_KVINTA_PLUS',label:'Grand Line Kvinta plus',gross:'1210',working:'1150',pitch:'350',source:'Grand Line, инструкция 03.10.2025; не Kvinta Юг / Uno / 3D'}),
  Object.freeze({id:'GL_QUADRO_PROFI',label:'Grand Line Quadro Profi',gross:'1159',working:'1080',pitch:'350',source:'Grand Line, инструкция 03.10.2025; не Quadro Profi Верховье 1170/1117'}),
  Object.freeze({id:'COUNTRY',label:'Country (Кантри)',gross:'1200',working:'1120',pitch:'350',source:'КровляПрофи и открытый каталог производителя/продавца; марка/партия уточняются'})
]);
const presetFields=preset=>({...metalProfileDefaults,grossWidthMm:preset.gross,workingWidthMm:preset.working,modulePitchMm:preset.pitch,modulePhaseMm:''});
// Material-specific form only. Existing SVG/table renderer remains the owner.
export function mountMetalControls(invalidate){
  const $=id=>document.getElementById(id),root=document.createElement('div');root.id='metal-fields';root.hidden=true;
  // Presets only fill existing editable fields: project DTO and calculations do
  // not inherit an invented SKU, cut phase, mounting direction or allowed length.
  const presetBox=document.createElement('div');presetBox.className='field';
  const presetLabel=document.createElement('label');presetLabel.htmlFor='metal-preset';presetLabel.textContent='Профиль металлочерепицы';
  const presetSelect=document.createElement('select');presetSelect.id='metal-preset';
  for(const [id,label]of [['CUSTOM','Свои размеры'],...metalCatalogPresets.map(p=>[p.id,p.label])]){
    const option=document.createElement('option');option.value=id;option.textContent=label;presetSelect.append(option);
  }
  const presetInfo=document.createElement('p');presetInfo.className='hint';presetInfo.id='metal-preset-info';
  const customHelp='Введите размеры листа из характеристик материала. Длину и возможность монтажа уточните у поставщика.';
  presetInfo.textContent=customHelp;
  presetSelect.setAttribute('aria-describedby','metal-preset-info');
  presetBox.append(presetLabel,presetSelect,presetInfo);root.append(presetBox);
  let presetIssue=null;
  function syncPreset(customText=customHelp){
    const id=presetSelect.value,preset=metalCatalogPresets.find(p=>p.id===id);
    for(const option of presetSelect.options){
      const original=metalCatalogPresets.find(p=>p.id===option.value);
      if(original)option.textContent=original.label;
    }
    presetIssue=null;
    if(id==='CUSTOM'){presetInfo.textContent=customText;return;}
    const matches=preset&&Object.entries(presetFields(preset)).every(([key,value])=>{
      if(key==='forbiddenIntervals')return !$('metal-forbidden').value.trim();
      const actual=$('metal-'+key).value;
      return ['grossWidthMm','workingWidthMm','modulePitchMm'].includes(key)
        ? /^\d{1,6}$/.test(actual.trim())&&Number(actual)===Number(value)
        : actual===value;
    });
    if(!matches){
      const reason=preset?'Сохранённые параметры расходятся с профилем «'+preset.label+'».':'Сохранённый профиль «'+id+'» не поддерживается.';
      if(preset)presetSelect.selectedOptions[0].textContent='Конфликт: '+preset.label;
      presetIssue=reason+' Исходный ввод сохранён. Выберите «Свои размеры» или другой профиль.';
      presetInfo.textContent=presetIssue;
      return;
    }
    presetInfo.textContent='Полная ширина '+preset.gross+' мм, рабочая '+preset.working+' мм, шаг '+preset.pitch+' мм. Проверьте параметры и допустимые длины у поставщика.';
  }
  function useCustom(message){presetSelect.value='CUSTOM';syncPreset(message);invalidate();}
  const note=document.createElement('p');note.className='hint';note.textContent='Профиль заполняет ширину листа и шаг волны. Допустимые длины, резы и монтаж уточните у поставщика. Композитная черепица здесь не рассчитывается.';root.append(note);
  const hints={grossWidthMm:'Ширина листа от края до края.',workingWidthMm:'Ширина покрытия с учётом нахлёста. Указана в характеристиках материала.',modulePitchMm:'Расстояние между поперечными волнами листа. Если неизвестно, оставьте поле пустым.',modulePhaseMm:'Расстояние от нижнего края листа на карнизе до первой линии модуля. В модели оно меньше шага; положение реальной ступеньки не подтверждено.',minMm:'Минимальная допустимая длина целой заготовки от нижнего до верхнего торца. Пустое поле: неизвестно.',maxMm:'Максимальная допустимая длина целой заготовки. Пустое поле: неизвестно.',orderLengthStepMm:'Интервал между допустимыми длинами заготовки. Применяется только вместе с начальной точкой; пустое поле: неизвестно.',orderLengthOriginMm:'Исходная точка последовательности допустимых длин: начальная точка + целое число × шаг. Если это 0 мм, введите 0 явно.',lowerEndPhaseMm:'Положение нижнего торца внутри повторяющегося модуля: остаток от деления расстояния «торец минус первая модульная линия» на шаг. Пустое поле: правило неизвестно.',upperEndPhaseMm:'Положение верхнего торца внутри модуля считается так же, с учётом длины листа. Значение меньше шага; пустое поле: правило неизвестно.'};
  const make=(key,label,options,parent=root)=>{const box=document.createElement('div');box.className='field';const l=document.createElement('label');l.htmlFor='metal-'+key;l.textContent=label;
    const input=document.createElement(options?'select':'input');input.id=l.htmlFor;
    if(options)for(const [value,text]of options){const o=document.createElement('option');o.value=value;o.textContent=text;input.append(o);}
    else{input.type='text';input.inputMode='numeric';}
    input.value=metalProfileDefaults[key];box.append(l,input);if(hints[key]){const h=document.createElement('p');h.className='hint';h.id=input.id+'-help';h.textContent=hints[key];input.setAttribute('aria-describedby',h.id);box.append(h);}parent.append(box);for(const event of ['input','change'])input.addEventListener(event,()=>useCustom('Параметры изменены вручную. Используются свои размеры.'));return input;};
  for(const [key,label]of [['grossWidthMm','Полная ширина листа, мм'],['workingWidthMm','Рабочая ширина листа, мм'],['modulePitchMm','Шаг модуля вдоль листа, мм'],['modulePhaseMm','Первая модульная линия от карниза, мм']])make(key,label);
  const help=document.createElement('p');help.className='hint';help.textContent='Первая линия отсчитывается от нижнего края листа. Для всей крыши используется одно значение.';root.append(help);
  make('installationDirection','Порядок монтажа',[['UNKNOWN','Неизвестен'],['LEFT_TO_RIGHT','Слева направо'],['RIGHT_TO_LEFT','Справа налево']]);
  const direction=document.createElement('p');direction.className='hint';direction.textContent='Порядок меняет только очерёдность монтажа. Сторону нахлёста уточните отдельно.';root.append(direction);
  const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Длины и запрещённые интервалы';details.append(summary);root.append(details);
  for(const [key,label]of [['minMm','Минимальная длина, мм'],['maxMm','Максимальная длина, мм'],['orderLengthStepMm','Шаг допустимых длин, мм'],['orderLengthOriginMm','Начальная точка сетки длин, мм']])make(key,label,null,details);
  const info=document.createElement('p');info.className='hint';info.textContent='Например, шаг модуля 350 мм и шаг допустимых длин 10 мм описывают разные условия. Эти два числа сами по себе не задают запрет реза между ступеньками.';details.append(info);
  const l=document.createElement('label');l.htmlFor='metal-forbidden';l.textContent='Запрещённые интервалы, по одному в строке';const intervals=document.createElement('textarea');intervals.id=l.htmlFor;intervals.rows=3;intervals.placeholder='[720,800]';intervals.setAttribute('aria-describedby','metal-interval-help');details.append(l,intervals);
  const hint=document.createElement('p');hint.id='metal-interval-help';hint.className='hint';hint.textContent='[720,800] включает обе границы; (720,800) исключает обе; [720,800) и (720,800] смешанные. Целые мм, до 128 интервалов.';details.append(hint);for(const e of ['input','change'])intervals.addEventListener(e,()=>useCustom('Заданы пользовательские интервалы. Заводская применимость не подтверждена.'));
  const ends=document.createElement('details'),es=document.createElement('summary');es.textContent='Явные правила торцов и подрезок';ends.append(es);root.append(ends);
  const endHelp=document.createElement('p');endHelp.className='hint';endHelp.textContent='Дополнительные условия условной модели. Заданное положение торца ограничивает длину, пока соответствующая подрезка явно не разрешена. «Неизвестно» не разрешает обходить это условие. Реальную ступеньку и монтаж нужно проверить отдельно.';ends.append(endHelp);
  make('lowerEndPhaseMm','Положение нижнего торца в модуле, мм',null,ends);make('upperEndPhaseMm','Положение верхнего торца в модуле, мм',null,ends);
  for(const [key,label]of [['allowLowerTrim','Подрезка нижнего торца'],['allowUpperTrim','Верхняя подрезка, включая диагонали']])make(key,label,[['UNKNOWN','Неизвестно'],['YES','Явно разрешена в модели'],['NO','Явно запрещена в модели']],ends);
  presetSelect.addEventListener('change',()=>{
    const preset=metalCatalogPresets.find(p=>p.id===presetSelect.value);
    if(!preset){syncPreset('Сохранены текущие размеры. Изменяйте поля ниже вручную.');invalidate();return;}
    // Important: switching the family must invalidate inherited factory assumptions.
    // 350 is pitch, never a certified length increment or factory phase.
    for(const [key,value]of Object.entries(presetFields(preset))){
      if(key==='forbiddenIntervals')continue;
      $('metal-'+key).value=value;
    }
    intervals.value='';
    syncPreset();
    invalidate();
  });
  $('connected-fields').after(root);
  return {get active(){return $('material').value==='METAL_TILE';},get presetIssue(){return presetIssue;},get preset(){return presetIssue?null:metalCatalogPresets.find(p=>p.id===presetSelect.value)??null;},sync(){root.hidden=!this.active;syncPreset();},reset(){for(const [key,value]of Object.entries(metalProfileDefaults))if(key!=='forbiddenIntervals')$('metal-'+key).value=value;intervals.value='';presetSelect.value='CUSTOM';syncPreset();},read(){
    const raw=Object.fromEntries(Object.keys(metalProfileDefaults).filter(k=>k!=='forbiddenIntervals').map(k=>[k,$('metal-'+k).value]));
    const rows=intervals.value.trim()?intervals.value.trim().split(/\r?\n/):[];
    raw.forbiddenIntervals=rows.map(line=>{const m=line.trim().match(/^([[(])\s*(\d{1,6})\s*,\s*(\d{1,6})\s*([\])])$/);if(!m)throw new MetalProfileInputError('Интервал: используйте [720,800], (720,800), [720,800) или (720,800].','forbiddenIntervals');return {fromMm:m[2],toMm:m[3],includeFrom:m[1]==='[',includeTo:m[4]===']'};});return raw;
  }};
}
