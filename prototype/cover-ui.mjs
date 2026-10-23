import {boundaryFromEave} from './required-cover.mjs';
import {calculateConnectedRoofDraft} from './connected-roof-draft.mjs';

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
  field('eave','Выпуск карниза F1 по поверхности, мм','0');
  field('ridge','Отступ от настоящего конька, мм','0');
  root.append(el('p','Остальные карнизы продолжаются до одной общей высоты в пространстве. Выпуски по поверхности у разных скатов могут различаться. Исходный обмер не меняется.','hint'));
  const toggle=el('button','Задать параметры каждого ската');toggle.type='button';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','cover-individual');root.append(toggle,errorNote);
  const individual=el('div');individual.id='cover-individual';individual.hidden=true;root.append(individual);
  const formNote=el('p','Разные выпуски должны оставлять сопряжённые рёбра совместимыми. Несовместимые значения будут отклонены с причиной.','hint');individual.append(formNote);
  let expanded=false,geometry=null,geometryKey=null,individualKey=null;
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
    for(const id of ids){const group=el('fieldset');group.style.cssText='border:1px solid var(--line);margin:14px 0;padding:12px;min-width:0';group.append(el('legend','Скат '+id));
      const saved=values.get(id)??{eaveMm:'0',ridgeMm:'0'};
      for(const [kind,label]of [['eaveMm','Карнизный выпуск по поверхности, мм'],...(ridges.has(id)?[['ridgeMm','Отступ конька по поверхности, мм']]:[])]){
        const input=field(id+'-'+kind,label,saved[kind],group);input.addEventListener('input',()=>{const v=values.get(id)??{eaveMm:'0',ridgeMm:'0'};v[kind]=input.value;values.set(id,v);});
      }
      if(!ridges.has(id))group.append(el('p','У ската нет ребра конька. Отступ конька не применяется.','hint'));
      individual.append(group);
    }
    fields.get('ridge').closest('.field').hidden=!ridges.size;
  }
  toggle.addEventListener('click',()=>{
    const raw=getRoof?.();
    if(!expanded&&raw){try{rebuild(raw,true);}catch(error){invalidate?.();errorNote.textContent=error.message;errorNote.hidden=false;const target=fields.get(error.field==='ridgeMm'?'ridge':'eave');target.setAttribute('aria-invalid','true');target.focus();return;}}
    expanded=!expanded;individual.hidden=!expanded;toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent=expanded?'Использовать связный карнизный выпуск':'Задать параметры каждого ската';
    for(const key of ['eave','ridge'])fields.get(key).disabled=expanded;
    invalidate?.();
  });
  root.append(el('h3','Листы по длине'));
  field('mode','Состав ряда','AUTO',root,[['AUTO','Проверить цельные и составные ряды'],['WHOLE','Только цельный лист']]);
  field('endLapMm','Торцевой нахлёст, мм · пусто = неизвестен','');
  field('maxParts','Максимум частей в ряду (1–8)','8');
  const metal=el('div');metal.id='cover-metal-joint';root.append(metal);
  field('metalJoint','Синтетическое правило стыка металлочерепицы','UNKNOWN',metal,[['UNKNOWN','Технология неизвестна · только геометрия'],['ALIGNED_MODULE_STARTS','Начала частей на общей сетке модуля']]);
  metal.append(el('p','Составные ряды металлочерепицы показывают геометрическую симуляцию. Общая фаза модуля не подтверждает заводской замок, допустимость торцов или монтаж.','hint'));
  root.append(el('p','Без явного нахлёста составной ряд не принимается. Проверяется ограниченный набор вариантов; глобальный оптимум не доказан.','hint'));
  $('connected-fields').after(root);
  return {
    read(roofRaw){
      rebuild(roofRaw);
      let boundary;
      if(!expanded)boundary=boundaryFromEave(roofRaw,fields.get('eave').value,fields.get('ridge').value);
      else{
        // This also validates the current roof and obtains exactly its face IDs.
        const zero=boundaryFromEave(roofRaw,'0','0'),ridges=new Set(roofGeometry(roofRaw).edges.filter(e=>e.kind==='RIDGE').flatMap(e=>e.faceIds));
        boundary={faces:Object.fromEntries(Object.keys(zero.faces).map(id=>[id,{eaveMm:fields.get(id+'-eaveMm').value,ridgeMm:ridges.has(id)?fields.get(id+'-ridgeMm').value:'0'}]))};
      }
      return {boundary,rows:Object.fromEntries(['mode','endLapMm','maxParts','metalJoint'].map(key=>[key,fields.get(key).value]))};
    },
    sync(active){root.hidden=!active;metal.hidden=$('material')?.value!=='METAL_TILE';if(active&&getRoof)rebuild(getRoof());},
    reset(){expanded=false;values.clear();individualKey=null;geometryKey=null;errorNote.hidden=true;toggle.textContent='Задать параметры каждого ската';toggle.setAttribute('aria-expanded','false');individual.hidden=true;
      for(const [key,value]of Object.entries({eave:'0',ridge:'0',mode:'AUTO',endLapMm:'',maxParts:'8',metalJoint:'UNKNOWN'})){fields.get(key).value=value;fields.get(key).disabled=false;}
      if(getRoof)rebuild(getRoof());
    }
  };
}
