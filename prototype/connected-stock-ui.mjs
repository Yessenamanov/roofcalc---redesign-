// S11/S12/S13 presentation: every polygon, coordinate, ID and quantity comes from one stock snapshot.
import {mountSourceAllocationComparison} from './source-allocation-ui.mjs';
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg';
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const v=(tag,attrs={},text)=>{const e=document.createElementNS(NS,tag);for(const [k,x]of Object.entries(attrs))e.setAttribute(k,String(x));if(text!==undefined)e.textContent=text;return e;};
const f=x=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:6}).format(x);
const display=(x,d=3)=>{const r=Number(x.toFixed(d));return r===0&&x!==0?'≈'+new Intl.NumberFormat('ru-RU',{maximumSignificantDigits:4}).format(x):(r===x?'':'≈')+new Intl.NumberFormat('ru-RU',{maximumFractionDigits:d}).format(r);};
const sq=x=>display(x/1e6,6)+' м²';
const areaSummary=x=>display(x/1e6,3)+' м²';
const names={F1:'Передний',F2:'Правый',F3:'Задний',F4:'Левый'},colors={F1:'#d9edf5',F2:'#ffe9d5',F3:'#ebe5f8',F4:'#d9f0e8'};
const kindName={SOURCE_LENGTH:'По исходной длине',FINISH_LENGTH:'Доводка длины',CONTOUR_TRIM:'По контуру'};
export const isConnectedStock=s=>s?.supply?.mode==='STANDARD_6000'&&((s.input?.template==='S11'&&s.supply.adapter==='S11_POLYGON_STOCK_18A')||(s.input?.template==='S12'&&s.supply.adapter==='S12_POLYGON_STOCK_18B')||(s.input?.template==='S13'&&s.supply.adapter==='S13_POLYGON_STOCK_18C')||(s.input?.template==='S20'&&s.supply.adapter==='S20_POLYGON_STOCK_18E'));
export const connectedStockHeaders=['Лист / исходник','Скат / карниз','Выбранная длина, мм','Оставленный металл, м²','Нахлёст, м²','Удаляется, м²','Остатки и их площади','Геометрические линии реза'];
export const connectedStockCells=r=>[r.id+' / '+r.sourceBlank.id,r.faceId+' · '+names[r.faceId],f(r.lengthMm),sq(r.retainedAreaMm2),sq(r.lapAreaMm2),sq(r.removedAreaMm2),r.offcuts.map(o=>o.id+' '+kindName[o.kind]+': '+sq(o.areaMm2)).join('; ')||'Нет',r.cutOperations.map(o=>o.id+' ('+o.from.map(x=>display(x)).join('; ')+') → ('+o.to.map(x=>display(x)).join('; ')+') мм').join('; ')||'Нет'];
export const CONNECTED_STOCK_NOTE='Предварительно. DRAFT + UNVERIFIED_PROFILE. Заказный экспорт запрещён. Ширина реза неизвестна. Повторное применение остатков выключено. Замок, резы и крепление не подтверждены.';
export const connectedContourNote=s=>isConnectedStock(s)&&s.supply.mode==='STANDARD_6000'&&s.validation?.stockLedger?.projectedPartitionExact?'Расчёт по контуру скатов без добавленных свесов и отступов'+(s.input.template==='S20'?'. Дополнительные свесы и верхние отступы: 0 мм.':''):null;
const tent=s=>s.input.template==='S13';
const three=s=>s.input.template==='S20';
const topologyNote=s=>three(s)?'Три кровельных ската: F1 передняя трапеция, F2 правый треугольник, F3 задняя трапеция. Слева фронтон, четвёртого ската нет. Конёк R0–R1; две вальмы E1–R1 и E2–R1. Пять внешних рёбер; E0–R0 и E3–R0 свободные наклонные края, не карнизы.':tent(s)?'Четыре треугольных ската, одна вершина A; конька нет. Все четыре внутренних ребра: вальмы (HIP).':'Общая линия R0–R1: конёк. Наклонные внутренние линии: вальмы (HIP).';
const dedicatedNote=s=>s.metrics.blankCount+' цельных деталей на крышу → '+s.metrics.blankCount+' отдельных исходников 6000 мм. Без совмещения деталей: каждой детали выделен свой исходник. Это не глобальный минимум закупки.';
const draftNote='Предварительно · резы не подтверждены для производства · DRAFT';
const precision='≈ обозначает округление для чтения, а не точность обмера или допуск резки. Расчёт использует исходные значения.';
const faceTitle=d=>d.faceId+' · '+names[d.faceId]+' · карниз '+d.eave.join('→');
const orientation=d=>faceTitle(d)+'. Поперечный отсчёт от '+d.eave[0]+' к '+d.eave[1]+', свой карниз снизу. Стороны условны относительно показанного плана.';
const pts=p=>p.map(x=>x.join(',')).join(' ');
const text=(root,x,y,t,size=16,attrs={})=>root.append(v('text',{x,y,'font-size':size,...attrs},t));
function sheetGroup(r,points,onSelect){const g=v('g',{'data-sheet-id':r.id,class:'s11-sheet',...(onSelect?{role:'button',tabindex:0,'aria-pressed':'false','aria-label':r.id+' · '+names[r.faceId]+' скат, исходник 6000 мм'}:{})});
  g.append(v('title',{},r.id+' · '+r.sourceBlank.id),v('polygon',{points:pts(points),fill:colors[r.faceId],class:'s11-metal'}));
  if(onSelect){g.addEventListener('click',()=>onSelect(r.id));g.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();onSelect(r.id);}});}return g;
}
export function connectedRoofSVG(s,onSelect,selected,{compact=false}={}){
  const vertices=s.geometryInput.model.vertices,all=Object.values(vertices),minX=Math.min(...all.map(p=>p[0])),maxX=Math.max(...all.map(p=>p[0])),minY=Math.min(...all.map(p=>p[1])),maxY=Math.max(...all.map(p=>p[1])),k=Math.min(720/(maxX-minX),430/(maxY-minY));
  const project=([x,y])=>[110+(x-minX)*k,100+(maxY-y)*k],width=220+(maxX-minX)*k,height=200+(maxY-minY)*k;
  const root=v('svg',{viewBox:`0 0 ${width} ${height}`,class:'s11-roof-svg',role:'group','aria-label':s.input.template+': план сверху. '+(three(s)?'Три ската: F1 передний, F2 правый, F3 задний; слева фронтон, ската нет.':'F1 передний, F2 правый, F3 задний, F4 левый.')});
  for(const d of s.drawings){for(const r of s.schedule.filter(r=>r.faceId===d.faceId)){const g=sheetGroup(r,r.planPolygon.map(project),onSelect);if(r.id===selected)g.setAttribute('aria-pressed','true');root.append(g);}
    const polygon=d.vertexIds.map(id=>project(vertices[id])),center=polygon.reduce((p,a)=>[p[0]+a[0]/polygon.length,p[1]+a[1]/polygon.length],[0,0]);
    text(root,center[0],center[1],compact?d.faceId:d.faceId+' · '+names[d.faceId],17,{'text-anchor':'middle',class:'s11-face-label'});
    const [a,b]=d.eave.map(id=>project(vertices[id])),x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
    if(!compact){if(d.faceId==='F1'||d.faceId==='F3')text(root,x,y+(d.faceId==='F1'?38:-25),'Карниз '+d.eave.join('→'),16,{'text-anchor':'middle',fill:'#237364'});
    else text(root,x+(d.faceId==='F2'?26:-26),y,'Карниз '+d.eave.join('→'),16,{'text-anchor':'middle',fill:'#237364',transform:`rotate(${d.faceId==='F2'?90:-90} ${x+(d.faceId==='F2'?26:-26)} ${y})`});}
  }
  if(three(s)){const [a,b]=['E0','E3'].map(id=>project(vertices[id]));root.append(v('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:'#697783','stroke-width':1,'stroke-dasharray':'6 5','data-gable':'E0-E3'}));if(!compact)text(root,a[0]-58,(a[1]+b[1])/2,'Фронтон · ската нет',16,{'text-anchor':'middle',transform:`rotate(-90 ${a[0]-58} ${(a[1]+b[1])/2})`});}
  for(const edge of s.edges){const [a,b]=edge.vertexIds.map(id=>project(vertices[id])),free=three(s)&&edge.kind==='EXTERIOR'&&!s.drawings.some(d=>d.eave.every(id=>edge.vertexIds.includes(id)));root.append(v('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:'s11-edge','data-edge-id':edge.id,'data-edge-kind':edge.kind,...(three(s)?{'data-edge-role':free?'FREE_SLOPE_EDGE':edge.kind==='EXTERIOR'?'EAVE':edge.kind}:{}),stroke:free?'#697783':edge.kind==='EXTERIOR'?'#237364':'#183b50','stroke-width':edge.kind==='RIDGE'?4:2,'stroke-dasharray':edge.kind==='HIP'?'8 5':free?'3 3':'none','pointer-events':'none'}));
    if(edge.kind==='RIDGE')text(root,(a[0]+b[0])/2,(a[1]+b[1])/2-16,'Конёк '+edge.vertexIds.slice().sort().join('–'),16,{'text-anchor':'middle'});
  }
  for(const [id,p]of Object.entries(vertices)){const [x,y]=project(p);root.append(v('circle',{cx:x,cy:y,r:3,fill:'#183b50'}));text(root,x+(x>width/2?8:-8),y+(id.startsWith('E')?(y>height/2?22:-12):-10),id,15,{'text-anchor':x>width/2?'start':'end'});}
  if(!compact){text(root,width/2,height-42,selected?'Выбран '+selected+' · '+names[selected.split('-')[0]]+' скат':'Выберите лист на плане',17,{'text-anchor':'middle',class:'s11-selected-label'});
  text(root,width/2,height-12,display(maxX-minX)+' × '+display(maxY-minY)+' мм в плане; длина листа измеряется по поверхности',15,{'text-anchor':'middle'});}
  return root;
}
export function connectedFaceSVG(s,d,onSelect,selected){
  const W=d.cover.width,H=d.cover.height,k=Math.min(760/W,420/H),w=220+W*k,h=180+H*k,root=v('svg',{viewBox:`0 0 ${w} ${h}`,class:'s11-face-svg',role:'group','aria-label':orientation(d)}),flip=([x,y])=>[110+x*k,70+(H-y)*k];
  for(const r of s.schedule.filter(r=>r.faceId===d.faceId)){const group=sheetGroup(r,r.globalPolygon.map(flip),onSelect);if(r.id===selected)group.setAttribute('aria-pressed','true');
    for(const p of r.overlapPolygons)group.append(v('polygon',{points:pts(p.map(([x,y])=>flip([x+r.origin.u,y]))),fill:'#607b8b','fill-opacity':.4,'pointer-events':'none'}));
    const x=110+(r.origin.u+Math.min(r.widthMm,W-r.origin.u)/2)*k;
    group.append(v('text',{x,y:70+H*k+25,'font-size':15,'text-anchor':'middle',class:'s11-number'},String(r.sequence)));root.append(group);
  }
  root.append(v('polygon',{points:pts(d.coverPolygon.map(flip)),fill:'none',stroke:'#183b50','stroke-width':2,'pointer-events':'none'}));
  const top=d.vertexIds.filter(id=>!d.eave.includes(id));text(root,110,35,top.length===1?'Вальмовые рёбра HIP → вершина '+top[0]:'Верх: конёк '+top.slice().sort().join('–'),17);
  text(root,110,h-48,'Карниз '+d.eave.join('→')+' · '+display(W)+' мм · поперечный отсчёт →',17);
  text(root,110,h-18,'Истинная высота '+display(H)+' мм; номера соответствуют ID '+d.faceId+'-…',15);
  text(root,90,70+H*k,d.eave[0],15,{'text-anchor':'end'});text(root,120+W*k,70+H*k,d.eave[1],15);
  return root;
}
function dataList(entries){const dl=n('dl',undefined,'s11-data');for(const [key,value]of entries)dl.append(n('dt',key),n('dd',value));return dl;}
function sheetData(r,d){return dataList([
  ['Скат и положение',faceTitle(d)],['Физический исходник',r.sourceBlank.id+' · 6000 × '+f(r.widthMm)+' мм'],
  ['Вдоль карниза от '+d.eave[0],f(r.origin.u)+'…'+f(r.origin.u+r.widthMm)+' мм; вне ската металл удаляется'],
  ['Выбранная длина',display(r.lengthMm)+' мм; требуется '+display(r.requiredLengthMm)+' мм по поверхности'],
  ['Оставленный металл с нахлёстом',sq(r.retainedAreaMm2)],['Из него боковой нахлёст',sq(r.lapAreaMm2)],['Новое покрытие',sq(r.newCoverAreaMm2)],['Удаляется номинально',sq(r.removedAreaMm2)]
]);}
function markingTable(r){const block=n('div',undefined,'s11-marking');block.append(n('h3','Размеры точек · миллиметры'));
  const list=n('div',undefined,'s11-point-list');
  for(const m of r.markingPoints){const item=n('div');item.dataset.markingId=m.id;item.append(n('strong',m.id),n('p','От левого края: '+display(m.point[0])+' мм'),n('p','От карнизного торца: '+display(m.point[1])+' мм'));list.append(item);}block.append(list);
  for(let i=1;i<r.markingPoints.length;i++){const a=r.markingPoints[i-1],b=r.markingPoints[i],dx=Math.abs(b.point[0]-a.point[0]),dy=Math.abs(b.point[1]-a.point[1]);if(dx>0&&dx<.001||dy>0&&dy<.001)block.append(n('p','Очень короткий участок '+a.id+'–'+b.id+': по ширине '+display(dx)+' мм; по высоте '+display(dy)+' мм. Различие точек сохранено, возможность резки не подтверждена.','s11-short-segment'));}return block;
}
export function connectedCutSVG(r,{print=false,detail=false}={}){
  // Two uniformly scaled views of the SAME physical polygons. Cropping never
  // rebuilds the contour, changes axes, or supplies new geometric coordinates.
  const W=r.sourceBlank.widthMm,H=r.sourceBlank.lengthMm,ys=r.markingPoints.map(m=>m.point[1]);
  // A boundary triangle can have just one upper mark: its other end lies at
  // the eave. Include y=0 so its enlargement shows the triangle, not a tip.
  const low=r.markingPoints.length===1?0:Math.max(0,Math.min(...ys)-Math.max(24,W*.04)),high=Math.min(H,Math.max(...ys)+Math.max(24,W*.04));
  const k=detail?Math.min(560/W,350/(high-low)):Math.min(460/H,200/W);
  const x=detail?90:140,y=80,top=detail?high:H,w=W*k,h=(detail?high-low:H)*k;
  const vbW=detail?740:420,vbH=detail?550:630;
  const root=v('svg',{viewBox:`0 0 ${vbW} ${vbH}`,class:'s11-cut-svg '+(detail?'s11-detail-svg':'s11-source-svg'),role:'img','aria-label':r.id+(detail?' · увеличенный верхний контур':' · весь исходный лист')+'. Карниз снизу; левый край тот же.','data-sheet-id':r.id,'data-scale':k,'data-origin-x':x,'data-origin-y':y+top*k,'data-detail-low':low,'data-detail-high':high});
  const flip=([u,t])=>[x+u*k,y+(top-t)*k],prefix=(print?'print-':'screen-')+r.id+(detail?'-detail':'-source'),patternId=prefix+'-removed',defs=v('defs'),pattern=v('pattern',{id:patternId,patternUnits:'userSpaceOnUse',width:9,height:9});
  pattern.append(v('path',{d:'M0 9L9 0',stroke:'#6b7980','stroke-width':1}));defs.append(pattern);
  const clip=v('clipPath',{id:prefix+'-clip'});clip.append(v('rect',{x,y,width:w,height:h}));defs.append(clip);root.append(defs);
  const shapes=v('g',{'clip-path':`url(#${prefix}-clip)`});
  shapes.append(v('polygon',{points:pts(r.sourceBlank.polygon.map(flip)),fill:'#f4f5f5',stroke:'#526776'}));
  for(const o of r.offcuts)shapes.append(v('polygon',{points:pts(o.polygon.map(flip)),fill:`url(#${patternId})`,'data-offcut-id':o.id}));
  shapes.append(v('polygon',{points:pts(r.installedFootprint.polygon.map(flip)),fill:'#aed9df',stroke:'#157994','stroke-width':3,'data-retained-sheet':r.id}));
  root.append(shapes,v('rect',{x,y,width:w,height:h,fill:'none',stroke:'#526776','stroke-width':1}));
  const labelPoints=r.markingPoints.map((m,i)=>{const [px,py]=flip(m.point);return {m,i,px,py};});
  for(const {m,i,px,py}of labelPoints){
    root.append(v('circle',{cx:px,cy:py,r:detail?7:5,fill:'#9a4524',stroke:'#fff','stroke-width':2,'data-point-id':m.id,'data-u':m.point[0],'data-v':m.point[1]}));
    // Alternate sides where a very short diagonal puts two marks together.
    const close=labelPoints.some(p=>p.i!==i&&Math.hypot(p.px-px,p.py-py)<42),dy=close?(i%2?30:-22):-18;
    text(root,px+(i===0?-13:13),py+dy,m.id,detail?26:20,{'text-anchor':i===0?'end':'start','font-weight':700});
    if(detail){root.append(v('line',{x1:px,y1:py+9,x2:px,y2:y+h+12,stroke:'#526776','stroke-dasharray':'4 4'}));}
  }
  text(root,20,28,r.id+' · '+names[r.faceId]+(detail?' · верх крупно':' · весь лист'),22,{'font-weight':700});
  text(root,x+w/2,60,display(W)+' мм · слева направо →',18,{'text-anchor':'middle'});
  if(detail){
    text(root,20,460,'Тот же левый край · x=0. Лист без переворота.',19);
    text(root,20,491,low===0?'Карнизный торец: нижняя граница показанной части.':'Карнизный торец ниже ↓ · отсчёт от него, не от рамки.',18);
    text(root,20,525,'Увеличение условное; это не шаблон 1:1 и не допуск резки.',18);
  }else{
    text(root,20,80,'ВЕРХ ↑',18);text(root,65,y+h/2,display(H)+' мм',20,{'text-anchor':'middle',transform:`rotate(-90 65 ${y+h/2})`});
    text(root,x+w/2,y+h+28,'КАРНИЗНЫЙ ТОРЕЦ · низ',18,{'text-anchor':'middle'});
    text(root,20,608,'Левый край: x=0 · правый: '+display(W)+' мм',18);
    // The dashed window identifies exactly which source interval is enlarged.
    const [,cy]=flip([0,high]);root.append(v('rect',{x:x-9,y:cy,width:w+18,height:(high-low)*k,fill:'none',stroke:'#183b50','stroke-dasharray':'6 4','data-detail-low':low,'data-detail-high':high}));
  }
  return root;
}
function technicalData(r,d,s){const block=n('div',undefined,'s11-technical');
  block.append(sheetData(r,d),n('p','Точные значения snapshot, мм и мм²; десятичная точка в исходных данных. '+precision));
  const exact=dataList([['Исходник',r.sourceBlank.id],['SOURCE polygon',JSON.stringify(r.sourceBlank.polygon)],['Сохраняемый polygon',JSON.stringify(r.installedFootprint.polygon)],['Координаты Uw и v²',JSON.stringify({polygonUw:r.installedFootprint.polygonUw,vScaleSquared:r.installedFootprint.vScaleSquared})],['retained / cover / lap / removed, мм²',[r.retainedAreaMm2,r.newCoverAreaMm2,r.lapAreaMm2,r.removedAreaMm2].join(' / ')]]);block.append(exact);
  for(const m of r.markingPoints)block.append(n('p',m.id+': '+JSON.stringify(m.point)+' мм; Uw='+JSON.stringify(m.chartPoint)+'; v²='+JSON.stringify(m.vScaleSquared)));
  for(const op of r.cutOperations)block.append(n('p',op.id+' · '+op.kind+' · '+kindName[op.kind]+': '+JSON.stringify(op.from)+' → '+JSON.stringify(op.to)+' мм · '+op.status));
  for(const o of r.offcuts)block.append(n('p',o.id+' · '+o.kind+' · '+kindName[o.kind]+': '+String(o.areaMm2)+' мм²; polygon='+JSON.stringify(o.polygon)+'; reuse OFF'+(o.polygonUw?'; Uw='+JSON.stringify(o.polygonUw)+'; v²='+JSON.stringify(o.vScaleSquared):'')));
  if(s)block.append(n('p','Ledger: '+JSON.stringify(s.validation.stockLedger.checks.find(c=>c.sheetId===r.id))),n('p','Численная граница ошибки баланса, мм²: '+String(s.validation.stockLedger.numericAreaErrorBoundMm2)));
  return block;
}
function lengthNote(r){return 'Номинальная длина '+display(r.lengthMm)+' мм; верхняя точка '+display(r.requiredLengthMm)+' мм. Разница '+display(r.lengthMm-r.requiredLengthMm)+' мм. Геометрические линии не задают порядок станочных проходов.';}
function cutActions(){const actions=n('div',undefined,'s11-cut-actions');for(const [label,click]of [['На крыше',()=>document.querySelector('button[data-view=overview]').click()],['В ведомости',()=>$('show-selected-row').click()]]){const b=n('button',label);b.type='button';b.addEventListener('click',click);actions.append(b);}return actions;}
export function connectedCutPanel(r,d,{print=false,snapshot}={}){const block=n('section',undefined,'s11-cut-panel');block.dataset.sheetId=r.id;
  block.append(n('h3',faceTitle(d)+' · лист '+r.id),n('p','Исходник '+f(r.sourceBlank.lengthMm)+' × '+f(r.widthMm)+' мм · '+draftNote,'s11-source-status'),n('p','Свой карниз '+d.eave.join('→')+' снизу. Смотрим от карниза вверх по скату: слева '+d.eave[0]+', справа '+d.eave[1]+'. Не переворачивать лист.','s11-datum'));
  if(!print)block.append(cutActions());
  if(!print)block.append(n('p','Крупную схему можно прокрутить вбок. Все размеры приведены ниже.','s11-scroll-hint'));
  const columns=n('div',undefined,'s11-cut-columns');for(const detail of [false,true]){const wrap=n('div',undefined,'s11-figure-scroll');if(!print){wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',r.id+(detail?' · крупный контур, прокрутка по горизонтали':' · весь лист'));}wrap.append(connectedCutSVG(r,{print,detail}));columns.append(wrap);}
  if(['S12','S13'].includes(snapshot?.input.template)&&d.vertexIds.length===3&&d.sheets.at(-1)?.id===r.id)block.append(n('p','Крайняя треугольная часть: оставить '+sq(r.retainedAreaMm2)+'. Возможность крепления не подтверждена. Этот лист всё равно требует отдельного исходника 6000 мм; обрезки не уменьшают закупку.','s12-edge-risk'));
  if(snapshot&&three(snapshot)&&d.sheets.at(-1)?.id===r.id)block.append(n('p','Крайняя деталь: оставить '+sq(r.retainedAreaMm2)+'. Возможность крепления не подтверждена. Нужен отдельный исходник 6000 мм; деталь не исключается из закупки.','s12-edge-risk'));
  block.append(columns,markingTable(r),n('p','Голубая заливка: ОСТАВИТЬ на крыше. Штриховка: УДАЛИТЬ. Граница заливки соединяет точки верхнего контура.','s11-meaning'),n('p',lengthNote(r),'s11-length-note'));
  if(!print){block.append(n('p','Оставить '+areaSummary(r.retainedAreaMm2)+' · нахлёст '+areaSummary(r.lapAreaMm2)+' · удалить '+areaSummary(r.removedAreaMm2)));const details=n('details');details.append(n('summary','Технические данные · точные координаты, резы и остатки'),technicalData(r,d,snapshot));block.append(details,n('p',CONNECTED_STOCK_NOTE,'hint'));}
  return block;
}
function metricRows(s){const m=s.metrics;return [['Закупочный метраж',f(m.runningLengthMm/1000)+' м'],['Закупка брутто',areaSummary(m.grossAreaMm2)],['Истинная площадь скатов',areaSummary(m.coverAreaMm2)],['Площадь плана',areaSummary(m.projectedAreaMm2)],['Оставлено с нахлёстами',areaSummary(m.retainedAreaMm2)],['Боковые нахлёсты',areaSummary(m.sideLapAreaMm2)],['Удалено номинально',areaSummary(m.removedAreaMm2)],['Листы под размер: сумма выбранных длин',display(m.selectedRunningLengthMm/1000)+' м; это не закупка 6-метровых исходников']];}
export const connectedStockStyles=`
 .s11-roof-svg,.s11-face-svg,.s11-cut-svg{display:block;width:100%;height:auto;max-height:560px;color:#183b50;font-family:'Segoe UI',Arial,sans-serif}
 .s11-roof-svg text,.s11-face-svg text,.s11-cut-svg text{fill:currentColor;pointer-events:none}.s11-face-label{paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round;font-weight:700}
 .s11-metal{stroke:#7b919f;stroke-width:1;vector-effect:non-scaling-stroke}.s11-sheet[aria-pressed=true] .s11-metal{fill:#eab16c;stroke:#88441d;stroke-width:3}.s11-sheet{cursor:pointer}.s11-sheet:focus-visible .s11-metal{stroke:#083951;stroke-width:4}.s11-sheet:hover .s11-metal{stroke:#083951;stroke-width:2}
 .s11-data{display:grid;grid-template-columns:minmax(130px,1fr) minmax(0,1.3fr);gap:7px 16px;margin:12px 0;font-size:14px}.s11-data dt{color:#526776}.s11-data dd{margin:0;font-weight:600;overflow-wrap:anywhere}
 .s11-cut-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.8fr);gap:24px;align-items:center;margin:24px 0}.s11-cut-columns .s11-source-svg{max-height:600px}.s11-cut-columns .s11-detail-svg{max-height:none}.s11-cut-panel h3{margin:18px 0 8px}.s11-cut-panel p{font-size:16px;overflow-wrap:anywhere;line-height:1.5}.s11-marking{border-top:1px solid #c9d6de;margin-top:16px;padding-top:8px}.s11-point-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.s11-point-list strong{font-size:24px;color:#813c20}.s11-marking p{margin:4px 0}.s11-source-status,.s11-meaning{font-weight:600}.s11-cut-actions{display:flex;flex-wrap:wrap;gap:8px}.s11-cut-actions button{min-height:44px}.s11-cut-panel summary{min-height:44px;cursor:pointer;padding:12px 0}.s11-technical p,.s11-technical dd{font-size:14px;overflow-wrap:anywhere}.s11-legend{font-size:14px;margin:12px 0}.s11-face-picker{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0}.s11-face-picker button{min-height:44px}.s11-face-picker [aria-pressed=true]{background:#185775;color:#fff}.s11-picker{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}.s11-picker button{min-height:44px;min-width:70px}.s11-picker [aria-pressed=true]{background:#185775;color:#fff}.s11-orientation{font-size:14px;margin:12px 0;line-height:1.5}
 .s11-stock .s11-roof-svg,.s11-stock .s11-face-svg{min-width:0}.s11-stock .stock-view{overflow:auto}.s11-stock #stock-card{margin-top:14px}.s11-stock .stock-view .s11-cut-svg{min-height:0}.s11-figure-scroll{min-width:0;overflow:auto}.s11-scroll-hint{display:none}.s11-print-page{break-before:page}.s11-print-page:first-child{break-before:auto}
 @media(max-width:900px){.s11-cut-columns{grid-template-columns:1fr;gap:16px}.s11-scroll-hint{display:block}.s11-cut-columns .s11-source-svg{max-height:440px}.s11-cut-columns .s11-detail-svg{min-width:620px}.s11-point-list{grid-template-columns:1fr}.s11-data{grid-template-columns:1fr}.s11-data dd{margin-bottom:5px}.s11-stock .result-tools{position:static}.s11-stock button,.s11-stock .s11-sheet{scroll-margin-block:90px 40px}}
 @media print{#cover-print-root.s11-print{font-size:10pt}#cover-print-root .s11-print-page{width:273mm;margin:0;padding:0;break-before:page;break-inside:avoid}#cover-print-root .s11-print-page:first-child{break-before:auto}
 #cover-print-root.s11-print .s12-working-grid{display:grid;grid-template-columns:145mm 120mm;gap:8mm;align-items:center}#cover-print-root.s11-print .s12-working-grid .s11-roof-svg{width:145mm;height:78mm}#cover-print-root.s11-print .s12-working-intro table{margin:2mm 0}
 #cover-print-root.s11-print .s13-working-intro table :is(th,td):first-child{white-space:nowrap;width:62mm}
 #cover-print-root.s11-print .s11-roof-svg,#cover-print-root.s11-print .s11-face-svg{height:108mm;width:250mm;max-height:none}
 #cover-print-root.s11-print .s11-roof-svg text,#cover-print-root.s11-print .s11-face-svg text{font-size:18px}
 #cover-print-root.s11-print .s12-working-grid .s11-roof-svg text{font-size:24px}
 #cover-print-root.s11-print .s11-cut-columns{display:grid;grid-template-columns:86mm 179mm;gap:8mm;align-items:center;margin:1mm 0}#cover-print-root.s11-print .s11-source-svg{width:86mm;height:96mm}#cover-print-root.s11-print .s11-source-svg text{font-size:20px}#cover-print-root.s11-print .s11-detail-svg{width:179mm;height:96mm;min-width:0}
 #cover-print-root.s11-print .s11-data{display:grid;grid-template-columns:1fr 1.3fr;gap:1.4mm 3mm;font-size:9pt;margin:2mm 0}#cover-print-root.s11-print .s11-data dd{margin:0}
 #cover-print-root.s11-print p,#cover-print-root.s11-print .s11-marking p{font-size:9pt;line-height:1.25;margin:0 0 1.5mm}#cover-print-root.s11-print .s11-marking{margin:1mm 0;padding:1mm 0}#cover-print-root.s11-print .s11-point-list{grid-template-columns:repeat(3,1fr);gap:4mm}#cover-print-root.s11-print .s11-point-list strong{font-size:13pt}#cover-print-root.s11-print h3{font-size:10pt;margin:1mm 0}
 #cover-print-root.s11-print .s11-technical-page{break-inside:auto}#cover-print-root.s11-print .s11-technical p,#cover-print-root.s11-print .s11-technical dd{font-size:8.5pt;line-height:1.3}#cover-print-root.s11-print .s11-technical .s11-data{grid-template-columns:65mm 1fr}#cover-print-root.s11-print .s11-technical-page p{break-inside:avoid}
 #cover-print-root.s11-print .s11-ledger{columns:2;column-gap:8mm}#cover-print-root.s11-print .s11-ledger h3{break-after:avoid}#cover-print-root.s11-print .s11-ledger p{break-inside:avoid}#cover-print-root.s11-print table{font-size:9pt}#cover-print-root.s11-print th,#cover-print-root.s11-print td{font-size:9pt;padding:1mm}
 }`;

export function mountConnectedStockUI({getSnapshot,onSelect}){
  const remembered=new Map();
  let comparison=null;
  // Face navigation recalls the last selected sheet of that face. The owning
  // workspace still owns view, focus and selected-row state through onSelect.
  document.querySelector('.results').addEventListener('click',e=>{const s=getSnapshot(),b=e.target.closest('[data-face-choice],[data-s11-face]');if(!isConnectedStock(s)||!b)return;const face=b.dataset.faceChoice??b.dataset.s11Face,id=remembered.get(face)??s.schedule.find(r=>r.faceId===face)?.id;if(id){e.stopImmediatePropagation();onSelect(id);document.querySelector('button[data-view=layout]').click();}},true);
  function clear(){comparison?.element.remove();comparison=null;remembered.clear();document.querySelector('.results').classList.remove('s11-stock');document.querySelectorAll('.s11-face-picker,.s11-picker').forEach(e=>e.remove());}
  function select(id){const s=getSnapshot(),r=s.schedule.find(r=>r.id===id);if(!r)return;const d=s.drawings.find(d=>d.faceId===r.faceId);
    comparison?.select(id);
    document.querySelectorAll('#drawing [data-sheet-id],.s11-picker [data-sheet-id]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.sheetId===id)));
    document.querySelectorAll('.s11-face-picker [data-s11-face]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.s11Face===r.faceId)));
    remembered.set(r.faceId,id);document.querySelectorAll('.s11-selected-label').forEach(e=>e.textContent='Выбран '+id+' · '+names[r.faceId]+' скат');
    const card=$('stock-card');card.dataset.sheetId=id;card.replaceChildren(n('h3',id+' · '+faceTitle(d)),n('p','Исходник '+f(r.sourceBlank.lengthMm)+' × '+f(r.widthMm)+' мм. Карниз '+d.eave.join('→')+' снизу; левый край от '+d.eave[0]+'.'),n('p',draftNote));const actions=n('div');
    for(const [label,click]of [['Показать резы',()=>document.querySelector('button[data-view=cut]').click()],['В ведомости',()=>$('show-selected-row').click()]]){const b=n('button',label);b.type='button';b.addEventListener('click',click);actions.append(b);}card.append(actions);
    $('stock-cut-view').replaceChildren(connectedCutPanel(r,d,{snapshot:s}));$('selection').textContent=id+' · '+faceTitle(d)+' · исходник 6000 × '+f(r.widthMm)+' мм';
    for(const b of document.querySelectorAll('.s11-picker button'))b.hidden=b.dataset.sheetId.split('-')[0]!==r.faceId;
  }
  function setView(view,faceId){
    for(const el of $('drawing').querySelectorAll('.stock-view'))el.hidden=el.dataset.stockView!==view||(view==='layout'&&faceId&&el.dataset.faceId!==faceId);
    $('drawing-title').textContent={overview:'Вся крыша · '+getSnapshot().input.template+' в плане',layout:'Скат · истинная поверхность',cut:'Физический исходник · разметка',schedule:three(getSnapshot())?'Общая ведомость трёх скатов':'Общая ведомость четырёх скатов'}[view];
    $('drawing-legend').hidden=true;$('drawing-help').textContent=(three(getSnapshot())?'F1 передний · F2 правый · F3 задний. Слева фронтон, ската нет.':'F1 передний · F2 правый · F3 задний · F4 левый.')+' Стороны условны по плану, не географические. Каждый скат развёрнут своим карнизом вниз; лист без переворота.';
  }
  function render(s){
    document.querySelector('.results').classList.add('s11-stock');document.querySelector('button[data-view=cut]').hidden=false;
    document.querySelector('button[data-view=overview]').textContent='На крыше';document.querySelector('button[data-view=layout]').textContent='Скат подробно';
    $('explanation').textContent='Одна полная '+s.input.template+', '+(three(s)?'три связанных ската. Слева фронтон, ската нет.':'четыре связанных ската.')+' Закупка общая; профиль, резы и монтаж требуют проверки.';
    $('proof').replaceChildren(n('span','Один ID = один исходник 6000 мм'),n('span','Заказный экспорт запрещён'));
    const purchase=n('section');purchase.id='stock-purchase-summary';purchase.append(n('h2','Для всей крыши · предварительная закупка'),n('p',s.metrics.blankCount+' исходных листов по 6000 мм','purchase-count'));const note=connectedContourNote(s);if(note)purchase.append(n('p',note,'s11-contour-note'));if(tent(s))purchase.append(n('p',dedicatedNote(s),'s13-dedicated-note'),n('p',topologyNote(s),'s13-topology-note'));purchase.append(n('p',f(s.metrics.runningLengthMm/1000)+' м · '+areaSummary(s.metrics.grossAreaMm2)+' брутто'));
    for(const face of s.faces)purchase.append(n('p',face.faceId+' · '+names[face.faceId]+': '+face.count+' шт.'));$('metrics').before(purchase);
    if(three(s))purchase.append(n('p',dedicatedNote(s)),n('p',topologyNote(s)));
    if(tent(s)){comparison=mountSourceAllocationComparison(s,{getSnapshot,onSelect});purchase.after(comparison.element);}
    for(const [title,value]of metricRows(s)){const el=n('div');el.append(n('dt',title),n('dd',value));$('metrics').append(el);} $('draft-summary').replaceChildren();
    $('diagnostics').replaceChildren(...s.diagnostics.map(d=>n('li',d.message)));$('profile').replaceChildren(n('p',CONNECTED_STOCK_NOTE),n('p',precision));
    $('drawing').replaceChildren();const facePicker=n('div',undefined,'s11-face-picker');facePicker.setAttribute('aria-label','Скаты на плане');
    for(const d of s.drawings){const b=n('button',d.faceId+' · '+names[d.faceId]);b.type='button';b.dataset.s11Face=d.faceId;facePicker.append(b);}$('drawing').append(facePicker);
    const picker=n('div',undefined,'s11-picker');picker.setAttribute('aria-label','Выбрать лист текущего ската');for(const row of s.schedule){const b=n('button',row.id);b.type='button';b.dataset.sheetId=row.id;b.addEventListener('click',()=>onSelect(row.id));picker.append(b);}$('drawing').append(picker);
    const overview=n('div',undefined,'stock-view');overview.dataset.stockView='overview';overview.append(connectedRoofSVG(s,onSelect),n('p','Зелёный внешний край: карнизы. '+topologyNote(s)+' Плановая проекция '+sq(s.metrics.projectedAreaMm2)+' отличается от истинной площади '+sq(s.metrics.coverAreaMm2)+'.','s11-legend'));$('drawing').append(overview);
    for(const d of s.drawings){const el=n('div',undefined,'stock-view');el.dataset.stockView='layout';el.dataset.faceId=d.faceId;el.append(n('p',orientation(d),'s11-orientation'),connectedFaceSVG(s,d,onSelect));$('drawing').append(el);}
    const cut=n('div',undefined,'stock-view');cut.dataset.stockView='cut';cut.id='stock-cut-view';$('drawing').append(cut);
    const card=n('section',undefined,'stock-card');card.id='stock-card';card.setAttribute('aria-live','polite');$('drawing').after(card);
    const table=$('schedule').closest('table'),head=n('thead'),hr=n('tr');for(const title of connectedStockHeaders){const th=n('th',title);th.scope='col';hr.append(th);}head.append(hr);table.tHead.replaceWith(head);table.classList.add('stock-schedule');$('schedule').replaceChildren();
    for(const r of s.schedule){const tr=n('tr');tr.dataset.sheetId=r.id;tr.dataset.faceId=r.faceId;tr.dataset.ordered='true';tr.setAttribute('aria-selected','false');connectedStockCells(r).forEach((cell,i)=>{const td=n('td');if(i===0){const b=n('button',r.id);b.type='button';b.addEventListener('click',()=>onSelect(r.id));td.append(b,n('p',r.sourceBlank.id));}else td.textContent=cell;tr.append(td);});$('schedule').append(tr);}
    const summary=n('section');summary.id='stock-schedule-summary';summary.append(n('h3','Все исходники одной длины: 6000 мм'));
    for(const d of s.drawings){const p=n('p',faceTitle(d)+' · '+d.sheets.length+' исходников');p.dataset.faceId=d.faceId;summary.append(p);}summary.append(n('p','Выбранные длины после реза не уменьшают закупку. '+precision));const wrap=table.closest('.tablewrap');wrap.before(summary);const details=n('details');details.id='stock-table-details';details.append(n('summary','Полная техническая ведомость · все физические ID'));wrap.before(details);details.append(wrap);$('schedule-note').textContent=CONNECTED_STOCK_NOTE;
    onSelect(s.schedule[0].id);setView(document.querySelector('.results').dataset.view,s.drawings[0].faceId);
  }
  return {clear,select,setView,render};
}

export function renderConnectedPrint(root,s){
  root.classList.add('s11-print');root.dataset.stockSnapshot='STANDARD_6000';
  const selected=$('stock-card')?.dataset.sheetId,rows=[...s.schedule].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected));
  const page=(title)=>{const section=n('section',undefined,'s11-print-page');section.append(n('h2',title),n('p',draftNote+' · не проверено для заказа','print-warning'));root.append(section);return section;};
  const intro=page(s.input.template+' · общая закупка '+(three(s)?'трёх':'четырёх')+' скатов');intro.append(n('h1',s.metrics.blankCount+' исходных листов по 6000 мм'));const note=connectedContourNote(s);if(note)intro.append(n('p',note,'s11-contour-note'));if(tent(s))intro.append(n('p',dedicatedNote(s),'s13-dedicated-note'),n('p',topologyNote(s),'s13-topology-note'));if(three(s))intro.append(n('p','Три ската: F1 передняя трапеция, F2 правый треугольник, F3 задняя трапеция. Слева фронтон: четвёртого ската нет.'));if(['S12','S13','S20'].includes(s.input.template)){
    intro.classList.add('s12-working-intro');if(tent(s))intro.classList.add('s13-working-intro');
    intro.append(n('p',f(s.metrics.runningLengthMm/1000)+' м · '+areaSummary(s.metrics.grossAreaMm2)+' брутто · повторное использование обрезков выключено'));
    const working=n('div',undefined,'s12-working-grid');working.append(connectedRoofSVG(s,undefined,selected,{compact:true}));
    const faces=n('div');for(const d of s.drawings)faces.append(n('p',faceTitle(d)+' · '+d.sheets.length+' × 6000 мм'));
    faces.append(n('p','План: '+areaSummary(s.metrics.projectedAreaMm2)+'; истинная площадь: '+areaSummary(s.metrics.coverAreaMm2)),n('p','Размеры и разметка листов далее; все физические ID в техническом приложении.'));working.append(faces);intro.append(working);
  }else intro.append(dataList(metricRows(s)));
  const table=n('table'),head=n('tr');for(const t of ['Скат / карниз','Исходников','Метраж, м','Брутто, м²','Оставлено, м²','Нахлёст, м²','Удалено, м²'])head.append(n('th',t));table.append(head);
  for(const d of s.drawings){const m=s.faces.find(f=>f.faceId===d.faceId).metrics,tr=n('tr');for(const val of [faceTitle(d),m.blankCount,f(m.runningLengthMm/1000),areaSummary(m.grossAreaMm2),areaSummary(m.retainedAreaMm2),areaSummary(m.sideLapAreaMm2),areaSummary(m.removedAreaMm2)])tr.append(n('td',val));table.append(tr);}intro.append(table,n('p',precision));
  if(['S12','S13','S20'].includes(s.input.template))intro.append(n('p','DRAFT + UNVERIFIED_PROFILE. Резы, замок, крепление и ширина реза не подтверждены.'));
  else intro.append(n('p',CONNECTED_STOCK_NOTE),...s.diagnostics.map(d=>n('p',d.message)));
  const plan=page('На крыше · план, ориентация условная');plan.append(connectedRoofSVG(s,undefined,selected),n('p',three(s)?topologyNote(s)+' Карнизы: E0→E1, E1→E2, E2→E3. E0–E3: линия фронтона, не карниз. План не показывает истинную длину по поверхности.':'F1 передний; F2 правый; F3 задний; F4 левый. Карнизы: внешний край. '+(tent(s)?topologyNote(s):'Конёк R0–R1: толстая линия. Вальмы: пунктир.')+' План не показывает истинную длину по поверхности.'));
  for(const d of s.drawings){const p=page(faceTitle(d)+' · развёртка');p.append(n('p',orientation(d)),connectedFaceSVG(s,d,undefined,selected),n('p',d.sheets.map(r=>r.id+(r.id===selected?' (выбран)':'')).join(' · ')),n('p','Истинная высота '+display(d.cover.height)+' мм; все номера и контуры взяты из общего snapshot. '+precision));}
  for(const r of rows){const p=page('Раскрой исходного листа · '+r.id+(r.id===selected?' · выбран на экране':''));p.dataset.printSheet=r.id;p.append(connectedCutPanel(r,s.drawings.find(d=>d.faceId===r.faceId),{print:true,snapshot:s}));}
  const totals=page('Техническое приложение · полные значения и проверочный ledger');totals.classList.add('s11-technical-page');totals.append(n('p',CONNECTED_STOCK_NOTE),n('p',precision),dataList(Object.entries(s.metrics).map(([key,value])=>[key,String(value)])),n('p','Ledger: '+JSON.stringify({projectedPartitionExact:s.validation.stockLedger.projectedPartitionExact,numericAreaErrorBoundMm2:s.validation.stockLedger.numericAreaErrorBoundMm2})));
  if(['S12','S13','S20'].includes(s.input.template))totals.append(...s.diagnostics.map(d=>n('p',d.message)));
  for(const r of rows){const p=page('Технические данные · '+r.id);p.classList.add('s11-technical-page');p.dataset.printTechnical=r.id;p.append(technicalData(r,s.drawings.find(d=>d.faceId===r.faceId),s));}
  return root;
}
