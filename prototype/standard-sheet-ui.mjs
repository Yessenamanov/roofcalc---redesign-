// All representations consume the same stock snapshot. No dimension is calculated from labels.
import {faceLabel,PRELIMINARY_WARNING} from './roofing-language.mjs';
export const stockFormat=v=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:6}).format(v);
// Presentation only. The physical snapshot and exact schedule retain all digits.
const screenDimension=v=>Number(v.toFixed(1));
const practical=v=>{const rounded=screenDimension(v);return (rounded!==v?'≈':'')+new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(rounded);};
const practicalDims=(l,w)=>practical(l)+' × '+practical(w)+' мм';
export const STOCK_PRECISION='На экране размеры округлены до 0,1 мм, площади до 0,01 м²; знак ≈ означает округление. Это не точность обмера и не допуск резки. Точные значения приведены в подробностях.';
export function stockEdgeWarnings(s){
  if(s?.supply?.mode!=='STANDARD_6000')return [];
  // A presentation/geometric risk, not a minimum installation width:
  // positive additional coverage disappears at the existing 0.1 mm screen precision.
  return s.schedule.filter(r=>['LAST','FIRST_AND_LAST'].includes(r.edgePosition)&&r.requiredCover.additionalCoverageWidthMm>0&&screenDimension(r.requiredCover.additionalCoverageWidthMm)===0).map(r=>({
    code:'STOCK_EDGE_COVERAGE_ROUNDS_TO_ZERO',sheetId:r.id,
    message:faceLabel(r.faceId)+' · '+r.id+': крайняя полоса почти не добавляет покрытия. Сохраняемая ширина '+stockFormat(r.installedFootprint.widthMm)+' мм, из неё боковой нахлёст '+stockFormat(r.sideLapWidthMm)+' мм; добавочное покрытие '+stockFormat(r.requiredCover.additionalCoverageWidthMm)+' мм. Эта положительная добавка округляется до 0 мм при точности основного экрана 0,1 мм. Возможность крепления и монтажа такой полосы не подтверждена. Проверьте фактическую длину карниза и крайний лист. Количество листов не уменьшено; это не заводской порог допустимости.'
  }));
}
export function stockLengthMessage({faceId,rowId,requiredLengthMm,selectedLengthMm,maxLengthMm=null}){
  const fixed=selectedLengthMm>6000,user=maxLengthMm!==null&&selectedLengthMm>maxLengthMm;
  if(!fixed&&!user)return null;
  const exact=v=>stockFormat(v)+(v>0&&v<0.0000005?' (меньше 0,000001)':'');
  return faceLabel(faceId)+(rowId?' · '+rowId:'')+': покрытие '+exact(requiredLengthMm)+' мм; требуется '+exact(selectedLengthMm)+' мм после запаса, минимума и шага. '+
    (fixed?'Исходный лист всегда 6000 мм: превышение на '+exact(selectedLengthMm-6000)+' мм. ':'')+
    (user?'Введённый максимум '+exact(maxLengthMm)+' мм: превышение на '+exact(selectedLengthMm-maxLengthMm)+' мм. ':'')+
    (!fixed?'Исходник 6000 мм подходит по длине, но введённый максимум строже. ':'')+
    'Расчёт отклонён; составной ряд не создаётся. Проверьте фактическую длину покрытия и явно введённые ограничения в исходных данных.';
}
export function stockSnapshotLengthFailure(s){
  const max=s.input.maxMm===''?null:Number(String(s.input.maxMm).trim().replace(',','.'));
  for(const r of s.schedule){const message=stockLengthMessage({faceId:r.faceId,rowId:r.id,requiredLengthMm:r.requiredLengthMm,selectedLengthMm:r.lengthMm,maxLengthMm:Number.isFinite(max)?max:null});if(message)return message;}
  return null;
}
const f=stockFormat,$=id=>document.getElementById(id),ns='http://www.w3.org/2000/svg';
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const svg=(tag,attrs={},text)=>{const e=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;};
export const STOCK_NOTE='Предварительный раскрой. Резы, кромки и крепление не подтверждены. Ширина реза неизвестна; отрезки номинальные и не гарантированы. Повторное применение выключено, поэтому отрезки не уменьшают закупку. Заказный экспорт запрещён.';
const opName={SOURCE_LENGTH:'Поперечный рез до выбранной длины',FINISH_LENGTH:'Доводка верхнего торца до контура',WIDTH:'Подрезка справа по ширине'};
const dims=(l,w)=>f(l)+' × '+f(w)+' мм';
const label=r=>faceLabel(r.faceId)+' · лист №'+r.sequence;
export function stockCells(r){return [r.id,faceLabel(r.faceId)+' / '+r.sequence,
  f(r.requiredCover.lengthMm),f(r.sourceBlank.lengthMm),f(r.cutTarget.lengthMm),
  f(r.installedFootprint.lengthMm)+' / '+f(r.widthMm)+' → '+f(r.installedFootprint.widthMm),
  r.offcuts.map(o=>o.id+': '+dims(o.lengthMm,o.widthMm)).join('; ')||'Нет в номинальной модели',
  r.cutOperations.map(o=>o.id+': '+opName[o.kind]+' на '+f(o.atMm)+' мм').join('; ')||'Резов нет; монтаж не подтверждён'];}
export const stockHeaders=['ID листа','Скат / №','Покрытие, мм','Источник, мм','Выбранная длина, мм','Контур: длина / полная → сохраняемая ширина, мм','Остатки (длина × ширина)','Операции: все неподтверждены'];
export function stockMetrics(s){const m=s.metrics;return [
  ['Исходные листы 6 м',m.blankCount,'шт.'],['Закупленный метраж',m.runningLengthMm/1000,'м'],['Закупленный металл',m.grossAreaMm2/1e6,'м²'],
  ['Металл после всех подрезок',m.retainedAreaMm2/1e6,'м²'],['Требуемое покрытие',m.coverAreaMm2/1e6,'м²'],
  ['Основные отрезки по длине',m.sourceLengthOffcutAreaMm2/1e6,'м²'],['Доводка длины до контура',m.finishingLengthOffcutAreaMm2/1e6,'м²'],
  ['Подрезки по ширине',m.sideCutAreaMm2/1e6,'м²'],['Боковые нахлёсты',m.sideLapAreaMm2/1e6,'м²'],['Торцевые нахлёсты',0,'м²'],['Потенциальные отходы',m.removedAreaMm2/1e6,'м²']];}
function sheetGroup(r,points,onSelect){
  const g=svg('g',{'data-sheet-id':r.id,class:'stock-sheet',...(onSelect?{role:'button',tabindex:0,'aria-pressed':'false','aria-label':label(r)+', контур '+dims(r.installedFootprint.lengthMm,r.installedFootprint.widthMm)}:{})});
  g.append(svg('title',{},r.id+' · '+label(r)+' · контур '+dims(r.installedFootprint.lengthMm,r.installedFootprint.widthMm)),svg('polygon',{points:points.map(p=>p.join(',')).join(' '),class:'stock-metal'}));
  if(onSelect){g.addEventListener('click',()=>onSelect(r.id));g.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();onSelect(r.id);}});}
  return g;
}
export function stockFaceSVG(s,face,onSelect){
  const display=onSelect?practical:f,b=face.cover,W=b.width,H=b.height,pad=700;
  const measured=face.measuredPolygon??(()=>{const height=s.faces.find(f=>f.faceId===face.faceId).surfaceLengthMm,eave=Number(s.input.eaveMm);return [[0,eave],[W,eave],[W,eave+height],[0,eave+height]];})();
  const measuredYs=measured.map(p=>b.y+H-p[1]),lo=Math.min(0,...measuredYs),hi=Math.max(H,...measuredYs);
  const root=svg('svg',{viewBox:`${b.x-pad} ${lo-pad} ${W+pad*2} ${hi-lo+pad*2.5}`,role:'group','aria-label':faceLabel(face.faceId)+' точная развёртка по поверхности, все размеры в мм',class:'stock-face-svg'});
  const flip=([x,y])=>[x,b.y+H-y],size=Math.min(180,W/40,H/12),text=(x,y,t,attrs={})=>root.append(svg('text',{x,y,'font-size':size,...attrs},t));
  text(b.x,lo-250,'К коньку · верх ската');
  for(const sheet of face.sheets){const r=s.schedule.find(r=>r.id===sheet.id),p=r.installedFootprint.polygon.map(flip),g=sheetGroup(r,p,onSelect),c=r.installedFootprint;
    const lw=r.sideLapWidthMm;
    if(lw)g.append(svg('rect',{x:c.x,y:flip([0,c.y+c.height])[1],width:Math.min(lw,c.width),height:c.height,class:'stock-lap'}));
    const middle=c.x+c.width/2,room=c.width>size*2.4;
    // Small edge strips use a numbered leader; precise values stay in the adjacent card.
    const x=room?middle:middle+GAP(),y=H*.43;
    function GAP(){return size*1.5;}
    if(!room)g.append(svg('line',{x1:middle,y1:y+size,x2:x,y2:y,class:'stock-leader'}));
    g.append(svg('text',{x,y,'font-size':size,'text-anchor':'middle',class:'stock-number'},'№'+r.sequence));
    if(room){g.append(svg('text',{x,y:y+size*1.6,'font-size':size*.75,'text-anchor':'middle'},display(r.cutTarget.lengthMm)+' мм'),svg('text',{x,y:y+size*2.9,'font-size':size*.65,'text-anchor':'middle'},display(c.width)+' мм шир.'));}
    if(c.width<r.widthMm)g.append(svg('line',{x1:c.x+c.width,y1:flip([0,c.y])[1],x2:c.x+c.width,y2:flip([0,c.y+c.height])[1],class:'stock-cut-line'}));
    if(r.cutOperations.some(o=>o.axis==='LENGTH'))g.append(svg('line',{x1:c.x,y1:flip([0,c.y+c.height])[1],x2:c.x+c.width,y2:flip([0,c.y+c.height])[1],class:'stock-cut-line'}));
    root.append(g);
  }
  root.append(svg('polygon',{points:measured.map(flip).map(p=>p.join(',')).join(' '),fill:'none',stroke:'#445e6c','stroke-dasharray':'3 3','stroke-width':1.5,'vector-effect':'non-scaling-stroke','pointer-events':'none','data-measured-outline':face.faceId}));
  text(b.x,hi+300,'Карниз · '+display(W)+' мм · монтаж слева направо →');
  text(b.x,hi+560,'Контур '+display(H)+' мм; пунктир: исходный скат');
  const eave=face.boundary?.eaveMm??Number(s.input.eaveMm),ridge=face.boundary?.ridgeMm??Number(s.input.ridgeMm);
  text(b.x,hi+790,'Выпуск '+display(eave)+' мм · отступ от конька '+display(ridge)+' мм');
  return root;
}
export function stockRoofSVG(s,onSelect){
  if(!s.geometryInput?.model)return null;
  const vertices=s.geometryInput.model.vertices;
  // Surface coordinates are the established chart: eave direction and inward slope.
  const xyz=(d,[u,v])=>{const [a,b]=d.eave.map(id=>vertices[id]),axis=a[0]!==b[0]?0:1,other=1-axis,top=d.vertexIds.map(id=>vertices[id]).find(p=>p[other]!==a[other]),run=top[other]-a[other],rise=top[2]-a[2],slant=Math.hypot(run,rise),p=[...a];p[axis]+=u*Math.sign(b[axis]-a[axis]);p[other]+=v*run/slant;p[2]+=v*rise/slant;return p;};
  // A high orthographic camera keeps both roof planes visible, even on steep roofs.
  // Only the camera changes; every point still comes from the original XYZ model.
  const ridgeHeight=vertices.R0[2]-vertices.E0[2],nearRun=vertices.R0[1]-vertices.E0[1],farRun=vertices.E2[1]-vertices.R0[1];
  const cameraZ=.3*Math.min(nearRun,farRun)/ridgeHeight;
  const project=([x,y,z])=>[x*.85-y*.4,y*.6+x*.13-z*cameraZ];
  const polygons=s.drawings.flatMap(d=>d.sheets.map(r=>({r,points:r.installedFootprint.polygon.map(p=>project(xyz(d,p)))})));
  const points=polygons.flatMap(p=>p.points),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y,pad=w*.05;
  const root=svg('svg',{viewBox:`${x-pad} ${y-pad} ${w+pad*2} ${h+pad*2}`,role:'group','aria-label':'Аксонометрия S19 по расчётным координатам. Выберите лист. Размеры не подтверждены натурным обмером.',class:'stock-roof-svg'});
  for(const {r,points}of polygons){const g=sheetGroup(r,points,onSelect),cx=points.reduce((n,p)=>n+p[0],0)/4,cy=points.reduce((n,p)=>n+p[1],0)/4;g.append(svg('text',{x:cx,y:cy,'text-anchor':'middle','font-size':w/75},r.faceId.slice(1)+'/'+r.sequence));root.append(g);}
  const ridge=['R0','R1'].map(id=>project(vertices[id]));root.append(svg('line',{x1:ridge[0][0],y1:ridge[0][1],x2:ridge[1][0],y2:ridge[1][1],class:'stock-ridge'}));
  for(const face of s.drawings){const points=polygons.filter(p=>p.r.faceId===face.faceId).flatMap(p=>p.points),cx=points.reduce((sum,p)=>sum+p[0],0)/points.length,cy=points.reduce((sum,p)=>sum+p[1],0)/points.length;root.append(svg('text',{x:cx,y:cy-w*.025,'text-anchor':'middle','font-size':w/48,class:'stock-face-label'},faceLabel(face.faceId)));}
  return root;
}
function cutSummary(r){
  const block=n('div',undefined,'stock-cut-summary');
  block.append(n('p','Было: '+practical(r.sourceBlank.lengthMm)+' мм · полная ширина '+practical(r.widthMm)+' мм'),n('p','Останется после всех подрезок: '+practicalDims(r.installedFootprint.lengthMm,r.installedFootprint.widthMm),'stock-retained'));
  const bar=n('div',undefined,'stock-strip');bar.setAttribute('role','img');bar.setAttribute('aria-label','Исходный лист: сохраняемая длина '+practical(r.installedFootprint.lengthMm)+' мм и отдельные отрезки по длине. Боковая подрезка показана ниже.');
  const kept=n('span',undefined,'stock-strip-kept');kept.style.flexGrow=String(r.installedFootprint.lengthMm);bar.append(kept);
  for(const o of r.offcuts.filter(o=>o.kind!=='WIDTH')){const piece=n('span',undefined,'stock-strip-offcut');piece.style.flexGrow=String(o.lengthMm);piece.title=o.id;bar.append(piece);}block.append(bar,n('p','Сохраняемая часть и отрезки по длине; боковая подрезка отдельно.','hint'));
  const list=n('ol',undefined,'stock-steps');
  for(const op of r.cutOperations){const o=r.offcuts.find(o=>o.id===op.offcutID),li=n('li');
    li.append(n('strong',({SOURCE_LENGTH:'Первый поперечный рез: оставить ',FINISH_LENGTH:'Доводка до покрытия: оставить ',WIDTH:'Боковая подрезка: оставить ширину '}[op.kind])+practical(op.atMm)+' мм'),n('span','Отрезок '+practicalDims(o.lengthMm,o.widthMm)+' · '+o.id));list.append(li);}
  if(!r.cutOperations.length)list.append(n('li','В номинальной модели резов нет.'));
  block.append(list,n('p','Покрытие '+practical(r.requiredCover.lengthMm)+' мм + явно заданный запас '+practical(r.cutTarget.allowanceMm)+' мм; после минимума и шага выбрано '+practical(r.cutTarget.lengthMm)+' мм.','hint'));
  return block;
}
function sheetDetails(r,open=false){
  const details=n('details');details.open=open;details.append(n('summary','Точные размеры, операции и ID'));
  details.append(n('p','Исходник '+r.sourceBlank.id+': '+dims(r.sourceBlank.lengthMm,r.widthMm)),n('p','Покрытие '+f(r.requiredCover.lengthMm)+' мм; запас '+f(r.cutTarget.allowanceMm)+' мм; выбранная длина '+f(r.cutTarget.lengthMm)+' мм; сохраняемый контур '+dims(r.installedFootprint.lengthMm,r.installedFootprint.widthMm)),n('p','Нахлёст '+f(r.sideLapWidthMm)+' мм; добавочное покрытие по ширине '+f(r.requiredCover.additionalCoverageWidthMm)+' мм.'));
  const list=n('ol');for(const op of r.cutOperations){const o=r.offcuts.find(o=>o.id===op.offcutID);list.append(n('li',op.id+' · '+opName[op.kind]+': '+f(op.atMm)+' мм. '+o.id+' = '+dims(o.lengthMm,o.widthMm)+'. Допустимость не подтверждена.'));}details.append(list);return details;
}
export function stockCutPanel(r,{print=false}={}){
  const panel=n('section',undefined,'stock-cut-panel');panel.dataset.cutSheetId=r.id;
  panel.append(n('h3',label(r)+' · '+r.id),print?n('p','Исходный лист '+dims(r.sourceBlank.lengthMm,r.widthMm)):cutSummary(r));
  const G=r.widthMm,root=svg('svg',{viewBox:`-100 -400 6300 ${G+1000}`,role:'img','aria-label':r.id+' раскрой исходного листа 6000 мм, длина по горизонтали',class:'stock-cut-svg'});
  root.append(svg('rect',{x:0,y:0,width:6000,height:G,class:'stock-source'}));
  root.append(svg('rect',{x:0,y:0,width:r.installedFootprint.lengthMm,height:r.installedFootprint.widthMm,class:'stock-metal'}));
  for(const o of r.offcuts){const b=o.localBox;root.append(svg('rect',{x:b.y,y:b.x,width:b.height,height:b.width,class:'stock-offcut','data-offcut-id':o.id}));}
  for(const o of r.cutOperations){const a=o.axis==='LENGTH'?{x1:o.atMm,x2:o.atMm,y1:0,y2:G}:{x1:0,x2:r.requiredCover.lengthMm,y1:o.atMm,y2:o.atMm};root.append(svg('line',{...a,class:'stock-cut-line','data-cut-operation':o.id}));}
  root.append(svg('text',{x:0,y:-150,'font-size':160},'6000 мм · длина исходной заготовки'),svg('text',{x:80,y:G+260,'font-size':145},'Контур: '+dims(r.installedFootprint.lengthMm,r.installedFootprint.widthMm)));
  const details=sheetDetails(r,print);details.append(root);panel.append(details);if(print)panel.append(n('p',STOCK_PRECISION,'hint'),n('p',STOCK_NOTE,'hint'));
  return panel;
}
function faceSummary(s){
  const block=n('div',undefined,'stock-face-summary');
  for(const face of s.drawings){const rows=s.schedule.filter(r=>r.faceId===face.faceId),groups=new Map();for(const r of rows){const key=r.cutTarget.lengthMm;groups.set(key,(groups.get(key)??0)+1);}
    block.append(n('p',faceLabel(face.faceId)+': '+rows.length+' исходных листов по 6000 мм; первый рез / выбранная длина: '+[...groups].map(([length,count])=>count+' × '+practical(length)+' мм').join('; ')+'. Покрытие '+practical(rows[0].requiredCover.lengthMm)+' мм.'));}
  return block;
}
function metricList(s){const dl=n('dl',undefined,'stock-data');for(const [k,v,u]of stockMetrics(s)){dl.append(n('dt',k),n('dd',f(v)+' '+u));}return dl;}
export function renderStandardPrint(root,s){
  root.classList.add('stock-print');root.dataset.stockSnapshot='STANDARD_6000';
  root.append(n('h1','Стандартные листы 6 м · предварительный расчёт'),n('p',PRELIMINARY_WARNING,'print-warning'),n('p',STOCK_NOTE),n('p',STOCK_PRECISION),faceSummary(s),metricList(s));
  const section=(title,content)=>{const e=n('section',undefined,'stock-print-page');e.append(n('h2',title),content);root.append(e);};
  const roof=stockRoofSVG(s);if(roof)section('На крыше · геометрия по введённым размерам',roof);
  for(const face of s.drawings)section(faceLabel(face.faceId)+' подробно · все размеры в мм',stockFaceSVG(s,face));
  const table=n('table',undefined,'stock-print-schedule'),head=n('thead'),tr=n('tr');for(const h of stockHeaders)tr.append(n('th',h));head.append(tr);table.append(head);const body=n('tbody');for(const r of s.schedule){const row=n('tr');row.dataset.sheetId=r.id;for(const cell of stockCells(r))row.append(n('td',cell));body.append(row);}table.append(body);section('Ведомость: каждый ID соответствует одной заготовке 6000 мм',table);
  // One diagram for each distinct physical operation/dimension pattern, with all member IDs.
  const groups=new Map();for(const r of s.schedule){const key=JSON.stringify([r.requiredCover.lengthMm,r.cutTarget.lengthMm,r.installedFootprint.widthMm,r.widthMm]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  for(const rows of groups.values()){const block=stockCutPanel(rows[0],{print:true});block.append(n('p','Та же схема размеров для отдельных заготовок: '+rows.map(r=>r.id).join(', ')));section('Раскрой 6 м · '+rows[0].id,block);}
  if(s.survey){const block=n('div');for(const face of s.survey.faces){block.append(n('h3',faceLabel(face.faceId)));for(const o of face.observations)block.append(n('p',o.name+': '+f(o.measuredLengthMm)+' мм; положение '+f(o.positionMm)+' мм; поправка выпуска '+f(o.additionalEaveMm)+' мм; верхняя поправка '+f(o.upperCorrectionMm)+' мм.'));block.append(n('p','Огибающая '+f(face.coverageLengthMm)+' мм; запас '+f(face.trimAllowanceMm)+' мм. Неизмеренные участки не подтверждены.'));}section('Исходные обмеры и поправки',block);}
  const conditions=n('ul');for(const d of [...s.diagnostics,...stockEdgeWarnings(s)])conditions.append(n('li',d.message));section('Ограничения расчёта',conditions);
  return root;
}
function styles(){if($('stock-style'))return;const e=n('style');e.id='stock-style';e.textContent=`
 .stock-sheet{cursor:pointer;outline:none}.stock-metal{fill:#e6ebed;stroke:#637781;stroke-width:1.1;vector-effect:non-scaling-stroke}.stock-sheet:hover .stock-metal{fill:#dce5e9}.stock-sheet[aria-pressed=true] .stock-metal{fill:#c9e6f3;stroke:#185775;stroke-width:2}.stock-sheet:focus .stock-metal{stroke:#185775;stroke-width:3}.stock-sheet text{fill:#243d4b;pointer-events:none}.stock-lap{fill:#a7b8c0;opacity:.65;pointer-events:none}.stock-cut-line{stroke:#9b542f;stroke-width:1.3;stroke-dasharray:5 4;vector-effect:non-scaling-stroke;pointer-events:none}.stock-leader,.stock-ridge{stroke:#324f5f;stroke-width:2;vector-effect:non-scaling-stroke}.stock-source{fill:#fafbfb;stroke:#617783;stroke-width:1;vector-effect:non-scaling-stroke}.stock-offcut{fill:#f6ebdf;stroke:#ae9476;stroke-width:.6;vector-effect:non-scaling-stroke}.stock-face-svg,.stock-roof-svg,.stock-cut-svg{width:100%;height:auto;display:block;max-height:470px}.stock-face-svg{min-width:650px}.stock-view{overflow:auto}.stock-data{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px 16px;margin:12px 0;font-size:13px;font-variant-numeric:tabular-nums}.stock-data dt{color:#536779}.stock-data dd{margin:0;font-weight:600;overflow-wrap:anywhere}.stock-card{border-top:1px solid #d7e0e5;padding-top:14px;margin-top:16px}.stock-card h3{margin:0 0 8px}.stock-card p{margin:6px 0;font-size:13px}.stock-cut-panel ol{padding-left:22px;font-size:13px}.stock-cut-panel li{margin:10px 0;overflow-wrap:anywhere}.stock-schedule{min-width:1200px} .results[data-view=cut] .schedule-panel{display:none} .stock-view[hidden]{display:none!important}
 @media(max-width:520px){.stock-data{grid-template-columns:minmax(0,1fr) minmax(0,1fr);font-size:12px;gap:8px}.stock-roof-svg{min-height:200px}.stock-cut-panel p{font-size:13px}.view-nav{flex-wrap:wrap}.stock-cut-svg{min-height:110px}}
 .stock-strip{display:flex;height:32px;gap:2px;margin:14px 0 6px;overflow:hidden}.stock-strip>span{flex-basis:0;min-width:2px}.stock-strip-kept{background:#c9e6f3;border:1px solid #185775}.stock-strip-offcut{background:#f6ebdf;border:1px solid #ae9476}.stock-retained{font-weight:600}.stock-steps{padding-left:22px}.stock-steps li{margin:12px 0}.stock-steps span{display:block;margin-top:4px}.stock-cut-panel details,.stock-card details{margin-top:14px}.stock-face-summary{margin:12px 0}.stock-face-summary p{margin:8px 0}.stock-sheet-picker{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}.stock-sheet-picker button{min-height:44px}.stock-sheet-picker button[aria-pressed=true]{background:#185775;color:#fff}.stock-face-label{fill:#183c50;paint-order:stroke;stroke:#fff;stroke-width:5px;pointer-events:none}.results[data-view=cut] #stock-card{display:none}.stock-card,.stock-cut-panel{overflow-wrap:anywhere}.stock-card button{min-height:44px;margin:6px 8px 0 0}
 @media(max-width:520px){.stock-face-svg{min-width:0}.stock-face-summary p,.stock-steps li{font-size:14px}.stock-view .stock-face-svg text{font-size:180px}.stock-view .stock-face-svg{min-height:0}.stock-cut-panel .stock-cut-svg{min-height:0}.stock-cut-summary p{font-size:14px}.stock-cut-summary .hint{font-size:12px}.stock-card .stock-retained{font-size:15px}}
 @media print{#cover-print-root .stock-print-page{break-before:page;break-inside:auto}#cover-print-root .stock-roof-svg,#cover-print-root .stock-face-svg{height:125mm;width:100%;min-width:0}#cover-print-root .stock-cut-svg{height:54mm;width:100%;min-width:0}#cover-print-root .stock-data{font-size:10pt;grid-template-columns:1fr 1fr;max-width:170mm}#cover-print-root .stock-print-schedule{font-size:8pt}#cover-print-root .stock-print-schedule th,#cover-print-root .stock-print-schedule td{font-size:8pt}#cover-print-root .stock-print-schedule th:nth-child(1){width:8%}#cover-print-root .stock-print-schedule th:nth-child(2){width:7%}#cover-print-root .stock-print-schedule th:nth-child(3),#cover-print-root .stock-print-schedule th:nth-child(4),#cover-print-root .stock-print-schedule th:nth-child(5){width:8%}#cover-print-root .stock-print-schedule th:nth-child(6){width:13%}#cover-print-root .stock-print-schedule th:nth-child(7){width:23%}#cover-print-root .stock-print-schedule th:nth-child(8){width:25%}}
 `;document.head.append(e);}
export function mountStandardSheetUI({getSnapshot,onSelect,onFace}){
  styles();let selected=null,legacyHeader=null,legacyLabels=null;
  const originalFields=new Map(['min-length','max-length','step-length'].map(id=>[id,{label:document.querySelector('label[for="'+id+'"]').textContent,help:$(id+'-help').textContent}]));
  function syncFields(){const active=$('supply-mode').value==='STANDARD_6000',copy={
    'min-length':['Минимум после первого реза, мм','Нижняя граница выбранной длины: покрытие с запасом сначала доводится до этого минимума, затем округляется вверх по шагу. Пусто: без дополнительного минимума.'],
    'max-length':['Предел выбранной длины после первого реза, мм','Ваше дополнительное ограничение. Пусто: без него. Исходный складской лист всегда 6000 мм; больший максимум не удлиняет исходник.'],
    'step-length':['Шаг округления длины вверх, мм','Выбранная длина кратна шагу от 0 мм. Например, 5995 мм при шаге 10 дают 6000 мм. Пусто: без сетки. Исходник остаётся 6000 мм.']};
    for(const [id,old]of originalFields){document.querySelector('label[for="'+id+'"]').textContent=active?copy[id][0]:old.label;$(id+'-help').textContent=active?copy[id][1]:old.help;}
  }
  const cutButton=n('button','Раскрой 6 м');cutButton.type='button';cutButton.dataset.view='cut';cutButton.hidden=true;document.querySelector('.view-nav').insertBefore(cutButton,document.querySelector('button[data-view=schedule]'));
  function clear(){
    $('stock-card')?.remove();$('stock-schedule-summary')?.remove();$('stock-purchase-summary')?.remove();const details=$('stock-table-details');if(details){details.before(details.querySelector('.tablewrap'));details.remove();}cutButton.hidden=true;
    if(legacyHeader){$('schedule').closest('table').tHead.replaceWith(legacyHeader);legacyHeader=null;$('schedule').closest('table').classList.remove('stock-schedule');}
    if(legacyLabels){for(const [v,t]of Object.entries(legacyLabels))document.querySelector('button[data-view='+v+']').textContent=t;legacyLabels=null;}
  }
  function select(id){const s=getSnapshot();if(!s?.supply)return;const r=s.schedule.find(r=>r.id===id);if(!r)return;selected=id;
    document.querySelectorAll('#drawing [data-sheet-id]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.sheetId===id)));
    document.querySelectorAll('.stock-sheet-picker [data-sheet-id]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.sheetId===id)));
    const card=$('stock-card');if(card){card.replaceChildren(n('h3',label(r)+' · '+id),cutSummary(r),sheetDetails(r),n('p',STOCK_PRECISION,'hint'));for(const [view,text]of [['cut','Показать раскрой листа'],['schedule','Открыть ведомость']]){const button=n('button',text);button.type='button';button.addEventListener('click',()=>document.querySelector('button[data-view='+view+']').click());card.append(button);}}
    const cut=$('stock-cut-view');if(cut)cut.replaceChildren(stockCutPanel(r));
    $('selection').textContent=label(r)+' · '+id+' · останется '+practicalDims(r.installedFootprint.lengthMm,r.installedFootprint.widthMm);
  }
  function setView(view,faceId){const s=getSnapshot();if(!s?.supply)return false;
    for(const el of $('drawing').querySelectorAll('.stock-view'))el.hidden=el.dataset.stockView!==view||(view==='layout'&&faceId&&el.dataset.faceId!==faceId);
    $('drawing-title').textContent={overview:'На крыше',layout:'Скат подробно',cut:'Раскрой листа 6 м',schedule:'Ведомость'}[view];
    $('drawing-legend').hidden=true;$('drawing-help').textContent=view==='overview'?(s.geometryInput?'Скат 1 и скат 2 показаны по расчётным координатам, без натурного обмера. Выберите лист; голубым отмечен выбранный.':'Развёртки по заданным длинам. Уклон и пространственное положение неизвестны. Выберите лист.'):'Все размеры в миллиметрах. Первый рез задаёт выбранную длину; после доводки остаётся требуемый контур. Выбранный лист связан с ведомостью.';
    return true;
  }
  function render(s){
    legacyHeader=$('schedule').closest('table').tHead.cloneNode(true);legacyLabels={overview:document.querySelector('button[data-view=overview]').textContent,layout:document.querySelector('button[data-view=layout]').textContent};
    document.querySelector('button[data-view=overview]').textContent='На крыше';document.querySelector('button[data-view=layout]').textContent='Скат подробно';cutButton.hidden=false;
    $('status').textContent='Предварительная раскладка · стандартные листы 6 м';$('explanation').textContent=STOCK_NOTE;
    $('proof').replaceChildren(n('span','Одна заготовка 6000 мм на каждый ID'),n('span','Заказный экспорт запрещён'));
    const primary=[...stockMetrics(s).slice(0,3),['Номинальные отрезки и потери',s.metrics.removedAreaMm2/1e6,'м²'],['Боковые нахлёсты отдельно',s.metrics.sideLapAreaMm2/1e6,'м²'],...stockMetrics(s).slice(3).filter(([k])=>!['Боковые нахлёсты','Потенциальные отходы'].includes(k))];
    for(const [k,v,u]of primary){const e=n('div'),rounded=Number(v.toFixed(2));e.append(n('dt',k),n('dd',(rounded!==v?'≈':'')+new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(rounded)+' '+u));$('metrics').append(e);}
    $('diagnostics').replaceChildren(...[...new Set([...s.diagnostics,...stockEdgeWarnings(s)].map(d=>d.message))].map(message=>n('li',message)));$('profile').replaceChildren(n('p','Минимум, максимум и шаг ограничивают выбранную длину после первого реза. Исходник всегда 6000 мм. Точный профиль, резы и крепление требуют проверки.','hint'));
    const purchase=faceSummary(s);purchase.id='stock-purchase-summary';purchase.prepend(n('p','Всего '+s.schedule.length+' исходных листов по 6000 мм · '+f(s.metrics.runningLengthMm/1000)+' пог. м закупки.'));purchase.append(n('p',STOCK_PRECISION,'hint'));$('metrics').after(purchase);$('draft-summary').replaceChildren();
    $('drawing').replaceChildren();const overview=n('div',undefined,'stock-view');overview.dataset.stockView='overview';const roof=stockRoofSVG(s,onSelect);
    if(roof)overview.append(roof);else for(const face of s.drawings){overview.append(n('h3',faceLabel(face.faceId)),stockFaceSVG(s,face,onSelect));} $('drawing').append(overview);
    for(const face of s.drawings){const div=n('div',undefined,'stock-view');div.dataset.stockView='layout';div.dataset.faceId=face.faceId;div.append(n('h3',faceLabel(face.faceId)+' · '+face.sheets.length+' листов'),stockFaceSVG(s,face,onSelect));$('drawing').append(div);}
    const cut=n('div',undefined,'stock-view');cut.id='stock-cut-view';cut.dataset.stockView='cut';$('drawing').append(cut);
    const card=n('section',undefined,'stock-card');card.id='stock-card';card.setAttribute('aria-live','polite');$('drawing').after(card);
    const table=$('schedule').closest('table');table.classList.add('stock-schedule');const head=n('thead'),hr=n('tr');for(const h of stockHeaders){const th=n('th',h);th.scope='col';hr.append(th);}head.append(hr);table.tHead.replaceWith(head);$('schedule').replaceChildren();
    for(const r of s.schedule){const tr=n('tr');tr.dataset.sheetId=r.id;tr.dataset.faceId=r.faceId;tr.dataset.ordered='true';tr.setAttribute('aria-selected','false');stockCells(r).forEach((value,i)=>{const td=n('td');if(i===0){const b=n('button',value);b.addEventListener('click',()=>onSelect(r.id));td.append(b);}else td.textContent=value;tr.append(td);});$('schedule').append(tr);}
    const summary=n('section');summary.id='stock-schedule-summary';summary.append(faceSummary(s),n('p','Выберите номер, чтобы увидеть сохраняемые размеры и отдельные отрезки.'));
    for(const face of s.drawings){summary.append(n('h3',faceLabel(face.faceId)));const picker=n('div',undefined,'stock-sheet-picker');for(const r of s.schedule.filter(r=>r.faceId===face.faceId)){const b=n('button','№'+r.sequence+' · '+r.id);b.type='button';b.dataset.sheetId=r.id;b.setAttribute('aria-pressed','false');b.addEventListener('click',()=>{onSelect(r.id);cutButton.click();});picker.append(b);}summary.append(picker);}
    const wrap=table.closest('.tablewrap'),details=n('details');details.id='stock-table-details';details.append(n('summary','Полная инженерная ведомость: точные числа, резы и ID'));wrap.before(summary,details);details.append(wrap);
    $('schedule-note').textContent=STOCK_NOTE;onSelect(s.schedule[0].id);setView(document.querySelector('.results').dataset.view,s.drawings[0].faceId);
  }
  return {render,clear,select,setView,syncFields,get selected(){return selected;}};
}
