import {tryPlanSourceAllocation} from './source-allocation-draft.mjs';

const NS='http://www.w3.org/2000/svg';
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const v=(tag,attrs={},text)=>{const e=document.createElementNS(NS,tag);for(const [k,x]of Object.entries(attrs))e.setAttribute(k,String(x));if(text!==undefined)e.textContent=text;return e;};
const fmt=x=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(x);
const styles=`
#cocut-comparison{margin:20px 0;padding:16px;border:1px solid #cbd5df;border-radius:12px;background:#f7f9fb;color:#132638;min-width:0;font-size:14px;line-height:1.5}
#cocut-comparison summary{cursor:pointer;line-height:1.5;overflow-wrap:anywhere}
#cocut-comparison>summary{font-weight:700;font-size:16px}
#cocut-comparison p{margin:10px 0;max-width:72ch}
#cocut-comparison h3{margin:24px 0 10px;font-size:18px}
#cocut-comparison .cocut-warning{background:#f8e2bd;color:#71352b;padding:12px;border-radius:8px}
#cocut-comparison .cocut-ledgers{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:16px 0}
#cocut-comparison .cocut-ledgers p{margin:0;padding:12px;background:#fff;border:1px solid #cbd5df;border-radius:8px}
#cocut-comparison strong{display:block;font-size:18px}
#cocut-comparison label{display:block;margin:16px 0 6px;font-weight:700}
#cocut-comparison select{width:100%;max-width:100%;min-height:44px;padding:8px;font:inherit;color:inherit;background:#fff;border:1px solid #7b8d9b;border-radius:6px}
#cocut-comparison button{min-height:44px;padding:8px 12px;margin:4px 8px 4px 0;font:inherit;background:#fff;border:1px solid #7b8d9b;border-radius:6px;color:#134c60}
#cocut-comparison button:hover{background:#e9f1f5}
#cocut-comparison :focus-visible{outline:3px solid #176e85;outline-offset:3px}
#cocut-comparison [aria-pressed=true]{background:#e1f1f1;border-color:#176e85;font-weight:700}
#cocut-comparison .cocut-map{display:block;width:100%;height:auto;max-width:840px;margin:12px 0}
#cocut-comparison .cocut-source-row{padding:16px 0;border-top:1px solid #cbd5df}
#cocut-comparison .cocut-source-row p{margin:6px 0}
#cocut-comparison .cocut-tiny{color:#71352b;font-weight:700}
#cocut-comparison .cocut-detail{padding-top:8px}
#cocut-comparison .cocut-key{color:#394e5e}
@media(max-width:600px){#cocut-comparison{padding:12px}#cocut-comparison .cocut-ledgers{grid-template-columns:1fr;gap:10px}}
@media print{#cocut-comparison{display:none!important}}
`;

export function sourceAllocationSVG(src,{instance='selected'}={}){
  // Local source coordinates (u across G, v along length) -> horizontal paper.
  const k=.12,ox=20,oy=182,xy=([u,w])=>[ox+w*k,oy-u*k];
  const svg=v('svg',{xmlns:NS,viewBox:'0 0 760 222',class:'cocut-map',role:'img','aria-label':src.plannedSourceId+' · реальные контуры '+src.pieces.map(p=>p.sheetId).join(' и '),'data-planned-source-id':src.plannedSourceId,'data-scale':k,'data-origin-x':ox,'data-origin-y':oy});
  svg.append(v('title',{},src.plannedSourceId+' · 6000 × 1150 мм; '+src.pieces.map(p=>p.sheetId+' '+p.selectedLengthMm+' мм').join('; ')),v('desc',{},'Только номинальная геометрия. Цвет: сохраняемые детали. Штриховка: удаление по контуру. Серый: полный хвост. Направление профиля вдоль длины, без поворота и зеркала.'));
  const hatch='hatch-'+instance+'-'+src.plannedSourceId,defs=v('defs'),pattern=v('pattern',{id:hatch,patternUnits:'userSpaceOnUse',width:8,height:8});pattern.append(v('rect',{width:8,height:8,fill:'#f8e2bd'}),v('path',{d:'M0 8L8 0',stroke:'#b58b4b','stroke-width':.7}));defs.append(pattern);svg.append(defs);
  const poly=(points,attrs)=>v('polygon',{points:points.map(xy).map(p=>p.join(',')).join(' '),...attrs});
  for(const p of src.pieces)for(const o of p.slotRemovedRegions)svg.append(poly(o.polygon,{fill:'url(#'+hatch+')','data-region-id':o.regionId}));
  svg.append(poly(src.fullWidthTailPolygon,{fill:'#d9e1e8','data-region-id':src.tailRegionId}));
  src.pieces.forEach((p,i)=>{
    svg.append(poly(p.retainedPolygon,{fill:i?'#65b6be':'#176e85',stroke:'#12394a','stroke-width':.7,'data-retained-sheet':p.sheetId}));
    const x=ox+p.sourceStartMm*k;svg.append(v('line',{x1:x,x2:x,y1:oy-1150*k,y2:oy,stroke:i?'#a44136':'#132638','stroke-width':1.5,'stroke-dasharray':i?'5 3':'none','data-eave-sheet':p.sheetId}));
  });
  svg.append(v('rect',{x:ox,y:oy-1150*k,width:6000*k,height:1150*k,fill:'none',stroke:'#132638'}),
    v('text',{x:ox,y:20,'font-size':15,fill:'#132638'},'6000 мм · направление профиля →'),
    v('text',{x:ox,y:212,'font-size':15,fill:'#132638'},'Полная ширина 1150 мм · рабочая 1100 мм'));
  return svg;
}

export function mountSourceAllocationComparison(base,{getSnapshot,onSelect}){
  const result=tryPlanSourceAllocation(base),root=n('details');root.id='cocut-comparison';root.dataset.status=result.status;
  const live=()=>getSnapshot()===base;
  if(!document.getElementById('cocut-style')){const style=n('style',styles);style.id='cocut-style';document.head.append(style);}
  if(result.status!=='AVAILABLE_TEST_ONLY'){
    root.append(n('summary','Совместный раскрой: сравнение недоступно'),n('p','Проверен только эталон S13: 10 × 8 м, высота 3 м, профлист 1150/1100 мм, шаг 10 мм, без дополнительных отступов. Действующая закупка не меняется.'));
    return {element:root,select:()=>{}};
  }
  const c=result.candidate;
  root.append(n('summary','Возможный совместный раскрой: 20 исходников (предварительно, не проверено для производства)'));
  root.append(n('p','TEST_ONLY · НЕ ДЛЯ ЗАКАЗА. Новые торцы и резы не подтверждены. Это математическое сравнение конкретного S13, а не выбранный способ покупки.','cocut-warning'));
  const ledgers=n('div',undefined,'cocut-ledgers'),baseRow=n('p','Действующая закупка'),planned=n('p','Возможный совместный раскрой');
  baseRow.append(n('strong','36 исходников · 216 м / 248,4 м²'),n('span','На крышу: 36 цельных деталей.'));
  planned.append(n('strong','20 исходников · 120 м / 138 м²'),n('span','Те же 36 деталей: 16 пар + 4 одиночных.'));
  ledgers.append(baseRow,planned);root.append(ledgers,n('p','Положение, контуры и ID всех 36 деталей на крыше сохраняются. Новых монтажных стыков нет. Повторное применение произвольных диагональных обрезков выключено.'));
  const label=n('label','Посмотреть исходник'),select=n('select');label.htmlFor='cocut-source';select.id='cocut-source';
  for(const src of c.sources){const o=n('option',src.plannedSourceId+' → '+src.pieces.map(p=>p.sheetId).join(' + '));o.value=src.plannedSourceId;select.append(o);}
  const detail=n('section',undefined,'cocut-detail');detail.id='cocut-selected-source';detail.setAttribute('aria-live','polite');root.append(label,select,detail);
  const pieceButton=(p)=>{const b=n('button',p.sheetId+' · '+fmt(p.selectedLengthMm)+' мм');b.type='button';b.dataset.cocutSheet=p.sheetId;b.addEventListener('click',()=>{if(live())onSelect(p.sheetId);});return b;};
  function sourceContent(src,full){
    const block=n('div');block.dataset.cocutSource=src.plannedSourceId;
    block.append(n('h3',src.plannedSourceId+' · '+src.faceId+' · '+src.pieces.length+' '+(src.pieces.length===1?'деталь':'детали')),n('p','Источник 6000 × 1150 мм. Полная ширина 1150 мм, рабочая 1100 мм. Профиль вдоль длины →; детали без поворота и зеркала.'),sourceAllocationSVG(src,{instance:full?'selected':'all'}));
    if(full)block.append(n('p','Тёмный и светлый бирюзовый: сохраняемые детали. Штриховка: удаление по контуру. Серый: полный хвост. Чёрный торец: начало первой детали; красный пунктир: новый карнизный торец второй.','cocut-key'));
    for(const p of src.pieces){
      const row=n('div'),points=p.retainedPolygon,x=points.map(v=>v[0]),y=points.map(v=>v[1]);row.append(pieceButton(p));
      if(full)row.append(n('p','Слот '+p.sourceStartMm+'–'+p.sourceEndMm+' мм, полная полоса 1150 мм. Габарит контура: '+fmt(Math.max(...x)-Math.min(...x))+' × '+fmt(Math.max(...y)-Math.min(...y))+' мм.'));
      if(full&&p.selectedLengthMm<=200){
        const minX=Math.min(...x),minY=Math.min(...y),k=120/Math.max(Math.max(...x)-minX,Math.max(...y)-minY),svg=v('svg',{xmlns:NS,viewBox:'0 0 180 150',role:'img','aria-label':'Увеличенный настоящий контур '+p.sheetId,'data-enlarged-sheet':p.sheetId});
        svg.style.width='180px';svg.style.maxWidth='100%';svg.append(v('polygon',{points:points.map(([u,w])=>[20+(u-minX)*k,135-(w-minY)*k].join(',')).join(' '),fill:'#65b6be',stroke:'#12394a'}));row.append(n('p','Увеличенный контур '+p.sheetId+'. Карниз снизу, профиль направлен вверх.'),svg);
      }
      if(p.sourceStartMm>0)row.append(n('p',p.sheetId+': новый поперечный карнизный торец; пригодность не подтверждена.','cocut-tiny'));
      if(['F1-10','F3-10','F2-08','F4-08'].includes(p.sheetId))row.append(n('p',p.sheetId+': крайняя деталь; возможность крепления не подтверждена.','cocut-tiny'));
      block.append(row);
    }
    block.append(n('p','Полный хвост: '+src.fullWidthTailLengthMm+' мм. Это не подтверждённый припуск на пропил.'));
    if(full)block.append(n('p','Брутто 6,9 м² = оставлено '+fmt(src.retainedAreaMm2/1e6)+' + удаляется '+fmt(src.removedAreaMm2/1e6)+' м². ≈ Округлено только для чтения.','cocut-key'));
    return block;
  }
  const all=n('details');all.id='cocut-all-sources';all.append(n('summary','Показать все 20 исходников'));
  for(const src of c.sources){const row=sourceContent(src,false);row.className='cocut-source-row';all.append(row);}root.append(all);
  const technical=n('details');technical.append(n('summary','Техническое сравнение и границы доказательства'),n('p','138 м² = ≈100,990613496 м² сохраняемого металла + ≈37,009386504 м² удаления. Покрытие ≈96,647615159 м²; боковой нахлёст ≈4,342998337 м². Сумма выбранных длин 109 560 мм; полный нераспределённый хвост 10 440 мм.'),n('p','20 деталей длиннее 3000 мм дают нижнюю границу 20 только для фиксированных полнополосных последовательных слотов. Глобальная оптимальность двумерного раскроя не заявлена. Минимальный хвост пары 350 мм не доказывает производственный допуск.'));
  const pre=n('pre');pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';pre.textContent=JSON.stringify(c,null,2);technical.append(pre);root.append(technical);
  root.append(n('h3','Что не проверено для производства'),n('p','Конкретный SKU и наличие исходника; способ реза и ширина пропила; припуски, обработка и защита кромок; допустимость нового карнизного торца и новых поперечных торцов; верх/низ профиля, замки и направление монтажа; крепление коротких деталей, опирание и нагрузки. Стоимость и время изготовления не подтверждены.','cocut-warning'));
  const show=src=>{if(!live())return;select.value=src.plannedSourceId;detail.replaceChildren(sourceContent(src,true));};
  select.addEventListener('change',()=>{if(!live())return;const src=c.sources.find(s=>s.plannedSourceId===select.value);onSelect(src.pieces[0].sheetId);});
  function selected(id){
    if(!live())return;const src=c.sources.find(s=>s.pieces.some(p=>p.sheetId===id));if(!src)return;
    const active=document.activeElement?.dataset.cocutSheet,refocus=active&&detail.contains(document.activeElement);
    show(src);root.dataset.selectedSheet=id;for(const b of root.querySelectorAll('[data-cocut-sheet]'))b.setAttribute('aria-pressed',String(b.dataset.cocutSheet===id));
    if(refocus)detail.querySelector('[data-cocut-sheet="'+active+'"]')?.focus({preventScroll:true});
  }
  show(c.sources[0]);return {element:root,select:selected};
}
