import {planGable6000} from '/prototype/gable-6000-cut-plan.mjs';
const $=id=>document.getElementById(id);
const fmt=value=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(value);
const example={eave:12400,slope:6400,working:1000,gross:1100,lap:100,kerf:3};
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let current=null;
function draw(p){
  const drawing=$('slope-drawing');drawing.replaceChildren();
  const cap=p.hasEndJoint?fmt(p.upperLengthMm)+' мм':'';
  drawing.setAttribute('aria-label',`Один скат: ${p.rowsPerSlope} полос от карниза к коньку. Цельные листы снизу`+(cap?`, доборы ${cap} сверху с нахлёстом ${p.endLapMm} мм.`:'.'));
  drawing.append(node('p','Конёк','ridge'),node('p','Карниз '+fmt(p.roof.eaveMm)+' мм · '+fmt(p.rowsPerSlope)+' полос','roof-width'));
  const bands=node('div',undefined,'roof-bands');
  if(p.hasEndJoint)bands.append(node('div','У конька: '+fmt(p.rowsPerSlope)+' доборов по '+cap,'upper-band'));
  const strips=node('div',undefined,'main-band');strips.setAttribute('aria-hidden','true');
  const displayedStrips=p.rowsPerSlope<=24?p.rowsPerSlope:1;
  for(let i=0;i<displayedStrips;i++){
    const strip=node('div',undefined,'strip');
    if(i===p.rowsPerSlope-1)strip.style.flex=String(p.edgeBlankWidthMm/p.widths.grossWidthMm);
    if(p.rowsPerSlope<=16&&i<p.rowsPerSlope-1)strip.append(node('span','6 м'));
    strips.append(strip);
  }
  if(displayedStrips===1&&p.rowsPerSlope>24)strips.firstChild.textContent=fmt(p.rowsPerSlope)+' полос';
  bands.append(strips,node('p',p.hasEndJoint
    ? 'Цельные листы 6000 мм снизу; верхний добор перекрывает их на '+fmt(p.endLapMm)+' мм.'
    : 'Цельные исходники 6000 мм подрезаются до '+fmt(p.roof.slopeMm)+' мм.','diagram-label'));
  drawing.append(bands,node('p','Карниз · отсюда цельные листы вверх','eave'));
  if(p.hasEndJoint)drawing.append(node('p',`6000 + ${fmt(p.upperLengthMm)} − ${fmt(p.endLapMm)} = ${fmt(p.roof.slopeMm)} мм по скату`,'roof-width'));
}
function compute(event){
  event.preventDefault();current=null;$('result').hidden=true;$('error').hidden=true;$('stale').hidden=true;
  try{
    const values=Object.fromEntries(Object.keys(example).map(id=>{
      if(!$(id).value.trim())throw new RangeError('Заполните все размеры, нахлёст и ширину реза.');
      return [id,Number($(id).value)];
    }));
    const input={eaveMm:values.eave,slopeMm:values.slope,workingWidthMm:values.working,grossWidthMm:values.gross,endLapMm:values.lap,kerfMm:values.kerf};
    const conservative=planGable6000(input),economic=planGable6000({...input,allowPairedEdgeCut:true});
    current=Object.freeze({conservative,economic});
    const p=current.economic;
    $('conservative').textContent=fmt(conservative.purchasedSourceCount)+' листов по 6 м';
    $('economic').textContent=fmt(p.purchasedSourceCount)+' листов по 6 м';
    $('condition').textContent=p.pairedEdge?'Только если монтажник или изготовитель подтвердит получение обеих крайних полос из одного листа, их кромки и ориентацию волн.':'Экономии от совместного раскроя крайних полос по этим размерам нет.';
    $('sources').textContent=`Экономный вариант: ${fmt(p.mainSourceCount)} исходников на нижние полосы + ${fmt(p.upperSourceCount)} на доборы = ${fmt(p.purchasedSourceCount)} листов (${fmt(p.purchasedRunningLengthMm/1000)} пог. м).`;
    $('width-cut').textContent=p.narrowEdge
      ? `На каждом скате ${fmt(p.fullRowsPerSlope)} полных полос и одна крайняя. Физическая ширина крайней заготовки ${fmt(p.edgeBlankWidthMm)} мм, она добавляет ${fmt(p.edgeCoverMm)} мм покрытия с учётом бокового нахлёста. Две заготовки ${p.pairedEdgeFits?'помещаются':'не помещаются'} в полную ширину ${fmt(p.widths.grossWidthMm)} мм с учётом реза. Совпадение волн не проверено.`
      : 'Совместный раскрой крайних полос здесь не применяется.';
    $('paired-drawing').hidden=!p.pairedEdge;
    const pair=$('paired-bar');pair.replaceChildren();
    if(p.pairedEdge){
      for(const [text,width,cls]of [
        ['Скат 1: '+fmt(p.edgeBlankWidthMm)+' мм',p.edgeBlankWidthMm,'paired-edge'],
        ['Остаток и рез',p.widths.grossWidthMm-2*p.edgeBlankWidthMm,'paired-rest'],
        ['Скат 2: '+fmt(p.edgeBlankWidthMm)+' мм',p.edgeBlankWidthMm,'paired-edge']
      ]){const part=node('div',text,cls);part.style.flex=String(width);pair.append(part);}
    }
    draw(p);
    $('upper').textContent=p.hasEndJoint?`${fmt(p.upperPieceCount)} доборов по ${fmt(p.upperLengthMm)} мм из ${fmt(p.upperSourceCount)} листов. Нахлёст ${fmt(p.endLapMm)} мм уже учтён.`:'Доборы по длине не нужны.';
    const list=$('upper-cuts');list.replaceChildren();
    for(const [i,source]of p.upperSources.entries()){
      const li=node('li',`Лист для доборов ${i+1}: ${fmt(source.pieces)} × ${fmt(source.pieceLengthMm)} мм; резы ${fmt(source.cutLossMm)} мм; остаток ${fmt(source.leftoverLengthMm)} мм.`);
      const bar=node('div',undefined,'cut-bar');bar.setAttribute('aria-hidden','true');
      // Aggregate dense cuts; the exact count stays in the text above.
      const segments=source.pieces<=24?source.pieces:1;
      for(let j=0;j<segments;j++){const part=node('span',undefined,'cut-piece');part.style.flex=String(source.pieces*source.pieceLengthMm/segments);bar.append(part);}
      const rest=node('span',undefined,'cut-rest');rest.style.flex=String(source.leftoverLengthMm+source.cutLossMm);bar.append(rest);li.append(bar);list.append(li);
    }
    $('leftovers').textContent='Серым показаны остатки и потери на рез. Остатки доборных исходников: '+fmt(p.upperSources.reduce((sum,s)=>sum+s.leftoverLengthMm,0))+' мм суммарно. На эту раскладку они больше не нужны. Боковые обрезки отдельно не используются.';
    $('result').hidden=false;
  }catch(error){$('error').textContent=error.message;$('error').hidden=false;}
}
$('cut-form').addEventListener('submit',compute);
$('cut-form').addEventListener('input',()=>{const hadResult=!!current;current=null;$('result').hidden=true;$('error').hidden=true;$('stale').hidden=!hadResult&&$('stale').hidden;$('example-note').hidden=true;});
$('example').addEventListener('click',()=>{for(const [id,value]of Object.entries(example))$(id).value=value;$('example-note').hidden=false;$('cut-form').requestSubmit();});
