// Survey boundary only; the established rectangular layout owns sheet geometry.
import {calculateRectangularDraft,DraftInputError,draftDefaults} from './rectangular-draft.mjs';
import {validateSurvey} from './project-data.mjs';
import {freezeSnapshot,isPhysicalDTO} from '../poc/physical-sheet-validator.mjs';

const U=1000000n;
export class SurveyInputError extends DraftInputError {}
function fail(message,field){throw new SurveyInputError(message,field);}
function value(raw,field,{zero=false,optional=false}={}){
  if(optional&&raw==='')return 0n;
  if(typeof raw!=='string'||!/^\d{1,7}([.,]\d{1,6})?$/.test(raw.trim()))fail('Введите размер в миллиметрах, до 6 знаков после запятой.',field);
  const [a,b='']=raw.trim().replace(',','.').split('.'),v=BigInt(a)*U+BigInt(b.padEnd(6,'0'));
  if(v<(zero?0n:1000n)||v>1000000n*U)fail('Размер должен быть от '+(zero?'0':'0,001')+' до 1 000 000 мм.',field);
  return v;
}
const str=v=>{const sign=v<0n?'-':'';v=v<0n?-v:v;return sign+v/U+(v%U?'.'+String(v%U).padStart(6,'0').replace(/0+$/,''):'');};
const num=v=>Number(v)/1e6;
export function emptySurvey(){
  const datum=()=>({start:'UNKNOWN',end:'UNKNOWN',includedEaveMm:'',includedRidgeMm:''});
  const face=()=>({datumMode:'COMMON',commonDatum:datum(),observations:{left:{lengthMm:'',datum:datum()},right:{lengthMm:'',datum:datum()},interior:{lengthMm:'',positionMm:'',datum:datum()}}});
  return {version:1,mode:'MANUAL',trimAllowanceMm:'',trimEnd:'UNKNOWN',trimConfirmed:false,faces:{F1:face(),F2:face()}};
}
// This key scopes a user's assertion; it is never a factory permission or order gate.
export function surveyTrimProfileKey(raw,survey,material='PROFILED_SHEET'){
  if(!isPhysicalDTO(raw)||!raw||Array.isArray(raw)||Object.keys(raw).sort().join()!==Object.keys(draftDefaults).sort().join())fail('Повреждённый ввод размеров. Верните начальные параметры.');
  validateSurvey(survey);
  return JSON.stringify([material,raw.profile,...['grossWidthMm','workingWidthMm','minMm','maxMm','stepMm'].map(k=>raw[k]),survey.trimEnd,survey.trimAllowanceMm]);
}
export function confirmSurveyTrim(raw,survey,material='PROFILED_SHEET'){
  const key=surveyTrimProfileKey(raw,survey,material);
  return {...structuredClone(survey),version:2,trimConfirmed:true,trimProfileKey:key};
}
export function evaluateSurvey(raw,survey,{material='PROFILED_SHEET'}={}){
  if(!isPhysicalDTO(raw)||!raw||Array.isArray(raw)||Object.keys(raw).sort().join()!==Object.keys(draftDefaults).sort().join())fail('Повреждённый ввод размеров. Верните начальные параметры.');
  validateSurvey(survey);
  if(survey.mode!=='SURVEY')fail('Выберите режим первичных обмеров.','survey-mode');
  if(material!=='PROFILED_SHEET')fail('Первичные обмеры с запасом поддержаны только для профлиста.','material');
  const width=value(raw.widthMm,'width'),eave=value(raw.eaveMm,'eave',{zero:true}),ridge=value(raw.ridgeMm,'ridge',{zero:true});
  const trim=value(survey.trimAllowanceMm,'survey-trim',{zero:true,optional:true});
  if(trim>0n&&(survey.trimEnd!=='UPPER'||!survey.trimConfirmed))fail('Для запаса подтвердите допустимость верхней подрезки выбранного профиля. Нижняя подрезка в этом обмерном режиме пока не поддержана.','survey-trim-confirmed');
  if(trim>0n&&(survey.version!==2||survey.trimProfileKey!==surveyTrimProfileKey(raw,survey,material)))fail('Профиль или условия подрезки изменились либо прежнее подтверждение не привязано к профилю. Повторно проверьте допустимость верхней подрезки и подтвердите её. Замеры и запас сохранены.','survey-trim-confirmed');
  const faces=[];
  for(const id of ['F1','F2']){
    const f=survey.faces[id],observations=[];let structuralMax=null,coverMax=null,coverMin=null;
    for(const [key,obs]of Object.entries(f.observations)){
      const prefix='survey-'+id+'-'+key,name={left:'Слева',right:'Справа',interior:'Внутренний замер'}[key];
      if(key==='interior'&&obs.lengthMm===''&&obs.positionMm==='')continue;
      const d=value(obs.lengthMm,prefix+'-length');
      const pos=key==='left'?0n:key==='right'?width:value(obs.positionMm,prefix+'-position');
      if(key==='interior'&&pos>=width)fail('Положение внутреннего замера должно быть между левым и правым краями карниза.',prefix+'-position');
      const datum=f.datumMode==='COMMON'?f.commonDatum:obs.datum,dp=f.datumMode==='COMMON'?'survey-'+id+'-common':prefix;
      if(datum.start==='UNKNOWN'||datum.end==='UNKNOWN')fail('Скат '+id.slice(1)+', '+name.toLowerCase()+': укажите начало и конец замера. Неизвестные точки нельзя сравнивать.',dp+(datum.start==='UNKNOWN'?'-start':'-end'));
      const includedEave=datum.start==='EAVE_LINE'?0n:value(datum.includedEaveMm,dp+'-included-eave',{zero:true});
      const includedRidge=datum.end==='RIDGE_AXIS'?0n:value(datum.includedRidgeMm,dp+'-included-ridge',{zero:true});
      const structural=d-includedEave+includedRidge,coverage=d+(eave-includedEave)-(ridge-includedRidge);
      if(structural<=0n||coverage<=0n)fail('Поправки убирают всю длину покрытия. Проверьте точки замера, выпуск и отступ.',prefix+'-length');
      structuralMax=structuralMax===null||structural>structuralMax?structural:structuralMax;
      coverMax=coverMax===null||coverage>coverMax?coverage:coverMax;coverMin=coverMin===null||coverage<coverMin?coverage:coverMin;
      observations.push({name,location:key,positionMm:num(pos),measuredLengthMm:num(d),start:datum.start,end:datum.end,includedEaveMm:num(includedEave),includedRidgeMm:num(includedRidge),additionalEaveMm:num(eave-includedEave),upperCorrectionMm:num(includedRidge-ridge),coverageLengthMm:num(coverage)});
    }
    faces.push({faceId:id,observations,spreadMm:num(coverMax-coverMin),coverageLengthMm:num(coverMax),structuralEnvelopeMm:str(structuralMax),trimAllowanceMm:num(trim),interiorObserved:observations.length===3});
  }
  return {faces,trimAllowanceMm:num(trim),trimAllowanceRaw:str(trim),trimEnd:survey.trimEnd};
}
export function edgeChecks(snapshot){
  return snapshot.drawings.map(face=>{
    const first=face.sheets[0],last=face.sheets.at(-1),lap=last.overlaps.reduce((n,b)=>n+b.width,0);
    return {faceId:face.faceId,firstSheetId:first.id,lastSheetId:last.id,firstKeptWidthMm:first.kept.width,lastKeptWidthMm:last.kept.width,lastSideLapMm:lap,lastUsefulCoverageMm:last.kept.width-lap,sideTrimmed:last.kept.width<last.widthMm};
  });
}
export function calculateSurveyDraft(raw,survey,context){
  const evaluated=evaluateSurvey(raw,survey,context),base={...raw,slope1Mm:evaluated.faces[0].structuralEnvelopeMm,slope2Mm:evaluated.faces[1].structuralEnvelopeMm};
  const result=calculateRectangularDraft(base,{trimAllowanceMm:evaluated.trimAllowanceRaw});
  if(result.factoryStatus==='EXPLICIT_LENGTH_RULES_FAILED'){
    const error=new SurveyInputError('Заготовка с покрытием и запасом превышает заданную максимальную длину. Запас не уменьшен. Измените подтверждённые ограничения или исходные данные.','max-length'),row=result.schedule.find(r=>r.exceedsMax);
    error.lengthFailure={faceId:row.faceId,rowId:row.id,requiredLengthMm:row.requiredLengthMm,selectedLengthMm:row.lengthMm,maxLengthMm:Number(raw.maxMm.trim().replace(',','.'))};throw error;
  }
  const checks=edgeChecks(result),diagnostics=[...result.diagnostics];
  for(const f of evaluated.faces){
    f.blankLengthMm=result.faces.find(x=>x.faceId===f.faceId).lengthMm;
    diagnostics.push({code:'SURVEY_ENVELOPE_ONLY',message:'Скат '+f.faceId.slice(1)+': прямоугольная огибающая по наблюдениям. '+(f.interiorObserved?'Внутренний замер учтён; остальные участки не проверены.':'Внутренний замер отсутствует. Максимум на краях не гарантирует покрытие внутри ската.')});
  }
  for(const c of checks)if(c.sideTrimmed)diagnostics.push({code:c.lastUsefulCoverageMm<=c.lastSideLapMm?'NARROW_EDGE_UNVERIFIED':'EDGE_TRIM_UNVERIFIED',message:'Скат '+c.faceId.slice(1)+', '+c.lastSheetId+': сохраняется '+c.lastKeptWidthMm+' мм полной ширины, включая '+c.lastSideLapMm+' мм бокового нахлёста; добавочное покрытие '+c.lastUsefulCoverageMm+' мм. '+(c.lastUsefulCoverageMm<=c.lastSideLapMm?'Последняя полоса очень узкая. ':'Последняя полоса подрезается справа. ')+'Возможность крепления и допустимость такой подрезки для выбранного профиля не подтверждены. Положение замка неизвестно; начало раскладки и направление не изменены.'});
  return freezeSnapshot({...result,input:structuredClone(raw),survey:{...evaluated,raw:structuredClone(survey),edgeChecks:checks},surveyInput:structuredClone(survey),diagnostics});
}
