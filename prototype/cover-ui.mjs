import {boundaryFromEave} from './required-cover.mjs';
import {calculateConnectedRoofDraft} from './connected-roof-draft.mjs';
import {inputErrorText} from './roofing-language.mjs';

// Form state belongs here; geometry and compatibility remain with RequiredCover.
export function mountCoverControls({invalidate,getRoof}={}){
  const $=id=>document.getElementById(id),root=document.createElement('div');
  root.id='cover-fields';root.hidden=true;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  root.append(el('h3','Контур покрытия'));
  const fields=new Map(),errorNote=el('p',undefined,'hint invalid');errorNote.hidden=true;errorNote.setAttribute('role','alert');
  function field(key,label,value,parent=root,options){
    const box=el('div',undefined,'field'),l=el('label',label),input=el(options?'select':'input');
    l.htmlFor=input.id='cover-'+key;
    if(options)for(const [v,t]of options){const option=el('option',t);option.value=v;input.append(option);}
    else{input.type='text';input.inputMode='decimal';input.autocomplete='off';}
    input.value=value;box.append(l,input);parent.append(box);fields.set(key,input);
    for(const event of ['input','change'])input.addEventListener(event,()=>{errorNote.hidden=true;invalidate?.();});
    return input;
  }
  field('eave','Общий выпуск за карниз, мм','0');
  root.append(el('p','Задаётся по поверхности первого ската. Выпуски остальных скатов автоматически согласуются до общей высоты при каждом изменении размеров крыши. При разных уклонах их длины по поверхности различаются.','hint'));
  field('ridge','Отступ от конька по поверхности, мм','0');
  root.append(el('p','От горизонтального конька вниз по поверхности ската до верхнего края покрытия. Исходные размеры крыши остаются прежними.','hint'));
  const toggle=el('button','Задать параметры каждого ската');toggle.type='button';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','cover-individual');root.append(toggle,errorNote);
  const individual=el('div');individual.id='cover-individual';individual.hidden=true;root.append(individual);
  const formNote=el('p','Измеряйте выпуски и отступы по поверхности каждого ската. На соседних скатах выпуски должны сходиться на общем наклонном ребре.','hint');individual.append(formNote);
  let expanded=false,individualMode=false,geometry=null,geometryKey=null,individualKey=null;
  const values=new Map();
  function roofGeometry(raw){
    const key=JSON.stringify(raw);
    if(key!==geometryKey){geometryKey=key;geometry=null;try{geometry=calculateConnectedRoofDraft(raw);}catch{ /* Main calculation owns input errors. */ }}
    return geometry;
  }
  function rebuild(raw,seed=false){
    const base=roofGeometry(raw);if(!base)return;
    const ids=base.drawings.map(f=>f.faceId),ridges=new Set(base.edges.filter(e=>e.kind==='RIDGE').flatMap(e=>e.faceIds));
    const key=JSON.stringify([raw.template,ids,[...ridges]]);
    if(key===individualKey&&!seed)return;
    if(seed){const boundary=boundaryFromEave(raw,fields.get('eave').value,fields.get('ridge').value);for(const [id,v]of Object.entries(boundary.faces))values.set(id,{...v});}
    individualKey=key;individual.replaceChildren(formNote);
    for(const id of ids){const group=el('fieldset');group.style.cssText='border:1px solid var(--line);margin:14px 0;padding:12px;min-width:0';group.append(el('legend','Скат '+(ids.indexOf(id)+1)));
      const saved=values.get(id)??{eaveMm:'0',ridgeMm:'0'};
      for(const [kind,label]of [['eaveMm','Карнизный выпуск по поверхности, мм'],...(ridges.has(id)?[['ridgeMm','Отступ конька по поверхности, мм']]:[])]){
        const input=field(id+'-'+kind,label,saved[kind],group);for(const event of ['input','change'])input.addEventListener(event,()=>{individualMode=true;for(const key of ['eave','ridge'])fields.get(key).disabled=true;const v=values.get(id)??{eaveMm:'0',ridgeMm:'0'};v[kind]=input.value;values.set(id,v);});
      }
      if(!ridges.has(id))group.append(el('p','У ската нет ребра конька. Отступ конька не применяется.','hint'));
      individual.append(group);
    }
    fields.get('ridge').closest('.field').hidden=!ridges.size;
  }
  toggle.addEventListener('click',()=>{
    const raw=getRoof?.();
    if(expanded&&individualMode){reconcile();return;}
    if(!expanded&&raw){try{rebuild(raw,true);}catch(error){invalidate?.();errorNote.textContent=inputErrorText(error);errorNote.dataset.diagnostic=error.message;errorNote.hidden=false;const target=fields.get(error.field==='ridgeMm'?'ridge':'eave');target.setAttribute('aria-invalid','true');target.focus();return;}}
    expanded=!expanded;individual.hidden=!expanded;toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent=expanded?'Общий выпуск по карнизам':'Задать параметры каждого ската';
    for(const key of ['eave','ridge'])fields.get(key).disabled=individualMode;
    invalidate?.();
  });
  const confirmation=el('dialog');confirmation.id='cover-reconcile-dialog';confirmation.setAttribute('aria-labelledby','cover-reconcile-title');
  const heading=el('h2','Согласовать свесы');heading.id='cover-reconcile-title';
  const preview=el('ul'),technical=el('details'),fullValues=el('ul'),cancel=el('button','Отмена'),apply=el('button','Применить согласование');cancel.type=apply.type='button';apply.id='cover-reconcile-apply';
  technical.append(el('summary','Точные значения'),fullValues);technical.style.cssText='margin:16px 0;overflow-wrap:anywhere';
  confirmation.append(heading,el('p','Индивидуальные значения будут заменены общим выпуском. Исходные размеры крыши не изменятся.'),preview,el('p','≈ означает приближённое отображение. При согласовании сохраняется полная точность.','hint'),technical,cancel,apply);root.append(confirmation);
  let proposed=null;
  function reconcile(){
    try{
      const raw=getRoof();const boundary=boundaryFromEave(raw,fields.get('eave').value,fields.get('ridge').value);
      preview.replaceChildren();fullValues.replaceChildren();technical.open=false;let index=0;
      for(const [id,next]of Object.entries(boundary.faces)){
        index++;const old=values.get(id)??{eaveMm:'0',ridgeMm:'0'};
        const text=value=>{
          const source=String(value);if(source.trim()==='')return 'не задано';
          const n=Number(source);
          if(source.length>32||!/^\d+(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i.test(source)||!Number.isFinite(n)||n>100000||n===0&&/[1-9]/.test(source.split(/[eE]/)[0]))return 'некорректное значение';
          const short=n.toFixed(2).replace(/\.?0+$/,'');return (Number(short)!==n?'≈ ':'')+short.replace('.',',')+' мм';
        };
        preview.append(el('li','Скат '+index+': выпуск '+text(old.eaveMm)+' → '+text(next.eaveMm)+'; отступ конька '+text(old.ridgeMm)+' → '+text(next.ridgeMm)));
        fullValues.append(el('li','Скат '+index+': выпуск '+old.eaveMm+' мм → '+next.eaveMm+' мм; отступ конька '+old.ridgeMm+' мм → '+next.ridgeMm+' мм'));
      }
      proposed={raw:JSON.stringify(raw),boundary};confirmation.showModal();cancel.focus();
    }catch(error){errorNote.textContent=inputErrorText(error);errorNote.hidden=false;}
  }
  cancel.addEventListener('click',()=>confirmation.close());
  apply.addEventListener('click',()=>{
    if(!proposed||proposed.raw!==JSON.stringify(getRoof())){confirmation.close();return;}
    values.clear();for(const [id,value]of Object.entries(proposed.boundary.faces))values.set(id,{...value});
    rebuild(getRoof(),true);
    individualMode=false;expanded=false;individual.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.textContent='Задать параметры каждого ската';
    for(const key of ['eave','ridge'])fields.get(key).disabled=false;
    confirmation.close();invalidate?.();root.dispatchEvent(new Event('change',{bubbles:true}));toggle.focus();
  });
  root.append(el('h3','Листы по длине'));
  field('mode','Состав ряда','AUTO',root,[['AUTO','Проверить цельные и составные ряды'],['WHOLE','Только цельный лист']]);
  field('endLapMm','Нахлёст по длине, мм','');
  root.append(el('p','На сколько верхний лист перекрывает нижний вдоль ската. Пустое поле: нахлёст неизвестен, составной ряд не рассчитывается.','hint'));
  field('maxParts','Максимум частей в ряду (1–8)','8');
  const metal=el('div');metal.id='cover-metal-joint';root.append(metal);
  field('metalJoint','Условие стыка в модели металлочерепицы','UNKNOWN',metal,[['UNKNOWN','Условие неизвестно · только геометрия'],['ALIGNED_MODULE_STARTS','Начала листов через целые модули']]);
  metal.append(el('p','Составные ряды металлочерепицы показывают геометрическую симуляцию. Общая фаза модуля не подтверждает заводской замок, допустимость торцов или монтаж.','hint'));
  root.append(el('p','Без явного нахлёста составной ряд не принимается. Проверяется ограниченный набор вариантов; глобальный оптимум не доказан.','hint'));
  $('connected-fields').after(root);
  return {
    capture(){
      // Keep raw drafts even when their geometry cannot currently be rebuilt.
      const saved=Object.fromEntries([...values].map(([id,value])=>[id,{eaveMm:String(value.eaveMm),ridgeMm:String(value.ridgeMm)}]));
      for(const input of individual.querySelectorAll('input')){
        const match=input.id.match(/^cover-(F[1-4])-(eaveMm|ridgeMm)$/);
        if(match)(saved[match[1]]??={eaveMm:'0',ridgeMm:'0'})[match[2]]=input.value;
      }
      return {expanded:individualMode,values:saved};
    },
    restore(state){
      expanded=individualMode=state.expanded;values.clear();for(const [id,value]of Object.entries(state.values))values.set(id,{...value});
      individualKey=null;geometryKey=null;individual.replaceChildren(formNote);errorNote.hidden=true;
      for(const key of [...fields.keys()])if(/^F[1-4]-/.test(key))fields.delete(key);
      individual.hidden=!expanded;toggle.setAttribute('aria-expanded',String(expanded));
      toggle.textContent=expanded?'Общий выпуск по карнизам':'Задать параметры каждого ската';
      for(const key of ['eave','ridge'])fields.get(key).disabled=expanded;
      if(getRoof)rebuild(getRoof());
    },
    read(roofRaw){
      rebuild(roofRaw,expanded&&!individualMode);
      let boundary;
      if(!individualMode)boundary=boundaryFromEave(roofRaw,fields.get('eave').value,fields.get('ridge').value);
      else{
        // This also validates the current roof and obtains exactly its face IDs.
        const zero=boundaryFromEave(roofRaw,'0','0'),ridges=new Set(roofGeometry(roofRaw).edges.filter(e=>e.kind==='RIDGE').flatMap(e=>e.faceIds));
        boundary={faces:Object.fromEntries(Object.keys(zero.faces).map(id=>[id,{eaveMm:fields.get(id+'-eaveMm').value,ridgeMm:ridges.has(id)?fields.get(id+'-ridgeMm').value:'0'}]))};
      }
      return {boundary,rows:Object.fromEntries(['mode','endLapMm','maxParts','metalJoint'].map(key=>[key,fields.get(key).value]))};
    },
    sync(active){root.hidden=!active;metal.hidden=$('material')?.value!=='METAL_TILE';if(active&&getRoof)rebuild(getRoof());},
    showSettings(){expanded=true;individual.hidden=false;toggle.setAttribute('aria-expanded','true');toggle.textContent='Общий выпуск по карнизам';rebuild(getRoof(),!individualMode);individual.querySelector('input')?.focus();},
    reconcile,
    reset(){expanded=individualMode=false;values.clear();individualKey=null;geometryKey=null;errorNote.hidden=true;toggle.textContent='Задать параметры каждого ската';toggle.setAttribute('aria-expanded','false');individual.hidden=true;
      for(const [key,value]of Object.entries({eave:'0',ridge:'0',mode:'AUTO',endLapMm:'',maxParts:'8',metalJoint:'UNKNOWN'})){fields.get(key).value=value;fields.get(key).disabled=false;}
      if(getRoof)rebuild(getRoof());
    }
  };
}
