import {connectedTemplates} from './connected-roof-draft.mjs';
import {explainCandidateFailure} from './cover-layout.mjs';
import {PRELIMINARY_WARNING,roofingText,diagnosticText,fieldNames,faceLabel} from './roofing-language.mjs';
import {renderStandardPrint,sheetNoun} from './standard-sheet-ui.mjs';
import {renderMetalPrint} from './metal-physical-ui.mjs';
const WARNING=PRELIMINARY_WARNING;
const ROOT_ID='cover-print-root';
const fmt=(v,d=3)=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:d}).format(numeric(v));
function numeric(v){return v&&typeof v==='object'&&'a'in v?Number(v.a)+Number(v.b)*Math.sqrt(34):Number(v);}
const n=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
function styles(){
  if(document.getElementById('cover-print-style'))return;
  const style=n('style');style.id='cover-print-style';style.textContent=`
  #${ROOT_ID}{display:none}.print-action{margin-top:10px}button.print-action:disabled{cursor:not-allowed}
  @page{size:A4 landscape;margin:17mm 12mm 13mm;
    @top-left{content:"Предварительный расчёт. Не проверено для заказа";font:700 8.5pt "Segoe UI",Arial,sans-serif;color:#66370d;vertical-align:middle}
    @bottom-right{content:counter(page) " / " counter(pages);font:8pt "Segoe UI",Arial,sans-serif;color:#526473}
  }
  @media print{
    html,body{background:white!important;color:#172a38!important;margin:0!important;padding:0!important}
    body:before{display:none!important}body> :not(#${ROOT_ID}){display:none!important}
    #${ROOT_ID}{display:block!important;width:273mm;font:9pt/1.3 "Segoe UI",Arial,sans-serif;color:#172a38;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    #${ROOT_ID} *{box-sizing:border-box;overflow:visible!important;max-height:none!important;scrollbar-width:none}
    #${ROOT_ID} .print-page{display:block;width:273mm;break-inside:auto;padding:0;margin:0 0 4mm;min-width:0}
    #${ROOT_ID} .print-warning{display:block;font-weight:800;font-size:10pt;border-bottom:1pt solid #784316;color:#66370d;padding:0 0 2mm;margin:0 0 3mm}
    #${ROOT_ID} .print-running-warning{display:none}
    #${ROOT_ID} .print-page-head{font-size:11pt;margin:4mm 0 2mm;font-weight:700;break-after:avoid;page-break-after:avoid}
    #${ROOT_ID} h1{font-size:16pt;margin:0 0 3mm}#${ROOT_ID} h2{font-size:11pt;margin:4mm 0 2mm}#${ROOT_ID} h3{font-size:10pt;margin:0 0 2mm}
    #${ROOT_ID} h1,#${ROOT_ID} h2,#${ROOT_ID} h3{break-after:avoid;page-break-after:avoid}
    #${ROOT_ID} p{max-width:none;margin:0 0 2mm;orphans:2;widows:2}#${ROOT_ID} table{width:100%;border-collapse:collapse;font-size:9pt;line-height:1.25;table-layout:fixed;break-inside:auto}
    #${ROOT_ID} thead{display:table-header-group}#${ROOT_ID} tbody{break-inside:auto}
    #${ROOT_ID} th,#${ROOT_ID} td{position:static;white-space:normal;overflow-wrap:anywhere;padding:.9mm 1.5mm;border:0;border-bottom:.2mm solid #c7d3db;text-align:left;vertical-align:top;font-size:9pt;font-weight:400}
    #${ROOT_ID} th{background:#edf3f6;font-weight:700}#${ROOT_ID} tr{break-inside:avoid;page-break-inside:avoid}
    #${ROOT_ID} .print-schedule th:nth-child(1){width:19%}#${ROOT_ID} .print-schedule th:nth-child(2){width:14%}#${ROOT_ID} .print-schedule th:nth-child(3){width:9%}#${ROOT_ID} .print-schedule th:nth-child(4){width:13%}#${ROOT_ID} .print-schedule th:nth-child(5){width:45%}
    #${ROOT_ID} .print-pairs th:nth-child(odd){width:34%}#${ROOT_ID} .print-pairs th:nth-child(even){width:16%}
    #${ROOT_ID} .print-groups th:first-child{width:17%}#${ROOT_ID} .print-groups th:nth-child(2){width:12%}#${ROOT_ID} .print-groups th:last-child{width:71%}
    #${ROOT_ID} .print-joints th:nth-child(1){width:17%}#${ROOT_ID} .print-joints th:nth-child(2){width:21%}#${ROOT_ID} .print-joints th:nth-child(3){width:17%}#${ROOT_ID} .print-joints th:nth-child(4){width:11%}#${ROOT_ID} .print-joints th:nth-child(5){width:34%}
    #${ROOT_ID} .print-drawing-page{break-before:page;page-break-before:always;break-after:page;page-break-after:always;break-inside:avoid;margin:0}
    #${ROOT_ID} .print-drawing{display:block}
    #${ROOT_ID} .print-drawing>.face{display:block!important;border:0;padding:0;margin:0;outline:none}
    #${ROOT_ID} .print-drawing h3{margin:0 0 1mm}#${ROOT_ID} .print-drawing .drawing{width:100%;height:126mm;min-width:0}
    #${ROOT_ID} .print-drawing svg{display:block;width:100%;height:126mm;max-width:100%;min-width:0!important;object-fit:contain}
    #${ROOT_ID} .print-drawing .connected-plan{max-width:none;margin:0}
    #${ROOT_ID} .print-drawing .connected-plan svg{height:126mm}
    #${ROOT_ID} .print-drawing .face-dimensions{font-size:8.5pt;margin:0 0 1mm}
    #${ROOT_ID} .print-drawing .connected-plan .edge-list{display:none}
    #${ROOT_ID} .print-drawing button{border:0;padding:0;min-height:0;min-width:0;background:none;color:#172a38;font-weight:700;text-align:left;opacity:1}
    #${ROOT_ID} .print-drawing [aria-current=true]{outline:none}
    #${ROOT_ID} .print-drawing .sheet[aria-pressed=true] .metal{fill:#d8e7ef;stroke:#7c9daf;stroke-width:1}
    #${ROOT_ID} .print-caption{font-size:8.5pt;margin-top:2mm}#${ROOT_ID} .print-foot{font-size:8.5pt;color:#3c5261;margin-top:3mm}
    #${ROOT_ID} .print-legend{font-size:8.5pt;margin:2mm 0}
    #${ROOT_ID} .print-note{font-weight:600}#${ROOT_ID} .print-sheet-list{font-size:9pt;overflow-wrap:anywhere}
    #${ROOT_ID} .print-purchase{break-after:page;margin:0}
    #${ROOT_ID} .print-purchase-total{font-size:24pt;font-weight:700;margin:6mm 0 4mm}
    #${ROOT_ID} .print-purchase-totals{font-size:13pt;font-weight:600;margin:5mm 0}
    #${ROOT_ID} .print-purchase th,#${ROOT_ID} .print-purchase td{font-size:11pt;padding:2mm}
    #${ROOT_ID} .print-page p,#${ROOT_ID} .print-page table{font-variant-numeric:tabular-nums}
  }`;
  document.head.append(style);
}
function printable(snapshot){return !!snapshot&&Object.isFrozen(snapshot)&&Array.isArray(snapshot.schedule)&&snapshot.schedule.length>0&&(snapshot.validation?.coverageProven===true||snapshot.geometryStatus==='RECTANGULAR_COVERAGE_CHECKED')&&snapshot.status!=='INVALID'&&snapshot.factoryStatus!=='EXPLICIT_LENGTH_RULES_FAILED'&&(!snapshot.simulationStatus||snapshot.simulationStatus==='SIMULATED_CANDIDATE_VALID');}
function table(headers,rows,cls){const t=n('table',undefined,cls),head=n('thead'),hr=n('tr'),body=n('tbody');for(const h of headers){const cell=n('th',h);cell.scope='col';hr.append(cell);}head.append(hr);for(const row of rows){const tr=n('tr');for(const v of row)tr.append(n('td',String(v??'Неизвестно')));body.append(tr);}t.append(head,body);return t;}
function chunks(rows,size){const out=[];for(let i=0;i<rows.length;i+=size)out.push(rows.slice(i,i+size));return out;}
function pairs(rows){return chunks(rows,2).map(part=>[...part[0],...(part[1]??['',''])]);}
const valuesRu={UNKNOWN:'Неизвестно',ALIGNED_MODULE_STARTS:'Начала листов через целые модули',EQUAL:'Равные части',LOW_FIRST:'Сначала нижняя часть',HIGH_FIRST:'Сначала верхняя часть',WHOLE:'Цельный лист',AUTO:'Цельные и составные ряды',CUSTOM:'Пользовательские размеры',PROFILED_SHEET:'Профнастил',METAL_TILE:'Металлочерепица',YES:'Явно разрешено в модели',NO:'Явно запрещено в модели',LEFT_TO_RIGHT:'Слева направо',RIGHT_TO_LEFT:'Справа налево',DRAFT:'Предварительный расчёт',UNVERIFIED_PROFILE:'Заводской профиль не подтверждён'};
const labelsRu={source:'Источник параметра',state:'Подтверждение параметра',revision:'Редакция условий',conditions:'Условия применения',value:'Значение',eave:'Карниз',ridge:'Конёк',left:'Левая граница',right:'Правая граница',abutment:'Примыкание',roof:'Крыша',params:'Размеры',L:'Длина в плане L',W:'Ширина в плане W',h:'Высота над карнизами h',r:'Положение конька по ширине r',a:'Отступ начала конька a',c:'Отступ конца конька c',template:'Тип крыши',material:'Материал',metalProfile:'Условная модель металлочерепицы',profile:'Профиль',grossWidthMm:'Полная ширина листа',workingWidthMm:'Рабочая ширина листа',minMm:'Минимальная длина листа',maxMm:'Максимальная длина листа',stepMm:'Шаг сетки заказных длин',eaveMm:'Выпуск карниза по поверхности',ridgeMm:'Расстояние от линии конька до верхнего края листа по скату',boundary:'Контур покрытия',faces:'Скаты',rows:'Состав ряда',mode:'Режим рядов',endLapMm:'Нахлёст по длине',maxParts:'Максимум частей в ряду',metalJoint:'Условие стыка в модели',modulePitchMm:'Шаг модуля',modulePhaseMm:'Первая модульная линия от карниза',installationDirection:'Направление монтажа',orderLengthStepMm:'Шаг сетки заказных длин',orderLengthOriginMm:'Начало сетки заказных длин',forbiddenIntervals:'Запрещённые интервалы длины',fromMm:'Нижняя граница',toMm:'Верхняя граница',includeFrom:'Нижняя граница включена',includeTo:'Верхняя граница включена',lowerEndPhaseMm:'Модульная координата нижнего торца',upperEndPhaseMm:'Модульная координата верхнего торца',allowLowerTrim:'Подрезка нижнего торца',allowUpperTrim:'Подрезка верхнего торца',slope1Mm:'Длина ската F1 по поверхности',slope2Mm:'Длина ската F2 по поверхности',widthMm:'Ширина',bottomMm:'Нижнее основание',topMm:'Верхнее основание',heightMm:'Высота трапеции',offsetMm:'Смещение верхнего основания',model:'Обмеренная геометрия',vertices:'Координаты вершин',eaves:'Карнизные рёбра',boundaries:'Условия границ',coverAssumption:'Основание контура покрытия'};
function textValue(v){if(v===null||v===undefined||v==='')return 'Неизвестно';if(typeof v==='boolean')return v?'Да':'Нет';if(Array.isArray(v))return v.length?v.map(textValue).join('; '):'Нет';if(typeof v==='object')return Object.values(v).map(textValue).join('; ');return valuesRu[v]??roofingText(v);}
function inputLabel(key){return key.split('.').map(part=>{const m=part.match(/^([^[]+)(.*)$/);return (fieldNames[m?.[1]]??labelsRu[m?.[1]]??(m?.[1]?.match(/^F\d+$/)?faceLabel(m[1]):m?.[1]?.match(/^(?:E\d+|R\d+|A)$/)?'Вершина '+m[1]:'Дополнительное условие'))+(m?.[2]??'');}).join(' · ');}
function flatten(value,prefix='',rows=[]){
  if(value&&typeof value==='object'&&!Array.isArray(value))for(const [key,v]of Object.entries(value))flatten(v,prefix?prefix+'.'+key:key,rows);
  else if(Array.isArray(value)&&value.length&&value.every(x=>x&&typeof x==='object'))value.forEach((v,i)=>flatten(v,prefix+'['+(i+1)+']',rows));
  else rows.push([inputLabel(prefix),textValue(value)]);
  return rows;
}
function cutsText(cuts){return (cuts??[]).map(c=>c.x1!==undefined?(c.edge==='DIAGONAL'?'Диагональ':roofingText(c.edge))+' ('+fmt(c.x1)+', '+fmt(c.y1)+') → ('+fmt(c.x2)+', '+fmt(c.y2)+') мм':textValue(c)).join('; ')||'Без резов';}
function cleanClone(source,index){
  const clone=source.cloneNode(true),ids=new Map();
  for(const el of [clone,...clone.querySelectorAll('*')]){
    if(el.id){const id='print-'+index+'-'+el.id;ids.set(el.id,id);el.id=id;}
    el.removeAttribute('tabindex');el.removeAttribute('hidden');for(const a of ['role','aria-pressed','aria-current','aria-selected'])el.removeAttribute(a);
    if(el.tagName==='BUTTON')el.disabled=true;
  }
  for(const el of [clone,...clone.querySelectorAll('*')])for(const attr of Array.from(el.attributes??[])){
    let value=attr.value;for(const [oldId,newId]of ids){value=value.split('url(#'+oldId+')').join('url(#'+newId+')');if((attr.name==='href'||attr.name==='xlink:href')&&value==='#'+oldId)value='#'+newId;}
    if(value!==attr.value)el.setAttribute(attr.name,value);
  }
  const walker=document.createTreeWalker(clone,NodeFilter.SHOW_TEXT);let textNode;
  while((textNode=walker.nextNode()))textNode.textContent=roofingText(textNode.textContent);
  return clone;
}

// Printed text has a page-unit floor; the original SVG geometry and viewport stay intact.
// Labels that cannot fit move to a keyed table rather than covering a narrow sheet.
function printLabels(clone,snapshot){
  const moved=new Set(),notes=[],canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  const overlaps=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
  for(const drawing of clone.querySelectorAll('svg')){
    const box=drawing.viewBox.baseVal,width=273*96/25.4,height=126*96/25.4,scale=Math.min(width/box.width,height/box.height),floor=11.4/scale,labels=[];
    const frame={x:box.x-(width/scale-box.width)/2,y:box.y-(height/scale-box.height)/2,width:width/scale,height:height/scale};
    for(const text of drawing.querySelectorAll('text')){
      const style=getComputedStyle(text),size=Math.max(parseFloat(style.fontSize),floor);
      text.style.setProperty('font-size',size+'px','important');
      context.font=style.fontWeight+' '+size+'px '+style.fontFamily;
      const metrics=context.measureText(text.textContent),anchor=text.getAttribute('text-anchor')||style.textAnchor,x=Number(text.getAttribute('x')||0),y=Number(text.getAttribute('y')||0);
      const bounds={x:x-(anchor==='middle'?metrics.width/2:anchor==='end'?metrics.width:0),y:y-metrics.actualBoundingBoxAscent,width:metrics.width,height:metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent};
      const sheet=text.closest('[data-sheet-id]'),record={text,bounds,sheetId:sheet?.dataset.sheetId};labels.push(record);
      if(bounds.x<frame.x||bounds.x+bounds.width>frame.x+frame.width||bounds.y<frame.y||bounds.y+bounds.height>frame.y+frame.height){
        if(record.sheetId)moved.add(record.sheetId);else{notes.push(text.textContent);text.remove();}
      }
      if(!sheet)continue;
      const metal=sheet.querySelector('.metal');let limits=null;
      if(metal?.tagName==='rect')limits={x:Number(metal.getAttribute('x')),y:Number(metal.getAttribute('y')),width:Number(metal.getAttribute('width')),height:Number(metal.getAttribute('height'))};
      if(metal?.tagName==='polygon'){
        const points=[...metal.points],xs=[...new Set(points.map(p=>p.x))],ys=[...new Set(points.map(p=>p.y))];
        if(points.length===4&&xs.length===2&&ys.length===2)limits={x:Math.min(...xs),y:Math.min(...ys),width:Math.abs(xs[1]-xs[0]),height:Math.abs(ys[1]-ys[0])};
      }
      const inset=floor*.15;
      if(!limits||bounds.x<limits.x+inset||bounds.x+bounds.width>limits.x+limits.width-inset||bounds.y<limits.y+inset||bounds.y+bounds.height>limits.y+limits.height-inset)moved.add(record.sheetId);
    }
    for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){
      const a=labels[i],b=labels[j];if(!a.text.isConnected||!b.text.isConnected||!overlaps(a.bounds,b.bounds))continue;
      if(a.sheetId)moved.add(a.sheetId);if(b.sheetId)moved.add(b.sheetId);
    }
    for(const label of labels)if(moved.has(label.sheetId))label.text.remove();
  }
  return {rows:snapshot.schedule.filter(r=>moved.has(r.id)).map(r=>[r.id,fmt(r.origin?.u??0,6)+' / '+fmt(r.origin?.v??0,6),fmt(r.widthMm,6),fmt(r.lengthMm,6)]),notes};
}

// There is no second calculation or mutable print model. All text and tables
// come from this frozen snapshot; drawings are clones of its rendered SVG.
export function renderPrint(snapshot,drawingDOM=document.getElementById('drawing')){
  styles();document.getElementById(ROOT_ID)?.remove();
  const root=n('main');root.id=ROOT_ID;root.setAttribute('aria-label','Предварительный расчёт для печати');root.dataset.diagnostics=JSON.stringify(snapshot?.diagnostics??snapshot?.validation?.diagnostics??[]);document.body.append(root);
  if(!printable(snapshot)){root.append(n('p',WARNING,'print-warning'),n('p','Актуального расчёта нет. Вернитесь к форме и выполните расчёт.'));return root;}
  if(snapshot.supply?.mode==='STANDARD_6000')return renderStandardPrint(root,snapshot);
  if(renderMetalPrint(root,snapshot,snapshot.metalPreset?.label))return root;
  // Let the browser fill physical pages. A fixed row count wasted most of the
  // previous 29-page document and could not account for wrapped cut coordinates.
  root.append(n('p',WARNING,'print-warning print-running-warning'));
  function page(title){const p=n('section',undefined,'print-page');p.append(n('h2',title,'print-page-head'));root.append(p);return p;}
  function flowTable(title,headers,rows,cls){if(!rows.length)return;const p=page(title);p.append(table(headers,rows,cls));return p;}
  const purchase=page('Предварительная закупочная ведомость');purchase.classList.add('print-purchase');
  purchase.append(n('p',WARNING,'print-warning'),n('p',snapshot.schedule.length+' '+sheetNoun(snapshot.schedule.length)+' под размер','print-purchase-total'));
  if(snapshot.metalPreset)purchase.append(n('p','Профиль металлочерепицы: '+snapshot.metalPreset.label+' · '+snapshot.metalPreset.id));
  const purchaseGroups=new Map();for(const r of snapshot.schedule){const key=JSON.stringify([r.faceId,r.lengthMm]);if(!purchaseGroups.has(key))purchaseGroups.set(key,{faceId:r.faceId,lengthMm:r.lengthMm,count:0});purchaseGroups.get(key).count++;}
  purchase.append(table(['Скат','Количество','Длина заготовки, мм'],[...purchaseGroups.values()].map(g=>[faceLabel(g.faceId),g.count+' шт.',fmt(g.lengthMm,6)])));
  const purchaseMetrics=snapshot.metrics??snapshot.validation?.metrics;
  if(purchaseMetrics)purchase.append(n('p',fmt(numeric(purchaseMetrics.runningLengthMm)/1000,6)+' пог. м закупки · '+fmt(numeric(purchaseMetrics.grossAreaMm2)/1e6,6)+' м² брутто','print-purchase-totals'));
  purchase.append(n('p','Предварительный расчёт листов под размер. Возможность изготовления указанных длин необходимо подтвердить у производителя. Складская заготовка 6000 мм в этом режиме не применяется.'),n('p','Профиль, доступные длины, обмер, кромки и монтаж требуют проверки. Заказный экспорт запрещён. Повторное применение обрезков выключено.'),n('p','Далее приведены все исходные данные, индивидуальные номера листов, резы, стыки и ограничения текущего расчёта.'));
  const intro=page('Параметры и границы расчёта');intro.append(n('h1','Предварительный расчёт кровли'));
  intro.append(n('p','Статус: '+textValue(snapshot.status)+' · '+textValue(snapshot.factoryStatus??snapshot.simulationStatus??'DRAFT'),'print-note'));
  const template=snapshot.calculationInput?.roof.template??snapshot.input?.template,definition=connectedTemplates.find(t=>t.id===template);
  intro.append(n('p','Тип крыши: '+(definition?definition.name+' · '+definition.id:snapshot.kind==='RECTANGULAR_DRAFT'?'Два прямоугольных ската по обмеру':snapshot.kind==='TRAPEZOID_DRAFT'?'Один трапециевидный скат':'Два прямоугольных ската · тестовая модель S19')));
  intro.append(n('p','Материал: '+(snapshot.material==='METAL_TILE'?'Металлочерепица':snapshot.material==='PROFILED_SHEET'||['RECTANGULAR_DRAFT','TRAPEZOID_DRAFT'].includes(snapshot.kind)?'Профлист':textValue(snapshot.material))));
  intro.append(n('p',roofingText(snapshot.source??'Геометрическая модель. Обмер и применимость заводских правил не подтверждены.')));
  intro.append(n('p',roofingText(snapshot.lengthRules??'Длины взяты из текущего снимка.')));
  intro.append(n('p','Заказный экспорт запрещён. Повторное использование обрезков выключено. Геометрия стыка не подтверждает монтаж, заводской замок, опоры или несущую способность.'));
  if(snapshot.optimization)intro.append(n('p',roofingText(snapshot.optimization.claim)+' Проверено вариантов: '+snapshot.optimization.checkedCandidates+'; предел: '+snapshot.optimization.candidateLimit+'.','print-note'));
  const m=snapshot.metrics??snapshot.validation?.metrics;
  if(m){const metrics=[['Листов, шт.','blankCount',1],['Погонный метраж, м','runningLengthMm',1000],[snapshot.survey?'Предварительная прямоугольная огибающая, м²':'Исходные скаты, м²','roofAreaMm2',1e6],['Требуемое покрытие, м²','coverAreaMm2',1e6],['Площадь заготовок (брутто), м²','grossAreaMm2',1e6],['Листы после подрезки, м²','retainedAreaMm2',1e6],['Боковые нахлёсты, м²','sideLapAreaMm2',1e6],['Торцевые нахлёсты, м²','endLapAreaMm2',1e6],['Все нахлёсты, м²','lapAreaMm2',1e6],['Геометрическая подрезка, м²','geometricCutAreaMm2',1e6],[snapshot.survey?'Добавка от запаса и правил длины, м²':'Добавка от правил длины, м²','roundingAreaMm2',1e6],['Отходы подрезки, м²','removedAreaMm2',1e6]].filter(([,k])=>m[k]!==undefined).map(([title,key,div])=>[title,fmt(numeric(m[key])/div,6)]);intro.append(table(['Показатель','Значение','Показатель','Значение'],pairs(metrics),'print-pairs'));}
  if(snapshot.survey){
    const survey=snapshot.survey;
    intro.append(n('p','Площадь огибающей не равна точной площади неровного ската. Максимум известных замеров не подтверждает отсутствие большего размера между ними.','print-note'));
    for(const face of survey.faces??[]){
      const p=page('Обмер · '+faceLabel(face.faceId));
      p.append(n('p','Предварительная длина покрытия: '+fmt(face.coverageLengthMm,6)+' мм. Разница приведённых замеров: '+fmt(face.spreadMm,6)+' мм. Запас на подрезку: '+fmt(face.trimAllowanceMm??survey.trimAllowanceMm,6)+' мм. Выбранная заготовка: '+fmt(face.blankLengthMm,6)+' мм.'));
      p.append(table(['Замер / положение вдоль карниза','Исходный замер, мм','Нижняя поправка, мм','Верхняя поправка, мм','Длина покрытия, мм'],(face.observations??[]).map(o=>[o.name+' / '+fmt(o.positionMm,6)+' мм',fmt(o.measuredLengthMm,6),fmt(o.additionalEaveMm,6),fmt(o.upperCorrectionMm,6),fmt(o.coverageLengthMm,6)]),'print-survey'));
      p.append(n('p',face.interiorObserved?'Дополнительный внутренний замер учтён. Остальные участки не обмерены непрерывно.':'Внутренний замер не задан. Между крайними точками возможна большая длина.','print-note'));
    }
    const datums={EAVE_LINE:'Конструктивная линия карниза',RIDGE_AXIS:'Ось конька',COVER_EDGE:'Выбранный край покрытия',UNKNOWN:'Неизвестная точка'};
    const datumRows=[];
    for(const [id,face] of Object.entries(survey.raw?.faces??{}))for(const [key,observation]of Object.entries(face.observations??{})){
      if(key==='interior'&&observation.lengthMm==='')continue;
      const datum=face.datumMode==='COMMON'?face.commonDatum:observation.datum;
      datumRows.push([faceLabel(id)+' · '+({left:'слева',right:'справа',interior:'внутри'}[key]??'замер'),datums[datum.start]??'Неизвестно',datums[datum.end]??'Неизвестно',datum.start==='EAVE_LINE'?'0':datum.includedEaveMm||'Не задано',datum.end==='RIDGE_AXIS'?'0':datum.includedRidgeMm||'Не задано']);
    }
    flowTable('Исходные точки обмера',['Замер','Нижняя точка','Верхняя точка','Уже включённый выпуск, мм','Уже включённый отступ от линии конька до края листа, мм'],datumRows,'print-survey');
    flowTable('Проверка крайних полос',['Скат / крайние листы','Первая сохранённая ширина, мм','Последняя сохранённая ширина, мм','Боковой нахлёст последней, мм','Добавочное покрытие последней, мм'],(survey.edgeChecks??[]).map(e=>[faceLabel(e.faceId)+' / '+e.firstSheetId+' / '+e.lastSheetId,fmt(e.firstKeptWidthMm,6),fmt(e.lastKeptWidthMm,6),fmt(e.lastSideLapMm,6),fmt(e.lastUsefulCoverageMm,6)]));
  }
  const raw=snapshot.calculationInput??snapshot.input;
  // The dormant manual values remain in the saved form, but do not take part
  // in the survey calculation and must not masquerade as its measured lengths.
  const displayRaw=snapshot.survey?Object.fromEntries(Object.entries(raw).filter(([key])=>!['slope1Mm','slope2Mm'].includes(key))):raw;
  flowTable('Исходные параметры · мм, если не указано иное',['Параметр','Введённое значение','Параметр','Введённое значение'],pairs(flatten(displayRaw)),'print-pairs');
  const validation=snapshot.validation;
  const checks=validation?[['Покрытие скатов',validation.coverageProven?'Проверено в геометрической модели':'Не подтверждено'],['Баланс материала',validation.materialBalanceProven?'Проверен в геометрической модели':'Отдельный признак проверки отсутствует'],['Связность общей геометрии',validation.sharedTopologyProven?'Проверена в геометрической модели':'Отдельный признак проверки отсутствует'],...(validation.numericAreaErrorBoundMm2!==undefined?[['Вычислительная граница ошибки площади',fmt(validation.numericAreaErrorBoundMm2,12)+' мм². Это оценка арифметики, а не погрешность обмера.']]:[])]:[['Геометрическая проверка','Покрытие прямоугольных скатов и баланс материала проверены при расчёте.']];
  const warnings=[...(snapshot.diagnostics??validation?.diagnostics??[]).map(d=>['Ограничение расчёта',diagnosticText(d)]),...checks,['Сохранение источника','Результат и все страницы получены из одного неизменяемого снимка. Введённые параметры не подтверждают каталог, артикул, обмер или монтаж.']];
  if(snapshot.materialProfile)warnings.push(['Профиль','Условная модель по введённым параметрам. Производитель и артикул не подтверждены.']);
  flowTable('Проверка, предупреждения и происхождение',['Основание','Содержание'],warnings);
  const drawings=Array.from(drawingDOM?.children??[]).filter(el=>el.matches('svg')||el.querySelector('svg'));
  drawings.forEach((source,i)=>{const title=source.dataset.faceId?'Развёртка · '+faceLabel(source.dataset.faceId):'Общий план крыши',p=page(title);p.classList.add('print-drawing-page');const holder=n('div',undefined,'print-drawing'),clone=cleanClone(source,i);holder.append(clone);p.append(holder,n('p','Листы после подрезки: голубая заливка · нахлёсты: более тёмная заливка · удаляемый металл: светлая красная заливка · резы: красные линии · торцевые стыки: фиолетовый пунктир.','print-legend'),n('p','Размеры в миллиметрах. Координаты в таблицах и резах: сначала вдоль карниза от левого начала, затем вверх по поверхности. Номера листов совпадают с ведомостью. Масштаб страницы подбирается по скату. Положение замка, сторону подрезки и возможность крепления крайних полос нужно подтвердить по правилам профиля.','print-caption'));
    const labels=printLabels(clone,snapshot);
    if(labels.rows.length){
      p.append(n('p','Подписи, не помещающиеся на листах, вынесены в следующую таблицу «Подписи к схеме». Контуры показаны в прежнем масштабе.','print-caption'));
      p.style.breakAfter='auto';
      const legend=page('Подписи к схеме · '+title);legend.classList.add('print-label-legend');legend.style.breakInside='avoid';
      legend.append(n('p','Положение: вдоль карниза от левой базы / вверх по поверхности, мм. ID совпадают с индивидуальной ведомостью.'));
      legend.append(table(['ID листа','Положение: вдоль / вверх, мм','Полная ширина, мм','Длина заготовки, мм'],labels.rows,'print-labels'));
      for(const note of labels.notes)legend.append(n('p',note,'print-caption'));
    }else for(const note of labels.notes)p.append(n('p',note,'print-caption'));
  });
  for(const face of snapshot.faces??[]){const id=face.faceId??face.id,rows=snapshot.schedule.filter(row=>row.faceId===id);flowTable('Ведомость · '+faceLabel(id)+' · '+rows.length+' '+sheetNoun(rows.length),['Лист / ряд / часть','Вдоль / вверх, мм','Полная ширина, мм','Длина заготовки, мм','Резы'],rows.map(row=>[row.id+' / '+(row.rowId??row.sequence??'')+' / '+(row.part??1)+' из '+(row.parts??1),fmt(row.origin?.u??0)+' / '+fmt(row.origin?.v??0),fmt(row.widthMm),fmt(row.lengthMm,6)+(row.lengthRulesPassed===false?' · ОТКАЗ':''),cutsText(row.cuts)]),'print-schedule');}
  if(!(snapshot.faces?.length))flowTable('Полная ведомость листов',['Лист / скат','Вдоль / вверх, мм','Ширина, мм','Длина, мм','Резы'],snapshot.schedule.map(row=>[row.id+' / '+faceLabel(row.faceId),fmt(row.origin?.u??0)+' / '+fmt(row.origin?.v??0),fmt(row.widthMm),fmt(row.lengthMm,6),cutsText(row.cuts)]),'print-schedule');
  for(const face of snapshot.faces??[]){const id=face.faceId??face.id,rows=(snapshot.joints??[]).filter(j=>j.faceId===id);if(rows.length)flowTable('Торцевые стыки · '+faceLabel(id),['Стык / ряд','Нижний → верхний лист','Начало / конец, мм','Нахлёст, мм','Контур стыка Вдоль / вверх, мм'],rows.map(j=>[j.id+' / '+j.rowId,j.lowerSheetId+' → '+j.upperSheetId,fmt(j.startMm)+' / '+fmt(j.endMm),fmt(j.endLapMm),j.polygon.map(pt=>pt.map(v=>fmt(v)).join(' / ')).join('; ')]),'print-joints');}
  const groups=snapshot.groups??[];
  // Split unusually large groups so no ID is clipped or omitted.
  const groupRows=groups.flatMap(g=>chunks(g.ids??[],12).map((ids,i)=>[fmt(g.lengthMm,6),i?'Продолжение':g.count,ids.join(', ')]));
  if(groupRows.length)flowTable('Группы одинаковых длин',['Длина, мм','Всего листов','Номера листов'],groupRows,'print-groups');
  if(snapshot.faces?.some(f=>f.metrics))flowTable('Баланс по скатам · м²',['Скат','Покрытие','Брутто','Боковой / торцевой нахлёст','Подрезка / добавка длины'],snapshot.faces.filter(f=>f.metrics).map(f=>{const m=f.metrics;return [faceLabel(f.faceId),fmt(m.coverAreaMm2/1e6,6),fmt(m.grossAreaMm2/1e6,6),fmt((m.sideLapAreaMm2??m.lapAreaMm2)/1e6,6)+' / '+fmt((m.endLapAreaMm2??0)/1e6,6),fmt((m.geometricCutAreaMm2??m.sideCutAreaMm2??0)/1e6,6)+' / '+fmt(m.roundingAreaMm2/1e6,6)];}));
  const opt=snapshot.optimization;
  if(opt?.rows?.length){
    const rejected=new Map();
    const summaries=opt.rows.map(row=>{const chosen=row.candidates.find(c=>c.accepted&&c.parts===row.selected?.parts&&c.policy===row.selected?.policy);for(const c of row.candidates)if(!c.accepted)rejected.set(c.reason,(rejected.get(c.reason)??0)+1);return [row.rowId,chosen?chosen.parts+' / '+textValue(chosen.policy):'Нет принятого',chosen?fmt(chosen.grossAreaMm2/1e6,6):'',chosen?(chosen.lengthsMm??[]).map(v=>fmt(v,6)).join('; '):'',row.candidates.filter(c=>c.accepted).length+' / '+row.candidates.length];});
    flowTable('Лучшие среди проверенных вариантов · глобальный оптимум не доказан',['Ряд','Части / схема','Брутто, м²','Длины, мм','Принято / проверено'],summaries);
    if(rejected.size)flowTable('Причины отклонения вариантов · сводка',['Причина','Число отклонённых'],[...rejected].map(([reason,count])=>[roofingText(explainCandidateFailure(reason)),count]));
    const example=opt.rows.find(row=>row.selected?.parts>1)??opt.rows[0],selected=example.selected;
    const accepted=example.candidates.filter(c=>c.accepted).sort((a,b)=>a.grossAreaMm2-b.grossAreaMm2||a.parts-b.parts||a.policy.localeCompare(b.policy));
    const chosen=accepted.find(c=>c.parts===selected?.parts&&c.policy===selected?.policy),alternatives=accepted.filter(c=>c!==chosen).slice(0,3),p=page('Пример сравнения · '+example.rowId);
    p.append(n('p',roofingText(opt.claim)),n('p','Показан выбранный вариант и до трёх допустимых альтернатив одного ряда. Полный проверенный набор доступен в экранном расчёте.'));
    p.append(table(['Вариант','Части / схема','Брутто, м²','Длины, мм'],[...(chosen?[chosen]:[]),...alternatives].map(c=>[c===chosen?'Выбран':'Альтернатива',c.parts+' / '+textValue(c.policy),fmt(c.grossAreaMm2/1e6,6),(c.lengthsMm??[]).map(v=>fmt(v,6)).join('; ')])));
  }
  root.append(n('p','Предварительный документ. Для заказа требуется проверка профиля, доступных длин, обмера и монтажа.','print-foot'));
  return root;
}

export function mountPrint({getSnapshot,getDrawing=()=>document.getElementById('drawing'),button}={}){
  styles();const control=button??n('button','Печать предварительного расчёта','print-action');control.type='button';control.id=control.id||'print-calculation';
  if(!button){const anchor=document.getElementById('calculate');(anchor?.parentElement??document.body).append(control);}
  const clear=()=>{document.getElementById(ROOT_ID)?.remove();control.disabled=!printable(getSnapshot?.());};
  function sync(){control.disabled=!printable(getSnapshot?.());if(control.disabled)clear();return !control.disabled;}
  function prepare(){return renderPrint(getSnapshot?.(),getDrawing());}
  function print(){if(!sync())return false;prepare();window.print();return true;}
  control.addEventListener('click',print);window.addEventListener('beforeprint',prepare);window.addEventListener('afterprint',clear);sync();
  return {sync,clear,print};
}
