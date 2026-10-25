import {emptySurvey,confirmSurveyTrim,surveyTrimProfileKey} from './survey-draft.mjs';

// Raw observations remain strings. Diagrams explain datum; they are never geometry.
export function createSurveyUI({invalidate,isRectangle,getTrimProfile}){
  const $=id=>document.getElementById(id),make=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
  const root=make('div');root.id='survey-controls';
  const manual=make('div');manual.id='manual-surface';
  const surface=$('rectangle-surface');while(surface.firstChild)manual.append(surface.firstChild);
  function select(id,label,options,parent){const wrap=make('div',null,'field'),l=make('label',label),n=make('select');l.htmlFor=id;n.id=id;for(const [value,text]of options)n.add(new Option(text,value));wrap.append(l,n);parent.append(wrap);return n;}
  function input(id,label,parent){const wrap=make('div',null,'field'),l=make('label',label),n=make('input');l.htmlFor=id;n.id=id;n.type='text';n.inputMode='decimal';n.autocomplete='off';wrap.append(l,n);parent.append(wrap);return n;}
  select('survey-mode','Способ ввода длин',[['MANUAL','Одна длина каждого ската'],['SURVEY','Первичные обмеры каждого ската']],surface);
  surface.append(manual,root);
  manual.append(make('p','Сохранённый ручной сценарий: происхождение одной длины не хранится. Убедитесь, что она измерена от линии карниза до оси конька; выпуск и отступ задаются отдельно.','hint'));
  const help=make('details'),summary=make('summary','Как измерить два ската');help.append(summary,make('p','Мерьте по поверхности, от карниза вверх. Скат 1 и скат 2 находятся по разные стороны общего конька. У каждого ската свои левый и правый замеры: смотрите от его карниза к коньку. Укажите, от какой линии до какой снят каждый размер.','hint'));
  const ns='http://www.w3.org/2000/svg',svg=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs??{}))n.setAttribute(k,v);if(text)n.textContent=text;return n;};
  const plan=svg('svg',{viewBox:'0 0 360 158',role:'img','aria-label':'Два отдельных ската по разные стороны общего конька. Условная схема без масштаба.'});
  plan.append(svg('path',{d:'M35 24H325V131H35Z M35 78H325',fill:'#e6eff4',stroke:'#205a7d','stroke-width':'2'}),svg('text',{x:48,y:47},'Карниз ската 1'),svg('text',{x:95,y:72},'Общий конёк'),svg('text',{x:48,y:119},'Карниз ската 2'));
  help.append(plan,make('p','Условная связь двух прямоугольных развёрток. Схема не подтверждает форму реальной крыши.','hint'));root.append(help);
  const startOptions=[['UNKNOWN','Другая / неизвестная точка'],['EAVE_LINE','Конструктивная линия карниза'],['COVER_EDGE','Выбранный нижний край покрытия']];
  const endOptions=[['UNKNOWN','Другая / неизвестная точка'],['RIDGE_AXIS','Ось конька'],['COVER_EDGE','Выбранный верхний край покрытия']];
  function datum(prefix,parent){
    const wrap=make('div',null,'survey-datum');wrap.dataset.datum=prefix;
    select(prefix+'-start','Начало замера',startOptions,wrap);
    input(prefix+'-included-eave','Уже включённый выпуск от линии карниза, мм',wrap);
    select(prefix+'-end','Конец замера',endOptions,wrap);
    input(prefix+'-included-ridge','Уже включённый отступ от оси конька, мм',wrap);
    const description=make('p',null,'hint');description.dataset.datumDescription=prefix;wrap.append(description);parent.append(wrap);
  }
  for(const id of ['F1','F2']){
    const face=make('fieldset');face.id='survey-'+id;face.append(make('legend','Скат '+id.slice(1)));
    const diagram=svg('svg',{viewBox:'0 0 360 182',role:'img'});diagram.dataset.surveyFace=id;face.append(diagram);
    const row=make('div',null,'survey-lengths');
    input('survey-'+id+'-left-length','Слева, мм',row);input('survey-'+id+'-right-length','Справа, мм',row);face.append(row);
    select('survey-'+id+'-datum-mode','Точки замера',[['COMMON','Одинаковые для всех замеров ската'],['INDIVIDUAL','Подтвердить для каждого замера']],face);
    const common=make('div');common.id='survey-'+id+'-common-datum';datum('survey-'+id+'-common',common);face.append(common);
    const advanced=make('details');advanced.id='survey-'+id+'-extra';advanced.append(make('summary','Внутренний замер и отдельные точки'));
    input('survey-'+id+'-interior-length','Дополнительная длина по скату, мм (необязательно)',advanced);
    input('survey-'+id+'-interior-position','Где измерено: от левого края вдоль карниза, мм',advanced);
    advanced.append(make('p','Положение должно быть внутри ширины карниза. Если известен более длинный участок, обязательно измерьте и укажите его.','hint'));
    for(const key of ['left','right','interior']){
      const separate=make('div');separate.id='survey-'+id+'-'+key+'-datum';separate.append(make('h3',{left:'Левый замер',right:'Правый замер',interior:'Внутренний замер'}[key]));datum('survey-'+id+'-'+key,separate);advanced.append(separate);
    }
    face.append(advanced,make('p','По отдельным наблюдениям выбирается прямоугольная огибающая. Неизмеренные участки могут быть длиннее.','hint'));root.append(face);
  }
  const trim=make('details');trim.id='survey-trim-settings';trim.append(make('summary','Дополнительный запас на подрезку'));
  input('survey-trim','Дополнительный запас на подрезку, мм (необязательно)',trim);
  select('survey-trim-end','Где будет подрезан запас',[['UNKNOWN','Допустимость не подтверждена'],['UPPER','У верхнего торца листа'],['LOWER','У нижнего торца (пока не поддержано)']],trim);
  const confirmation=make('label',null,'survey-confirm'),check=make('input');check.type='checkbox';check.id='survey-trim-confirmed';confirmation.append(check,document.createTextNode('Допустимость верхней подрезки для выбранного профиля проверена мной'));trim.append(confirmation,make('p','Запас увеличивает заготовку, а не контур покрытия. Значение не назначается автоматически. Изготовитель и монтаж приложением не подтверждены; отрезки повторно не используются.','hint'));root.append(trim);
  let surveyVersion=1,trimProfileKey=null;
  const confirmationHint=make('p','Подтверждение относится к текущему профилю, его ширинам, ограничениям длины, торцу и запасу. После их изменения нужна повторная проверка.','hint');confirmationHint.id='survey-trim-help';confirmationHint.setAttribute('role','status');confirmation.after(confirmationHint);check.setAttribute('aria-describedby',confirmationHint.id);
  function readDatum(prefix){return {start:$(prefix+'-start').value,end:$(prefix+'-end').value,includedEaveMm:$(prefix+'-included-eave').value,includedRidgeMm:$(prefix+'-included-ridge').value};}
  function capture(){const s=emptySurvey();s.version=surveyVersion;if(surveyVersion===2)s.trimProfileKey=trimProfileKey;s.mode=$('survey-mode').value;s.trimAllowanceMm=$('survey-trim').value;s.trimEnd=$('survey-trim-end').value;s.trimConfirmed=check.checked;
    for(const id of ['F1','F2']){const f=s.faces[id];f.datumMode=$('survey-'+id+'-datum-mode').value;f.commonDatum=readDatum('survey-'+id+'-common');for(const key of ['left','right','interior']){const o=f.observations[key];o.lengthMm=$('survey-'+id+'-'+key+'-length').value;o.datum=readDatum('survey-'+id+'-'+key);if(key==='interior')o.positionMm=$('survey-'+id+'-interior-position').value;}}
    return s;
  }
  function putDatum(prefix,d){for(const [suffix,key]of [['start','start'],['end','end'],['included-eave','includedEaveMm'],['included-ridge','includedRidgeMm']])$(prefix+'-'+suffix).value=d[key];}
  function restore(data){const s=data??emptySurvey();surveyVersion=s.version;trimProfileKey=s.trimProfileKey??null;$('survey-mode').value=s.mode;$('survey-trim').value=s.trimAllowanceMm;$('survey-trim-end').value=s.trimEnd;check.checked=s.trimConfirmed;
    for(const id of ['F1','F2']){const f=s.faces[id];$('survey-'+id+'-datum-mode').value=f.datumMode;putDatum('survey-'+id+'-common',f.commonDatum);for(const key of ['left','right','interior']){const o=f.observations[key];$('survey-'+id+'-'+key+'-length').value=o.lengthMm;putDatum('survey-'+id+'-'+key,o.datum);if(key==='interior')$('survey-'+id+'-interior-position').value=o.positionMm;}}
    sync();
  }
  function sync(){
    const current=capture(),profile=getTrimProfile();
    if(check.checked&&(current.mode!=='SURVEY'||!isRectangle()||current.version!==2||trimProfileKey!==surveyTrimProfileKey(profile.raw,current,profile.material))){check.checked=false;trimProfileKey=null;confirmationHint.textContent='Профиль или условия подрезки изменились либо прежнее подтверждение не связано с профилем. Повторно проверьте допустимость верхней подрезки. Замеры и запас сохранены.';}
    const s=capture(),active=isRectangle()&&s.mode==='SURVEY';root.hidden=!active;manual.hidden=active;document.body.classList.toggle('survey-active',active);
    for(const id of ['F1','F2']){
      const f=s.faces[id],individual=f.datumMode==='INDIVIDUAL';$('survey-'+id+'-common-datum').hidden=individual;
      if(individual)$('survey-'+id+'-extra').open=true;
      for(const key of ['left','right','interior'])$('survey-'+id+'-'+key+'-datum').hidden=!individual;
      const diagram=root.querySelector('[data-survey-face="'+id+'"]');diagram.replaceChildren(svg('title',{},'Скат '+id.slice(1)+'. Слева и справа относительно наблюдателя у его карниза. Без масштаба.'));
      diagram.append(svg('path',{d:'M38 34H322V142H38Z',fill:'#f3f7f9',stroke:'#8a9eab'}),svg('text',{x:105,y:22},'Ось конька'),svg('text',{x:75,y:175},'Линия карниза · скат '+id.slice(1)));
      for(const [key,x]of [['left',52],['right',308],...(f.observations.interior.lengthMm!==''?[['interior',Math.max(70,Math.min(290,38+284*Number(f.observations.interior.positionMm.replace(',','.'))/Number($('width').value.replace(',','.'))))]]:[])]){
        const d=individual?f.observations[key].datum:f.commonDatum,known=d.start!=='UNKNOWN'&&d.end!=='UNKNOWN',y1=d.start==='COVER_EDGE'?153:142,y2=d.end==='COVER_EDGE'?46:34;
        if(Number.isFinite(x)){diagram.append(svg('path',{d:known?`M${x} ${y1}V${y2}m-4 7 4-7 4 7 M${x-4} ${y1-7}l4 7 4-7`:`M${x} 58V125`,fill:'none',stroke:known?'#205a7d':'#9f6325','stroke-width':2,...(!known?{'stroke-dasharray':'4 4'}:{})}),svg('text',{x:key==='right'?x-90:key==='interior'?180:x+8,y:key==='interior'?118:93,...(key==='interior'?{'text-anchor':'middle'}:{})},(key==='left'?'Слева':key==='right'?'Справа':'Внутри')+(known?'':' · ?')));}
      }
      diagram.setAttribute('aria-label','Скат '+id.slice(1)+': '+(individual?'у каждого замера свои точки':'общие точки замера')+'. Конструктивная линия карниза снизу, ось конька сверху. Стрелки до выбранных точек, без масштаба.');
    }
    for(const wrap of root.querySelectorAll('[data-datum]')){const p=wrap.dataset.datum;$(p+'-included-eave').closest('.field').hidden=$(p+'-start').value!=='COVER_EDGE';$(p+'-included-ridge').closest('.field').hidden=$(p+'-end').value!=='COVER_EDGE';wrap.querySelector('[data-datum-description]').textContent='Начало: '+$(p+'-start').selectedOptions[0].textContent+'. Конец: '+$(p+'-end').selectedOptions[0].textContent+'.';}
  }
  check.addEventListener('change',()=>{if(check.checked){const profile=getTrimProfile(),confirmed=confirmSurveyTrim(profile.raw,capture(),profile.material);surveyVersion=confirmed.version;trimProfileKey=confirmed.trimProfileKey;confirmationHint.textContent='Подтверждено вами для текущего профиля и условий подрезки. При их изменении потребуется новая проверка.';}else trimProfileKey=null;});
  surface.addEventListener('input',event=>{if(event.target!==check){sync();invalidate();}});surface.addEventListener('change',()=>{sync();invalidate();});
  document.querySelector('.controls').addEventListener('input',event=>{if(['mode','material','shape','gross-width','working-width','min-length','max-length','step-length'].includes(event.target.id)){sync();invalidate();}});
  function clearTrimAssertion(){check.checked=false;trimProfileKey=null;confirmationHint.textContent='Условия изменились. Повторно проверьте допустимость подрезки. Исходные замеры и запас сохранены.';}
  // Geometry and stock supply changes must not carry a previous cutting assertion.
  document.querySelector('.controls').addEventListener('input',event=>{
    if(check.checked&&event.target!==check&&!['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName))return;
    if(check.checked&&event.target!==check)clearTrimAssertion();
  });
  document.querySelector('.controls').addEventListener('change',event=>{
    if(check.checked&&event.target!==check)clearTrimAssertion();
  });
  restore(null);return {capture,restore,sync,clearTrimAssertion,get active(){return isRectangle()&&$('survey-mode').value==='SURVEY';}};
}
