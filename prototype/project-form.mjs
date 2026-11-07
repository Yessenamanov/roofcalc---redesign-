import {PROJECT_FIELD_IDS,validateProjectData} from './project-data.mjs';

// Explicit, raw form DTO. No DOM, snapshots, results or executable content.
export function createProjectForm({coverUI,surveyUI,metalUI,setupConnectedParams,syncMode,invalidate,calculate,getSheetState,setSheetState}){
  const $=id=>document.getElementById(id);
  const choices=new Map([...document.querySelectorAll('.controls select')].map(n=>[n.id,new Set([...n.options].map(o=>o.value))]));
  let retained={},retainedSurvey=null;
  function emptyManualSurvey(survey){
    if(!survey||survey.mode!=='MANUAL'||survey.trimAllowanceMm!==''||survey.trimEnd!=='UNKNOWN'||survey.trimConfirmed)return false;
    const emptyDatum=datum=>datum?.start==='UNKNOWN'&&datum?.end==='UNKNOWN'&&datum.includedEaveMm===''&&datum.includedRidgeMm==='';
    return ['F1','F2'].every(id=>{const f=survey.faces?.[id];return f?.datumMode==='COMMON'&&emptyDatum(f.commonDatum)&&['left','right','interior'].every(side=>{
      const o=f.observations?.[side];return o?.lengthMm===''&&(side!=='interior'||o.positionMm==='')&&emptyDatum(o.datum);
    });});
  }
  function capture(){
    const fields={...retained};
    for(const id of PROJECT_FIELD_IDS){
      const input=$(id);if(!input)continue;
      if(id==='metal-preset'&&input.value==='CUSTOM'&&fields.material!=='METAL_TILE'&&!Object.hasOwn(retained,id))continue;
      fields[id]=input.value;
    }
    retained={...fields};
    const survey=surveyUI?surveyUI.capture():retainedSurvey;
    return {fields,cover:coverUI.capture(),sheetState:getSheetState(),...(survey&&(retainedSurvey||!emptyManualSurvey(survey))?{survey:structuredClone(survey)}:{})};
  }
  const defaults=capture();
  function unsupported(){
    if(metalUI?.active&&metalUI.presetIssue)return metalUI.presetIssue;
    const input=[...choices].find(([id,values])=>$(id)&&!values.has($(id).value));
    if(input)return 'Значение «'+$(input[0]).value+'» в поле «'+($(''+input[0]).labels?.[0]?.textContent??input[0])+'» больше не поддерживается. Выберите доступное значение. Черновик сохранён.';
    if($('material').value==='METAL_TILE'&&($('shape').value!=='CONNECTED'||!['CUSTOM','MP20'].includes($('mode').value)))return 'Для металлочерепицы выберите связанную форму крыши и пользовательский профиль. Черновик сохранён.';
    return null;
  }
  function put(id,value){
    const input=$(id);if(!input)return;
    if(input.tagName==='SELECT'&&![...input.options].some(o=>o.value===value)){
      const option=new Option('Не поддерживается: '+value,value);option.dataset.unsupported='true';input.add(option);
    }
    input.value=value;
  }
  function restore(raw){
    const data=validateProjectData(raw);
    retained={...data.fields};retainedSurvey=data.survey?structuredClone(data.survey):null;
    for(const input of document.querySelectorAll('option[data-unsupported]'))input.remove();
    // Restore discriminators before the dynamic fields, without firing edit events.
    const all={...defaults.fields,...data.fields};
    for(const id of ['material','shape','mode','family'])put(id,all[id]);
    setupConnectedParams();
    if(!Object.hasOwn(data.fields,'metal-preset'))put('metal-preset','CUSTOM');
    for(const [id,value]of Object.entries(all))put(id,value);
    coverUI.restore(data.cover);surveyUI?.restore(retainedSurvey);setSheetState(data.sheetState);syncMode();invalidate();
    calculate();
  }
  return {capture,restore,unsupported,defaults:()=>structuredClone(defaults)};
}
