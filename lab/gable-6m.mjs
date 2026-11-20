import {planGable6000} from '../prototype/gable-6000-cut-plan.mjs';
const $ = id => document.getElementById(id);
const fmt = value => new Intl.NumberFormat('ru-RU').format(value);
const read = id => Number($(id).value);
function rowBars(target, n, narrow) {
  target.replaceChildren();
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.setAttribute('aria-hidden','true');
  for(let i=0;i<n;i++){
    const span=document.createElement('span');
    span.className='segment'+(narrow&&i===n-1?' narrow':'');
    bar.append(span);
  }
  target.append(bar);
}
function compute(event){
  event.preventDefault();
  $('error').hidden=true;$('result').hidden=true;
  try{
    const p=planGable6000({eaveMm:read('eave'),slopeMm:read('slope'),
      workingWidthMm:read('working'),grossWidthMm:read('gross'),
      endLapMm:read('lap'),kerfMm:read('kerf'),allowPairedEdgeCut:$('paired').checked});
    $('total').textContent=`К закупке: ${fmt(p.purchasedSourceCount)} листов по 6 м`;
    $('result-condition').textContent=p.pairedEdge
      ? 'Включён условный общий раскрой двух крайних полос. Совместимость реального профиля должна быть подтверждена.'
      : 'Консервативный вариант: одна исходная заготовка на каждую крайнюю полосу.';
    $('rows').textContent=p.narrowEdge
      ? `На одном скате: ${fmt(p.fullRowsPerSlope)} полных полос и 1 крайняя физической шириной ${fmt(p.edgeBlankWidthMm)} мм (добавляет ${fmt(p.edgeCoverMm)} мм покрытия). Всего ${fmt(p.totalRows)} полос на два ската.`
      : `${fmt(p.rowsPerSlope)} полных полос на скат, всего ${fmt(p.totalRows)}.`;
    rowBars($('bars'),p.rowsPerSlope,p.narrowEdge);
    $('main-sources').textContent=`${fmt(p.mainSourceCount)} шестиметровых исходников: ${fmt(p.fullRowsPerSlope*2)} полных полос`+
      (p.narrowEdge?` и ${p.pairedEdge?'1 общий лист':'2 отдельных листа'} на две крайние полосы.`:'.');
    $('width-cut').textContent=p.narrowEdge
      ? `Ширина заготовки крайней полосы ≈${fmt(p.edgeBlankWidthMm)} мм. Два таких реза ${p.pairedEdgeFits?'помещаются':'НЕ помещаются'} в полную ширину ${fmt(p.widths.grossWidthMm)} мм с учётом реза ${fmt(p.kerfMm)} мм (совпадение волн не проверено).`
      : 'Крайних узких полос нет.';
    $('upper').textContent=p.hasEndJoint
      ? `На каждую из ${fmt(p.upperPieceCount)} полос — добор ${fmt(p.upperLengthMm)} мм; нахлёст ${fmt(p.endLapMm)} мм. Для доборов ${fmt(p.upperSourceCount)} листа(ов) по 6 м.`
      : 'Длина ската не превышает 6 м: стыков и доборов по длине нет.';
    const list=$('upper-cuts');list.replaceChildren();
    for(const [i,source] of p.upperSources.entries()){
      const li=document.createElement('li');
      li.textContent=`Лист ${i+1}: ${fmt(source.pieces)} доборов × ${fmt(source.pieceLengthMm)} мм; остаток по длине ≈${fmt(source.leftoverLengthMm)} мм после резов.`;
      list.append(li);
    }
    $('warning').textContent=p.limitations+' Показанные остатки — приблизительные. Ширина реза задана пользователем; реальный профиль, свес и обрешётка не проверены.';
    $('result').hidden=false;
  }catch(error){$('error').textContent=error.message;$('error').hidden=false;}
}
$('cut-form').addEventListener('submit',compute);
// Paired longitudinal cut is NOT automatically approved.
$('cut-form').requestSubmit();
