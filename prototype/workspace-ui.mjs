// Presentation and navigation only. The calculation snapshot stays the sole result.
import {roofingText,faceLabel,diagnosticText} from './roofing-language.mjs';
import {stockEdgeWarnings,sheetNoun} from './standard-sheet-ui.mjs';
export function mountWorkspace({getSnapshot,calculate,selectSheet,selectFace,coverUI,stockUI,physicalUI}={}){
  const $=id=>document.getElementById(id),make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
  const controls=document.querySelector('.controls'),results=document.querySelector('.results');
  const inputError=make('p',undefined,'input-error invalid');inputError.id='input-error';inputError.hidden=true;inputError.tabIndex=-1;inputError.setAttribute('role','alert');controls.prepend(inputError);
  const recovery=make('div');recovery.id='cover-recovery';recovery.hidden=true;
  for(const [id,label,action]of [['cover-show-settings','Показать настройки свесов',()=>coverUI.showSettings()],['cover-reconcile','Согласовать свесы',()=>coverUI.reconcile()]]){const button=make('button',label);button.id=id;button.type='button';button.addEventListener('click',()=>{setStage('material',true);action();});recovery.append(button);}
  inputError.after(recovery);
  const criticalWarnings=make('div',undefined,'critical-warnings');criticalWarnings.id='critical-warnings';criticalWarnings.hidden=true;criticalWarnings.setAttribute('role','status');
  document.querySelector('.limitations').before(criticalWarnings);
  const filterNote=make('p');filterNote.id='selected-filter-note';filterNote.hidden=true;filterNote.setAttribute('role','status');$('schedule-filter').after(filterNote);
  let stage='roof',view='overview',faceId=null;
  const labels={S19:'Двухскатная',S20:'Трёхскатная',S11:'Вальмовая · симметричная',S12:'Вальмовая · разные уклоны',S13:'Шатровая'};
  for(const option of $('family').options)option.textContent=labels[option.value]??option.textContent;
  const formRoof=$('input-roof'),formMaterial=$('input-material');
  const move=(target,...nodes)=>nodes.filter(Boolean).forEach(n=>target.append(n));
  move(formRoof,$('shape').closest('.field'),$('connected-fields'),$('width').closest('.field'),$('trapezoid-fields'),$('rectangle-surface'));
  move(formMaterial,$('material').closest('.field'),$('supply-mode').closest('.field'),$('mode').closest('.field'),$('metal-fields'),$('gross-width').closest('.field'),$('working-width').closest('.field'),$('rectangle-boundaries'),$('cover-fields'),$('min-length').closest('details'),$('legacy-note'),document.querySelector('.test-options'));
  $('draft-fields').remove();
  // syncMode owns these original fields even after they move out of their old wrapper.
  const compatibility=make('div');compatibility.id='draft-fields';compatibility.hidden=true;controls.append(compatibility);
  const advanced=make('details');advanced.append(make('summary','Дополнительные условия раскроя'));
  move(advanced,$('cover-maxParts').closest('.field'),$('cover-metal-joint'));$('cover-fields').append(advanced);
  $('reset').textContent='Вернуть тестовый пример';$('draft-reset').textContent='Сбросить параметры';
  document.querySelector('.test-options').append($('reset'));
  const columns=$('schedule').closest('table').tHead.rows[0];columns.insertBefore(columns.cells[4],columns.cells[1]);
  $('calculate').textContent='Рассчитать кровлю';
  $('result-edit-roof').textContent='Изменить крышу';$('result-edit-material').textContent='Изменить материал';
  $('continue-material').addEventListener('click',()=>setStage('material',true));
  $('result-edit-roof').addEventListener('click',()=>setStage('roof',true));
  $('result-edit-material').addEventListener('click',()=>setStage('material',true));
  document.querySelectorAll('button[data-stage]').forEach(b=>b.addEventListener('click',()=>setStage(b.dataset.stage,true)));
  document.querySelectorAll('button[data-view]').forEach(b=>b.addEventListener('click',()=>{setView(b.dataset.view);const panel=document.querySelector(view==='schedule'?'.schedule-panel':'.drawing-panel');panel.scrollIntoView({block:'start',behavior:'instant'});const heading=panel.querySelector('h2');heading.tabIndex=-1;heading.focus({preventScroll:true});}));
  function setStage(next,focus=false){
    stage=next;document.body.dataset.stage=stage;
    for(const b of document.querySelectorAll('button[data-stage]'))b.setAttribute('aria-current',b.dataset.stage===stage?'step':'false');
    const activeInput=stage==='result'?controls.dataset.lastInput??'roof':stage;
    controls.dataset.input=activeInput;
    if(stage!=='result')controls.dataset.lastInput=stage;
    formRoof.hidden=activeInput!=='roof';formMaterial.hidden=activeInput!=='material';
    if(focus){
      const target=stage==='result'?$('result-title'):$(activeInput==='roof'?'roof-input-title':'material-input-title');
      target.focus({preventScroll:true});if(matchMedia('(max-width: 860px)').matches)scrollTo({top:0,behavior:'instant'});
    }
  }
  function setView(next){
    if(next==='cut'&&!getSnapshot()?.supply&&!physicalUI?.available)next='overview';
    view=next;results.dataset.view=view;
    document.querySelectorAll('button[data-view]').forEach(b=>{const on=b.dataset.view===view;b.setAttribute('aria-pressed',String(on));});
    $('drawing-title').textContent=view==='overview'?'Общая крыша':'Раскладка по скатам';
    $('face-switcher').hidden=view!=='layout';$('drawing-legend').hidden=view!=='layout';
    drawingHelp();
    updateDrawing();
  }
  function updateDrawing(){
    if(physicalUI?.setView(view,faceId))return;
    if(stockUI?.setView(view,faceId))return;
    const drawing=$('drawing'),plan=drawing.querySelector('.connected-plan,.roof-plan');
    const faces=[...drawing.querySelectorAll('.face')];
    if(plan)plan.hidden=view!=='overview';
    for(const face of faces)face.hidden=view==='schedule'||(view==='overview'&&!!plan)||(view==='layout'&&faceId!==null&&face.dataset.faceId!==faceId);
    // Standalone measured slopes have no plan; their unwrap is the overall geometry.
    $('drawing-help').hidden=view==='schedule';
  }
  function inputSketch(){
    const name=labels[$('family').value]??'Крыша';$('roof-name').textContent=name;
    const connected=$('shape').value==='CONNECTED',type=$('family').value;
    $('roof-sketch').hidden=!connected;
    if(!connected)return;
    const w=$('connected-W')?.value??'',l=$('connected-L')?.value??'',h=$('connected-h')?.value??'';
    $('sketch-L').textContent='L · '+l+' мм';$('sketch-W').textContent='W · '+w+' мм';
    $('sketch-note').textContent='План, без масштаба. Высота h = '+h+' мм над карнизом. Длины скатов вычисляются по поверхности.';
    const lines={S19:'M36 96H252',S20:'M36 96H204L252 44M204 96L252 148',S11:'M36 44L100 96H188L252 44M36 148L100 96M188 96L252 148',S12:'M36 44L86 86H190L252 44M36 148L86 86M190 86L252 148',S13:'M36 44L144 96L252 44M36 148L144 96L252 148'};
    $('sketch-lines').setAttribute('d',lines[type]);
  }
  function sync(){
    const s=getSnapshot(),simulationRejected=!!s?.simulationStatus&&s.simulationStatus!=='SIMULATED_CANDIDATE_VALID';
    if(view==='cut'&&!s?.supply&&!physicalUI?.available)setView('overview');
    results.dataset.supply=s?.supply?.mode??'';
    $('result-count').textContent=simulationRejected?'Нет раскладки':s?.schedule?.length?String(s.schedule.length)+' '+sheetNoun(s.schedule.length):'Нет расчёта';
    for(const row of $('schedule').rows)if(!row.dataset.ordered){row.insertBefore(row.cells[4],row.cells[1]);row.dataset.ordered='true';}
    $('result-description').textContent=s?($('material').value==='METAL_TILE'?'Металлочерепица':'Профлист')+' · '+(s.kind==='CONNECTED_ROOF_DRAFT'?(labels[s.input.template]??'Связная крыша'):$('shape').selectedOptions[0].textContent):'Укажите размеры и параметры материала';
    $('calculate').textContent=s?'Пересчитать кровлю':'Рассчитать кровлю';
    $('schedule-filter').hidden=!s?.schedule?.length;
    const filter=$('schedule-face'),oldFilter=filter.value;filter.replaceChildren(new Option('Все скаты',''));
    for(const id of [...new Set(s?.schedule?.map(r=>r.faceId)??[])])filter.add(new Option(faceLabel(id),id));
    if([...filter.options].some(o=>o.value===oldFilter))filter.value=oldFilter;
    const switcher=$('face-switcher');switcher.replaceChildren();
    const ids=s?.drawings?.map(f=>f.faceId)??[];if(!ids.includes(faceId))faceId=ids[0]??null;
    for(const id of ids){const b=make('button',faceLabel(id));b.type='button';b.dataset.faceChoice=id;b.setAttribute('aria-pressed',String(id===faceId));b.addEventListener('click',()=>chooseFace(id));switcher.append(b);}
    const metrics=[...$('metrics').children],primaryCount=s?.supply?2:5;metrics.forEach((m,i)=>m.classList.toggle('minor-metric',i>=primaryCount));
    $('more-metrics').hidden=metrics.length<=primaryCount;
    const rejected=!!s&&(!s.schedule?.length||simulationRejected),rulesFailed=s?.factoryStatus==='EXPLICIT_LENGTH_RULES_FAILED';
    const failed=$('status').classList.contains('invalid')||s?.status==='INVALID';
    $('result-empty').hidden=!!s||failed;
    $('result-tools').hidden=!s?.schedule?.length||rejected;
    $('status').textContent=rulesFailed?'Ограничения длины нарушены · печать закрыта':failed?'Расчёт не выполнен':rejected?'Раскладка не получена':s?'Предварительная раскладка'+(s.faces?.length?' · скатов: '+s.faces.length:'')+(s.joints?.length?' · стыков: '+s.joints.length:''):'Размеры изменены. Пересчитайте кровлю';
    if(rulesFailed){$('explanation').textContent='Есть листы, которые не соответствуют заданным ограничениям длины. Проверьте параметры материала. Ведомость показывает только математическую потребность.';document.querySelector('.limitations').open=true;}
    inputError.hidden=!failed&&!rejected&&!rulesFailed;inputError.textContent=inputError.hidden?'':$('explanation').textContent;
    recovery.hidden=!failed||$('status').dataset.diagnostic!=='INCOMPATIBLE_HIP_EAVES';
    criticalWarnings.replaceChildren();
    const warningGroups=new Map();for(const d of [...s?.diagnostics??[],...stockEdgeWarnings(s)])if(/(?:NARROW|EDGE|TRIM|SURVEY|INTERIOR|DATUM|JOINT)/.test(d.code??'')){const message=diagnosticText(d),group=warningGroups.get(d.code)??new Set();group.add(message);warningGroups.set(d.code,group);}
    if(warningGroups.size){
      criticalWarnings.append(make('strong','Риски раскладки · '+warningGroups.size));
      for(const [code,messages]of warningGroups){const details=make('details'),edge=code==='STOCK_EDGE_COVERAGE_ROUNDS_TO_ZERO';details.append(make('summary',edge?'Узкие крайние полосы · '+messages.size+' '+sheetNoun(messages.size):'Подробности риска · '+messages.size));if(edge)criticalWarnings.append(make('p','Крепление крайних полос не подтверждено. Проверьте обмер и каждый крайний лист.'));const list=make('ul');for(const message of messages)list.append(make('li',message));details.append(list);criticalWarnings.append(details);}
    }
    criticalWarnings.hidden=!criticalWarnings.childElementCount;
    // Codes remain in the snapshot and source details, while the main list reads naturally.
    for(const li of $('diagnostics').children){if(!li.dataset.presented){li.textContent=roofingText(li.textContent.replace(/^[A-Z][A-Z_0-9]+:\s*/, ''));li.dataset.presented='true';}}
    $('warning-count').textContent=$('diagnostics').children.length?'Ограничения расчёта · '+$('diagnostics').children.length:'Ограничения и условия';
    $('machine-status').dataset.diagnostic=s?[s.status,s.factoryStatus??s.simulationStatus].filter(Boolean).join(' / '):'';
    $('machine-status').textContent=s?roofingText(s.factoryStatus??s.simulationStatus??s.status):'Нет актуального расчёта';
    drawingHelp();
    updateDrawing();applyFilter();inputSketch();
  }
  function drawingHelp(){
    $('drawing-help').textContent=view==='overview'?($('shape').value==='CONNECTED'?'План сверху. Выберите скат, чтобы открыть его раскладку. Размеры и высота заданы в миллиметрах.':'Развёртки по поверхности, не план сверху. Размеры в миллиметрах. Выберите лист, чтобы увидеть длину заготовки и подрезки.'):'Листы направлены от карниза вверх. Первый и последний номер отмечают крайние полосы. Номер листа совпадает с ведомостью. Координаты реза: сначала вдоль карниза от левого начала, затем вверх по поверхности. Начало раскладки и кромки требуют проверки по правилам профиля.';
  }
  function chooseFace(id){
    faceId=id;setView('layout');selectFace?.(id,false);
    document.querySelectorAll('[data-face-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.faceChoice===id)));
  }
  function applyFilter(){
    const face=$('schedule-face').value,query=$('sheet-search').value.trim().toUpperCase();let count=0;
    for(const row of $('schedule').rows){row.hidden=(!!face&&row.dataset.faceId!==face)||(!!query&&!row.dataset.sheetId.toUpperCase().includes(query));if(!row.hidden)count++;const button=document.querySelector('.stock-sheet-picker [data-sheet-id="'+row.dataset.sheetId+'"]');if(button)button.hidden=row.hidden;}
    $('filter-count').textContent=count+' из '+$('schedule').rows.length;
    const selected=$('schedule').querySelector('[aria-selected=true]');
    filterNote.hidden=(!selected?.hidden&&count>0)||!getSnapshot()?.schedule?.length;
    filterNote.textContent=selected?.hidden?'Выбранный лист '+selected.dataset.sheetId+' вне фильтра. Нажмите «Сбросить».':count===0?'Листы не найдены. Измените поиск или нажмите «Сбросить».':'';
    if(face||query)$('stock-table-details')?.setAttribute('open','');
    for(const group of document.querySelectorAll('#stock-schedule-summary [data-face-id]'))group.hidden=!!face&&group.dataset.faceId!==face;
  }
  $('schedule-face').addEventListener('change',applyFilter);$('sheet-search').addEventListener('input',applyFilter);
  $('clear-sheet-search').addEventListener('click',()=>{$('sheet-search').value='';$('schedule-face').value='';applyFilter();});
  $('more-metrics').addEventListener('click',()=>{const expanded=$('more-metrics').getAttribute('aria-expanded')!=='true';$('more-metrics').setAttribute('aria-expanded',String(expanded));$('metrics').classList.toggle('expanded',expanded);$('more-metrics').textContent=expanded?'Свернуть показатели':'Площади, нахлёсты и отходы';});
  $('zoom').addEventListener('change',()=>{$('drawing').style.setProperty('--drawing-zoom',$('zoom').value);});
  $('drawing').addEventListener('click',e=>{const face=e.target.closest('[data-plan-face]');if(face)chooseFace(face.dataset.planFace);});
  $('drawing').addEventListener('keydown',e=>{const face=e.target.closest('[data-plan-face]');if(face&&['Enter',' '].includes(e.key))chooseFace(face.dataset.planFace);});
  $('show-selected-sheet').addEventListener('click',()=>{const id=$('schedule').querySelector('[aria-selected=true]')?.dataset.sheetId;if(!id)return;chooseFace(getSnapshot().schedule.find(r=>r.id===id).faceId);selectSheet(id,false);});
  $('show-selected-row').addEventListener('click',()=>{setView('schedule');const row=$('schedule').querySelector('[aria-selected=true]');if(row){$('sheet-search').value='';$('schedule-face').value='';applyFilter();$('stock-table-details')?.setAttribute('open','');row.scrollIntoView({block:'nearest'});row.querySelector('button')?.focus({preventScroll:true});}});
  // Enter submits from the mounted advanced controls too. Search never recalculates.
  controls.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input')&&!e.defaultPrevented){e.preventDefault();calculate();}});
  controls.addEventListener('input',e=>{if(e.target.id==='material')return;inputSketch();});
  new MutationObserver(()=>sync()).observe($('schedule'),{childList:true});
  new MutationObserver(()=>{if(!getSnapshot())sync();}).observe($('explanation'),{childList:true});
  document.addEventListener('roofcalculated',()=>{sync();if(getSnapshot())setStage('result',true);else if(!getSnapshot()){
    const invalid=controls.querySelector('[aria-invalid=true]');if(invalid){setStage(formRoof.contains(invalid)?'roof':'material');for(let p=invalid.parentElement;p&&p!==controls;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;invalid.focus();}
    if(matchMedia('(max-width:860px)').matches){if(!invalid)setStage('material');inputError.scrollIntoView({block:'start'});if(!invalid)inputError.focus({preventScroll:true});}else $('status').focus({preventScroll:true});
  }});
  setStage('roof');setView('overview');sync();
  function trackSheet(id){
    const row=getSnapshot()?.schedule.find(r=>r.id===id);if(!row)return;faceId=row.faceId;
    document.querySelectorAll('[data-face-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.faceChoice===faceId)));
    updateDrawing();applyFilter();
  }
  return {sync,setView,setStage,chooseFace,trackSheet};
}
