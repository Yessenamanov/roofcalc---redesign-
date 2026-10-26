// Views of the verified transient polygon ledger. No geometry or length selection here.
const ns='http://www.w3.org/2000/svg';
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const v=(tag,attrs={},text)=>{const e=document.createElementNS(ns,tag);for(const [k,value]of Object.entries(attrs))e.setAttribute(k,String(value));if(text!==undefined)e.textContent=text;return e;};
// Presentation only. Never feed these strings back into the frozen ledger.
const f=(value,digits=2)=>{
  const rounded=Number(value.toFixed(digits));
  if(value>0&&rounded===0)return 'менее '+new Intl.NumberFormat('ru-RU').format(10**-digits);
  return (rounded!==value?'≈':'')+new Intl.NumberFormat('ru-RU',{maximumFractionDigits:digits}).format(rounded);
};
const q=value=>value.n+(value.d==='1'?'':'/'+value.d);
export function trapezoidMarkingDimension(value){
  // Round the existing exact coordinate, not its binary64 display projection.
  const numerator=BigInt(value.n),denominator=BigInt(value.d),tenths=(numerator*10n+denominator/2n)/denominator;
  if(numerator>0n&&tenths===0n)return 'менее 0,1 мм';
  const whole=tenths/10n,decimal=tenths%10n;
  return (tenths*denominator!==numerator*10n?'≈':'')+new Intl.NumberFormat('ru-RU').format(whole)+(decimal?','+decimal:'')+' мм';
}
const coordinateInstructions=p=>[
  BigInt(p[0].n)===0n?'На левом продольном краю':'От левого края: '+trapezoidMarkingDimension(p[0]),
  BigInt(p[1].n)===0n?'На карнизном торце':'От карниза вверх: '+trapezoidMarkingDimension(p[1])
];
const cutInstructions=o=>[o.fromExact,o.toExact].map((p,i)=>({id:o.id+'-'+(i?'Б':'А'),point:i?o.to:o.from,exact:p,lines:coordinateInstructions(p)}));
const precisionNote='Размеры разметки округлены до 0,1 мм, площади до 0,01 м²; ≈ означает округление. Малые положительные размеры указаны как «менее 0,1 мм». Это не точность обмера и не допуск резки. Точные дроби доступны отдельно.';
const pt=p=>'('+p.map(value=>f(value,1)).join('; ')+')';
const points=p=>p.map(x=>x.join(',')).join(' ');
export const isTrapezoidStock=s=>s?.kind==='TRAPEZOID_DRAFT'&&s.supply?.mode==='STANDARD_6000';
export const TRAPEZOID_STOCK_NOTE='Предварительно: наличие, диагональные резы и монтаж не подтверждены. Ширина реза неизвестна. Повторное использование не учитывается. Заказный экспорт запрещён.';
const kindName={SOURCE_LENGTH:'по длине исходника',FINISH_LENGTH:'из-за минимума или шага',CONTOUR_TRIM:'по контуру'};
export const trapezoidStockHeaders=['Лист / исходник','Выбранная длина, мм','Оставить на крыше, м²','Нахлёст, м²','Удаляемые части: ID и площадь','Линии реза: ID и координаты, мм'];
export function trapezoidStockCells(r){return [r.id+' / '+r.sourceBlank.id,f(r.cutTarget.lengthMm),f(r.retainedAreaMm2/1e6),f(r.lapAreaMm2/1e6),r.offcuts.map(o=>o.id+': '+f(o.areaMm2/1e6)+' м² ('+kindName[o.kind]+')').join('; ')||'Нет',r.cutOperations.map(o=>o.id+': '+pt(o.from)+' → '+pt(o.to)).join('; ')||'Нет'];}
export function trapezoidOrientation(s){const i=s.input;return 'Один скат. Низ: карниз '+f(Number(i.bottomMm))+' мм. Верх: '+f(Number(i.topMm))+' мм; его левый угол сдвинут вправо на '+f(Number(i.offsetMm))+' мм от левого края карниза. Высота по скату: '+f(Number(i.heightMm))+' мм. Листы идут от карниза вверх; номера расположены слева направо.';}
export function trapezoidLegend(){return n('p','Заливка: оставить на крыше · штриховка: удалить · штриховая линия: рез · тёмная полоса: боковой нахлёст.','trap-legend');}
function pattern(root,id){const defs=v('defs'),p=v('pattern',{id,width:8,height:8,patternUnits:'userSpaceOnUse'});p.append(v('rect',{width:8,height:8,fill:'#f6ebdf'}),v('path',{d:'M-2 2L2 -2M0 8L8 0M6 10L10 6',stroke:'#94775c','stroke-width':.7}));defs.append(p);root.append(defs);}
export function trapezoidFaceSVG(s,face,onSelect){
  const B=Number(s.input.bottomMm),T=Number(s.input.topMm),X=Number(s.input.offsetMm),H=Number(s.input.heightMm);
  const root=v('svg',{viewBox:'0 0 900 620',role:'group','aria-label':trapezoidOrientation(s),class:'trap-face-svg'});
  // Screen mapping only: same aspect scale on both axes, v increases up the slope.
  const scale=Math.min(650/B,340/H),ox=130,oy=460,screen=([u,w])=>[ox+u*scale,oy-w*scale];
  const text=(x,y,t,attrs={})=>root.append(v('text',{x,y,'font-size':16,...attrs},t));
  text(130,30,'Верх ската · '+f(T)+' мм');
  text(130,57,'Левый верхний угол: +'+f(X)+' мм вправо от начала карниза');
  const [tx,ty]=screen([X,H]),[ex]=screen([X+T,H]);
  root.append(v('line',{x1:ox,y1:85,x2:tx,y2:85,class:'trap-dimension'}),v('line',{x1:ox,y1:90,x2:ox,y2:oy,class:'trap-guide'}),v('line',{x1:tx,y1:90,x2:tx,y2:ty,class:'trap-guide'}));
  text((tx+ex)/2,ty-16,'ВЕРХ',{'text-anchor':'middle'});
  for(const r of s.schedule){
    const g=v('g',{'data-sheet-id':r.id,class:'stock-sheet',...(onSelect?{role:'button',tabindex:0,'aria-label':'Выбрать лист '+r.id,'aria-pressed':'false'}:{})});
    g.append(v('title',{},r.id+' · '+f(r.retainedAreaMm2/1e6)+' м² оставить'),v('polygon',{points:points(r.globalPolygon.map(screen)),class:'stock-metal','data-geometry':'retained'}));
    if(r.lapPolygon.length)g.append(v('polygon',{points:points(r.lapPolygon.map(([x,y])=>screen([x+r.origin.u,y]))),class:'stock-lap'}));
    for(const op of r.cutOperations.filter(o=>o.kind==='CONTOUR_TRIM')){const a=screen([op.from[0]+r.origin.u,op.from[1]]),b=screen([op.to[0]+r.origin.u,op.to[1]]);g.append(v('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:'stock-cut-line','data-cut-operation':op.id}));}
    const xs=r.globalPolygon.map(p=>p[0]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=r.requiredLengthMm*.24,[x,y]=screen([cx,cy]);
    // A numbered leader remains distinct even when an edge strip is tiny.
    const labelX=130+(r.sequence-.5)*650/s.schedule.length,labelY=500+(r.sequence%2)*24;
    if(s.schedule.length<=12)g.append(v('line',{x1:x,y1:y,x2:labelX,y2:labelY-14,class:'trap-leader'}),v('text',{x:labelX,y:labelY,'text-anchor':'middle','font-size':16},r.id));
    else if(onSelect)g.append(v('text',{x:Math.max(180,Math.min(720,x)),y:500,'text-anchor':'middle','font-size':16,class:'trap-selected-id'},r.id));
    if(onSelect){g.addEventListener('click',()=>onSelect(r.id));g.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();onSelect(r.id);}});}root.append(g);
  }
  root.append(v('polygon',{points:points(face.coverPolygon.map(screen)),class:'trap-outline'}));
  text(130,565,'НИЗ · карниз '+f(B)+' мм');text(130,594,'Раскладка слева направо → · длина каждого листа от карниза вверх ↑');
  root.append(v('line',{x1:85,y1:oy,x2:85,y2:oy-H*scale,class:'trap-dimension'}));
  text(8,250,'По скату');text(8,274,f(H)+' мм');
  return root;
}
export function trapezoidSheetSummary(r){
  const block=n('div',undefined,'trap-sheet-summary');
  block.append(n('p','Исходный лист: 6000 мм · полная ширина '+f(r.widthMm)+' мм'),n('p','Оставить на крыше: многоугольник '+f(r.retainedAreaMm2/1e6)+' м², показанный заливкой.','stock-retained'),n('p','Максимальная длина контура '+f(r.requiredLengthMm)+' мм; выбранная длина '+f(r.cutTarget.lengthMm)+' мм. Это разные величины при минимуме или шаге.'));
  block.append(n('p','Положение на скате: от '+f(r.origin.u)+' до '+f(r.origin.u+r.widthMm)+' мм вдоль карниза от его левого края; часть за контуром удаляется.'));
  block.append(n('p','Отрезать по этим линиям: '+(r.cutOperations.map(o=>o.id).join(', ')||'резов в номинальной модели нет')+'. Координаты и форма показаны в «Раскрой 6 м».'));
  block.append(n('p','Удаляемые части: '+(r.offcuts.map(o=>o.id+' · '+f(o.areaMm2/1e6)+' м²').join('; ')||'нет')+'.'),n('p','Боковые нахлёсты: '+f(r.lapAreaMm2/1e6)+' м²; новое покрытие: '+f((r.retainedAreaMm2-r.lapAreaMm2)/1e6)+' м².'),n('p','Повторное использование не учитывается. Заострённые края, крепление и рез в зоне бокового нахлёста требуют проверки для профиля.','hint'));
  return block;
}
function table(headers,rows){const t=n('table',undefined,'trap-table'),head=n('thead'),hr=n('tr');for(const h of headers){const th=n('th',h);th.scope='col';hr.append(th);}head.append(hr);t.append(head);const body=n('tbody');for(const row of rows){const tr=n('tr');for(const cell of row)tr.append(n('td',String(cell)));body.append(tr);}t.append(body);return t;}
export function trapezoidCutPanel(r,{print=false}={}){
  const panel=n('section',undefined,'stock-cut-panel trap-cut-panel');panel.dataset.cutSheetId=r.id;panel.append(n('h3','Лист '+r.id+' · исходник '+r.sourceBlank.id),trapezoidSheetSummary(r));
  const diagonals=r.cutOperations.filter(o=>o.fromExact[0].n!==o.toExact[0].n||o.fromExact[0].d!==o.toExact[0].d).filter(o=>o.from[1]!==o.to[1]);
  const straight=r.cutOperations.filter(o=>!diagonals.includes(o));
  const k=Math.min(770/6000,145/r.widthMm),bottom=80+r.widthMm*k;
  const labelBase=Math.max(285,bottom+60+4*(straight.length+2*diagonals.length));
  const height=labelBase+straight.length*30+(diagonals.length?(diagonals.length-1)*100+80:15);
  const root=v('svg',{viewBox:'0 0 900 '+height,role:'img','aria-label':r.id+': исходник 6000 мм. Карниз слева, вверх по скату вправо. Размеры точек от левого продольного края и карнизного торца.',class:'trap-cut-svg'});
  // Two contour cuts need an extra callout row. Keep the entire source on its
  // printed page; 16-unit text at 170 mm remains above 8 pt.
  if(print&&diagonals.length>1)root.style.width='170mm';
  // Rotate clockwise on screen: (x,y)->(y,G-x); preserves the side of each diagonal.
  const map=([x,y])=>[65+y*k,80+(r.widthMm-x)*k],rect=[[0,0],[r.widthMm,0],[r.widthMm,6000],[0,6000]];
  const patternId='trap-removed-'+r.id+(print?'-print':'-screen');pattern(root,patternId);
  root.append(v('polygon',{points:points(rect.map(map)),class:'stock-source'}));
  for(const o of r.offcuts)root.append(v('polygon',{points:points(o.polygon.map(map)),fill:`url(#${patternId})`,stroke:'#94775c','stroke-width':1,'data-offcut-id':o.id,'data-local-polygon':JSON.stringify(o.polygon)}));
  root.append(v('polygon',{points:points(r.installedFootprint.polygon.map(map)),class:'stock-metal','data-geometry':'retained','data-local-polygon':JSON.stringify(r.installedFootprint.polygon)}));
  if(r.lapPolygon.length)root.append(v('polygon',{points:points(r.lapPolygon.map(map)),class:'stock-lap','data-geometry':'lap','data-local-polygon':JSON.stringify(r.lapPolygon)}));
  for(const o of r.cutOperations){const a=map(o.from),b=map(o.to);root.append(v('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:'stock-cut-line','data-cut-operation':o.id,'data-local-line':JSON.stringify([o.from,o.to])}));}
  const text=(x,y,t,attrs={})=>root.append(v('text',{x,y,'font-size':16,...attrs},t));
  text(65,24,'6000 мм · исходный лист',{'font-size':18});text(835,48,'Полная ширина '+f(r.widthMm)+' мм',{'text-anchor':'end'});
  text(65,64,'КАРНИЗНЫЙ ТОРЕЦ СЛЕВА');text(450,64,'ВВЕРХ ПО СКАТУ →');
  text(65,bottom+24,'ЛЕВЫЙ ПРОДОЛЬНЫЙ КРАЙ · отсчёт поперёк полной ширины ↑');
  root.append(v('circle',{cx:65,cy:bottom,r:4,class:'trap-origin'}));
  // Endpoint callouts live outside the physical contour. Text never shrinks to fit
  // a short edge. Solid leaders/dots are distinct from dashed cut lines in gray.
  for(const [index,o]of straight.entries()){
    const y=labelBase+index*30,a=map(o.from),b=map(o.to),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],gutter=45+index*6,lane=bottom+36+index*4;
    const horizontal=o.from[1]===o.to[1];
    const label=horizontal?trapezoidMarkingDimension(o.fromExact[1])+' от карнизного торца · по ширине '+f(r.widthMm)+' мм':trapezoidMarkingDimension(o.fromExact[0])+' от левого продольного края';
    root.append(v('path',{d:`M${mid[0]} ${mid[1]} L${mid[0]} ${lane} L${gutter} ${lane} L${gutter} ${y-5} L60 ${y-5}`,class:'trap-mark-leader','data-dimension-cut':o.id}));
    text(65,y,o.id+' · '+label,{'data-dimension-cut':o.id});
  }
  for(const [index,o]of diagonals.entries())for(const [endpoint,item]of cutInstructions(o).entries()){
    const [x,y]=map(item.point),labelX=endpoint?485:65,labelY=labelBase+straight.length*30+index*100,gutter=endpoint?865+index*8:35-index*8,lane=bottom+36+(straight.length+index*2+endpoint)*4;
    const group=v('g',{'data-marking-endpoint':item.id,'data-dimension-cut':o.id,'data-exact-point':JSON.stringify(item.exact)});
    group.append(v('circle',{cx:x,cy:y,r:4,class:'trap-mark-point'}),v('path',{d:`M${x} ${y} L${x} ${lane} L${gutter} ${lane} L${gutter} ${labelY-6} L${endpoint?835:60} ${labelY-6}`,class:'trap-mark-leader'}));
    group.append(v('text',{x:labelX,y:labelY,'font-size':17,'font-weight':600},item.id));
    item.lines.forEach((line,i)=>group.append(v('text',{x:labelX,y:labelY+26+i*26,'font-size':17},line)));
    root.append(group);
  }
  const drawing=n('div',undefined,'trap-cut-scroll');drawing.append(root);panel.append(drawing,trapezoidLegend());
  const marking=n('div',undefined,'trap-marking-card');marking.append(n('p','Отсчёт: карнизный торец внизу листа; левый продольный край выбран при взгляде от карниза вверх. На схеме карниз слева, вверх по скату вправо. Поворот не меняет стороны листа.'));
  for(const o of r.cutOperations){
    const block=n('div',undefined,'trap-marking-operation');block.dataset.markingCut=o.id;
    block.append(n('strong',o.id+(diagonals.includes(o)?' · соединить точки А и Б':' · линия реза')));
    for(const item of cutInstructions(o))block.append(n('p',item.id+': '+item.lines.join('; ')+'.'));
    marking.append(block);
  }
  panel.append(marking,n('p',print?'≈: округлено до 0,1 мм / 0,01 м², не допуск резки. Точные дроби: «Точные контуры».':precisionNote,'hint trap-precision'));
  if(!print)panel.append(n('p','Схема и таблицы прокручиваются по горизонтали. Размеры каждой точки также приведены в карточке под схемой.','hint trap-screen-hint'));
  const cuts=table([print?'Линия реза':'Линия реза, мм','Связанные удаляемые части'],r.cutOperations.map(o=>[print?o.id:o.id+' · '+pt(o.from)+' → '+pt(o.to),o.offcutIDs.join(', ')||'Граница сохраняемого контура']));
  const removed=table(['Удаляемая часть','Площадь, м²','Причина'],r.offcuts.map(o=>[o.id,f(o.areaMm2/1e6),kindName[o.kind]]));
  const wrap=n('div',undefined,'trap-table-wrap');wrap.append(cuts,removed);panel.append(wrap);
  const exact=n('details');exact.open=print;exact.className='trap-exact';exact.append(n('summary','Точные вершины и рациональные значения'));
  exact.append(n('p','Оставляемый контур (x; y), мм: '+r.installedFootprint.polygonExact.map(p=>'('+p.map(q).join('; ')+')').join(' → ')));
  for(const o of r.cutOperations)exact.append(n('p',o.id+': '+[o.fromExact,o.toExact].map(p=>'('+p.map(q).join('; ')+')').join(' → ')+' мм.'));
  for(const o of r.offcuts)exact.append(n('p',o.id+': '+o.polygonExact.map(p=>'('+p.map(q).join('; ')+')').join(' → ')+' мм; площадь '+q(o.areaExact)+' мм².'));
  panel.append(exact);if(!print)panel.append(n('p','Линии задают номинальную геометрию, порядок реальных операций и возможность реза не подтверждены. Размеры после резки не гарантированы.','hint'));return panel;
}
export const trapezoidStockStyles=`
 .trap-face-svg,.trap-cut-svg{display:block;width:100%;height:auto;font-family:"Segoe UI",Arial,sans-serif;color:#243d4b}
 .trap-face-svg text,.trap-cut-svg text{fill:#243d4b}.trap-face-svg{min-width:520px}.trap-cut-scroll{overflow-x:auto}.trap-cut-svg{min-width:720px}.trap-selected-id{display:none}.stock-sheet[aria-pressed=true] .trap-selected-id{display:block}.trap-outline{fill:none;stroke:#324f5f;stroke-width:1.5;pointer-events:none}.trap-dimension{stroke:#324f5f;stroke-width:1.3}.trap-guide{stroke:#8799a4;stroke-dasharray:4 4;stroke-width:1}.trap-leader{stroke:#637781;stroke-width:1;pointer-events:none}.trap-legend{font-size:13px;color:#40596a}.trap-sheet-summary p{margin:8px 0}.trap-table-wrap{overflow-x:auto}.trap-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px;margin:12px 0}.trap-table td,.trap-table th{white-space:normal;overflow-wrap:anywhere;vertical-align:top;padding:8px;border-bottom:1px solid #d7e0e5;text-align:left}.trap-table th{background:#edf3f6}.trap-table td{font-variant-numeric:tabular-nums}.trap-table-wrap .trap-table{min-width:340px}
 .trap-orientation{margin:10px 0;font-size:14px;line-height:1.5}.trap-picker{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}.trap-picker button{min-height:44px}.trap-picker button[aria-pressed=true]{background:#185775;color:white}.trap-cut-panel details p{overflow-wrap:anywhere}
 .trap-cut-svg .trap-mark-leader{fill:none;stroke:#40596a;stroke-width:1}.trap-cut-svg .trap-mark-point,.trap-cut-svg .trap-origin{fill:#fff;stroke:#243d4b;stroke-width:1.5}.trap-marking-card{line-height:1.5;overflow-wrap:anywhere}.trap-marking-operation{margin:12px 0}.trap-marking-operation p{margin:4px 0}.trap-cut-panel .trap-precision{line-height:1.5}
 @media print{#cover-print-root .trap-marking-card{display:none}#cover-print-root .trap-screen-hint{display:none}#cover-print-root .trap-precision{font-size:9pt;line-height:1.2;margin:1mm 0}#cover-print-root .trap-cut-scroll{overflow:visible}#cover-print-root .trap-table-wrap{display:grid;grid-template-columns:1fr 1fr;gap:4mm;overflow:visible}}
 @media print{#cover-print-root.trap-print{font-size:10pt}#cover-print-root .trap-print-page{break-before:page;page-break-before:always}#cover-print-root .trap-face-svg{height:135mm;width:250mm;min-width:0}#cover-print-root .trap-cut-svg{width:190mm;height:auto;min-width:0}#cover-print-root .trap-table{font-size:9pt;margin:1mm 0}#cover-print-root .trap-table th,#cover-print-root .trap-table td{font-size:9pt;padding:1.3mm}#cover-print-root .trap-cut-panel p,#cover-print-root .trap-cut-panel li,#cover-print-root .trap-orientation,#cover-print-root .trap-legend{font-size:10pt;line-height:1.3}#cover-print-root .trap-cut-panel details{border:0;margin:0;padding:0}#cover-print-root .trap-cut-panel details summary{display:none}#cover-print-root .trap-sheet-summary p{margin:0 0 1.5mm}#cover-print-root .trap-sheet-summary p:nth-child(n+3){display:none}#cover-print-root .trap-cut-panel .trap-exact{display:none}#cover-print-root .trap-table-wrap .trap-table{min-width:0}#cover-print-root .trap-cut-panel{break-inside:auto}#cover-print-root.trap-gray svg{filter:grayscale(1)}#cover-print-root.trap-gray .stock-metal{fill:#dce1e4}#cover-print-root .trap-vertices p{font-size:9pt}}
`;
export function renderTrapezoidPrint(root,s){
  root.classList.add('trap-print');root.dataset.stockSnapshot='STANDARD_6000';
  const style=n('style',trapezoidStockStyles);root.append(style);
  const section=(title)=>{const p=n('section',undefined,'trap-print-page');p.append(n('h2',title));root.append(p);return p;};
  const intro=n('section');intro.append(n('h1','Предварительная ведомость одного ската'),n('p',TRAPEZOID_STOCK_NOTE,'print-warning'),n('p','Для одного трапециевидного ската: купить '+s.metrics.blankCount+' исходных листов по 6000 мм.'),n('p',f(s.metrics.runningLengthMm/1000)+' пог. м · '+f(s.metrics.grossAreaMm2/1e6)+' м² закупленного металла. Наличие предполагается.'),n('p',trapezoidOrientation(s)),n('p','DRAFT + UNVERIFIED_PROFILE. Номинальная геометрия с нулевой шириной реза в арифметике. Производственная и монтажная применимость не подтверждены.'));
  intro.append(table(['Лист / исходник','Выбранная длина, мм','Оставить, м²','Нахлёст, м²'],s.schedule.map(r=>[r.id+' / '+r.sourceBlank.id,f(r.cutTarget.lengthMm),f(r.retainedAreaMm2/1e6),f(r.lapAreaMm2/1e6)])));
  const m=s.metrics;intro.append(n('p','Баланс, м²: '+f(m.grossAreaMm2/1e6)+' = '+f(m.coverAreaMm2/1e6)+' покрытие + '+f(m.lapAreaMm2/1e6)+' нахлёсты + '+f(m.sourceLengthOffcutAreaMm2/1e6)+' по длине + '+f(m.finishingLengthOffcutAreaMm2/1e6)+' минимум/шаг + '+f(m.geometricCutAreaMm2/1e6)+' по контуру.'),n('p','Выбранные длины под размер: '+f(s.cutToSizeMetrics.runningLengthMm/1000)+' м. В этом режиме закупается '+f(m.runningLengthMm/1000)+' м. Повторное использование не учитывается.'));root.append(intro);
  const roof=section('Один скат · номера листов и ориентиры');roof.append(trapezoidFaceSVG(s,s.drawings[0]),trapezoidLegend(),n('p',trapezoidOrientation(s)));if(s.schedule.length>12)roof.append(n('p','В плотной раскладке ID вынесены в ведомость и индивидуальные схемы. Положение каждого исходника вдоль карниза указано на следующих страницах.'));
  for(const r of s.schedule){const page=section('Раскрой исходного листа · '+r.id);page.append(trapezoidCutPanel(r,{print:true}));}
  const geometry=section('Точные контуры · все координаты в мм');geometry.classList.add('trap-vertices');
  geometry.append(n('p',precisionNote+' Рациональные координаты n/d ниже сохраняют точное значение.'));
  for(const r of s.schedule){geometry.append(n('p',r.id+' · положение вдоль карниза '+f(r.origin.u)+'…'+f(r.origin.u+r.widthMm)+' мм; сохранить (x; y): '+r.installedFootprint.polygonExact.map(p=>'('+p.map(q).join('; ')+')').join(' → ')));for(const o of r.cutOperations)geometry.append(n('p',o.id+' · '+[o.fromExact,o.toExact].map(p=>'('+p.map(q).join('; ')+')').join(' → ')+' мм.'));for(const o of r.offcuts)geometry.append(n('p',o.id+' · '+o.polygonExact.map(p=>'('+p.map(q).join('; ')+')').join(' → ')+' мм; площадь '+q(o.areaExact)+' мм².'));}
  geometry.append(n('p',TRAPEZOID_STOCK_NOTE));return root;
}
