// Research orchestration only. All roof areas and diagonal enclosures use POC 03.
import { rectanglePair, trueLength } from './geometry.mjs';

const freeze = x => { if(x && typeof x==='object') { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
const record = x => x!==null && typeof x==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(x));
const positive = x => typeof x==='number' && Number.isFinite(x) && x>0;
const text = x => typeof x==='string' && x.length<=512;
const MAX_STRIPS_PER_SLOPE = 128;
export const VIRTUAL_PROFILE = freeze({id:'TEST_ONLY_VIRTUAL_1150_1100_10_V1',evidenceStatus:'TEST_ONLY',
  name:'Учебный виртуальный профиль',grossWidthMm:1150,workingWidthMm:1100,lengthStepMm:10});
const physicalReasons = [
  ['TEST_ONLY_PROFILE','Виртуальные 1150 / 1100 мм и шаг 10 мм условны. Exact SKU, линия и заводская сетка длин не подтверждены.'],
  ['EDGES_UNKNOWN','Первая и последняя физические кромки, замок и право подрезки неизвестны. Узкая полоса на схеме не разрешает рез.'],
  ['COVER_CONTOUR_UNKNOWN','Свесы, коньковый узел и требуемый контур покрытия неизвестны. Виртуальная модель считает только введённые поверхности.'],
  ['INSTALLATION_UNKNOWN','Физическая монтажная ориентация, уклон, основание и общая 3D-привязка не подтверждены.'],
  ['FIELD_NOT_VERIFIED','Натурный обмер и внешняя монтажная ведомость не проверены. Источники и границы здесь только заявлены пользователем.']
];
export function s19Input() {
  return {dimensions:Object.fromEntries(Object.entries({L:12000,a:5000,b:Math.sqrt(34000000)})
    .map(([id,valueMm])=>[id,{valueMm,source:'S19: синтетический пример, не реальный обмер'}]))};
}

// Exact ceiling of the represented binary64 length / integer step. Avoids a
// rounded division landing on an integer immediately above a step boundary.
function roundLengthUp(value,step) {
  const view=new DataView(new ArrayBuffer(8)); view.setFloat64(0,value);
  const bits=view.getBigUint64(0), exponent=Number((bits>>52n)&2047n);
  let n=bits&((1n<<52n)-1n), e=-1074;
  if(exponent) { n+=1n<<52n; e=exponent-1075; }
  const d=e<0?1n<<BigInt(-e):1n; if(e>=0) n<<=BigInt(e);
  const divisor=d*BigInt(step), result=((n+divisor-1n)/divisor)*BigInt(step);
  return result<=BigInt(Number.MAX_SAFE_INTEGER)?Number(result):null;
}

export function calculateGablePreview(raw) {
  const diagnostics=physicalReasons.map(([code,message])=>({code,path:'researchScope',message}));
  let invalid=false;
  const issue=(code,path,message,bad=false)=>{diagnostics.push({code,path,message}); invalid ||= bad;};
  const input={dimensions:{L:null,a:null,b:null},diagonals:{A:null,B:null},profileId:VIRTUAL_PROFILE.id};
  let profile=VIRTUAL_PROFILE;
  const shapeChecks=[];
  const finish=(summary=null,slopes=[],uncertainty=null)=>freeze({
    version:'GABLE_PREVIEW_POC_04_V1',status:invalid?'INVALID':'DRAFT',usage:'TEST_ONLY',orderExportAllowed:false,
    input,inputKey:JSON.stringify(input),profile,diagnostics,shapeChecks,
    summary:invalid?null:summary,slopes:invalid?[]:slopes,uncertainty:invalid?null:uncertainty
  });
  if(!record(raw)) {issue('INVALID_INPUT','input','Ожидается объект размеров.',true); return finish();}
  for(const key of Object.keys(raw)) if(!['dimensions','diagonals','profileId','metadata'].includes(key))
    issue('UNKNOWN_INPUT_FIELD',key,'Неподдерживаемое поле входа.',true);
  // Metadata is deliberately neither interpreted nor copied into authority.
  if(raw.profileId!==undefined && raw.profileId!==VIRTUAL_PROFILE.id) {
    profile=null; input.profileId=null;
    issue('REAL_PROFILE_UNSUPPORTED','profileId','Этот POC поддерживает только отдельный TEST_ONLY virtual profile. Реальный SKU не подтверждён.');
  }
  function measure(x,path,diagonal=false) {
    if(!record(x) || !positive(x.valueMm)) {issue('INVALID_DIMENSION',path,'Размер в мм должен быть конечным положительным числом.',true); return null;}
    const m={valueMm:x.valueMm,source:'' ,bound:null};
    if(x.source!==undefined) {
      if(!text(x.source)) issue('INVALID_SOURCE',path+'.source','Источник должен быть текстом до 512 символов.',true);
      else m.source=x.source.trim();
    }
    if(diagonal) {
      m.independent=x.independent===true;
      if(x.independent!==undefined && typeof x.independent!=='boolean') issue('INVALID_CONTROL_FLAG',path+'.independent','Независимость контроля должна быть boolean.',true);
    }
    if(x.bound!==undefined && x.bound!==null) {
      const b=x.bound;
      if(!record(b) || !['UNKNOWN','STATISTICAL','DECLARED_HARD_BOUND'].includes(b.status)
        || !positive(b.minMm) || !positive(b.maxMm) || b.minMm>x.valueMm || b.maxMm<x.valueMm
        || (b.source!==undefined && !text(b.source))) {
        issue('INVALID_BOUND',path+'.bound','Границы должны быть положительными, конечными и включать номинал; нужен известный статус.',true);
      } else m.bound={minMm:b.minMm,maxMm:b.maxMm,status:b.status,source:(b.source??'').trim()};
    }
    return m;
  }
  if(!record(raw.dimensions)) issue('INVALID_DIMENSIONS','dimensions','Нужны три истинных размера L, a, b.',true);
  else {
    for(const key of Object.keys(raw.dimensions)) if(!['L','a','b'].includes(key)) issue('UNKNOWN_INPUT_FIELD','dimensions.'+key,'Неподдерживаемый размер.',true);
    for(const id of ['L','a','b']) input.dimensions[id]=measure(raw.dimensions[id],'dimensions.'+id);
  }
  if(raw.diagonals!==undefined) {
    if(!record(raw.diagonals)) issue('INVALID_DIAGONALS','diagonals','Ожидаются необязательные контроли A и B.',true);
    else {
      for(const key of Object.keys(raw.diagonals)) if(!['A','B'].includes(key)) issue('UNKNOWN_INPUT_FIELD','diagonals.'+key,'Неподдерживаемый скат.',true);
      for(const id of ['A','B']) if(raw.diagonals[id]!==undefined && raw.diagonals[id]!==null)
        input.diagonals[id]=measure(raw.diagonals[id],'diagonals.'+id,true);
    }
  }
  if(invalid) return finish();
  const {L,a,b}=input.dimensions;
  const hard=m=>m?.bound?.status==='DECLARED_HARD_BOUND' && m.bound.source!=='';
  for(const [id,m] of Object.entries(input.dimensions)) {
    if(!hard(m)) issue('MEASUREMENT_BOUND_UNKNOWN','dimensions.'+id,'Для '+id+' нет обоснованной заявленной жёсткой границы. Доказанный интервал реальной крыши не установлен.');
    if(!m.source) issue('MEASUREMENT_SOURCE_UNKNOWN','dimensions.'+id+'.source','Источник размера '+id+' не указан.');
  }
  for(const [id,m] of [['A',a],['B',b]]) {
    const d=input.diagonals[id];
    const check={slopeId:id,status:'UNPROVEN',predictedMm:null,observedMm:null};
    if(hard(L)&&hard(m)) {
      const lo=trueLength(L.bound.minMm,m.bound.minMm),hi=trueLength(L.bound.maxMm,m.bound.maxMm);
      if(lo.geometryStatus!=='GEOMETRY_VALID'||hi.geometryStatus!=='GEOMETRY_VALID') issue('NUMERIC_RANGE','diagonals.'+id,'Численная диагональная огибающая не доказана.',true);
      else check.predictedMm=[lo.numericBounds.trueLengthMm[0],hi.numericBounds.trueLengthMm[1]];
    }
    if(d && hard(d)) check.observedMm=[d.bound.minMm,d.bound.maxMm];
    if(check.predictedMm && check.observedMm && d.independent && d.source) {
      if(check.predictedMm[1]<check.observedMm[0] || check.observedMm[1]<check.predictedMm[0]) {
        check.status='REFUTED_CANDIDATE';
        issue('RECTANGLE_CANDIDATE_REFUTED','diagonals.'+id,'Скат '+id+': интервалы диагонали не пересекаются. Опровергнут кандидат прямоугольника при заявленных границах; физическое существование крыши не опровергнуто.',true);
      } else {
        check.status='COMPATIBLE_NOT_PROVEN';
        issue('SHAPE_UNPROVEN','diagonals.'+id,'Скат '+id+': контроль совместим с прямоугольником, но одна диагональ не доказывает форму.');
      }
    } else issue('SHAPE_UNPROVEN','diagonals.'+id,'Скат '+id+': форма не доказана. Для сравнения нужны независимая измеренная диагональ, источники и заявленные жёсткие границы диагонали и обеих сторон.');
    shapeChecks.push(check);
  }
  if(invalid || !profile) return finish();
  const core=rectanglePair(L.valueMm,[a.valueMm,b.valueMm],profile.workingWidthMm);
  if(core.geometryStatus!=='GEOMETRY_VALID') {issue(core.diagnostic,'dimensions','Принятое ядро отказало в надёжном расчёте.',true); return finish();}
  const count=core.nominalStripCountPerSlope;
  if(count>MAX_STRIPS_PER_SLOPE) {issue('PREVIEW_RESOURCE_LIMIT','dimensions.L','Предпросмотр ограничен 128 виртуальными полосами на скат. Уменьшите L.',true); return finish();}
  let uncertainty=null;
  if(hard(L)) {
    const areaBounded=[L,a,b].every(hard);
    const low=rectanglePair(L.bound.minMm,areaBounded?[a.bound.minMm,b.bound.minMm]:[a.valueMm,b.valueMm],profile.workingWidthMm);
    const high=rectanglePair(L.bound.maxMm,areaBounded?[a.bound.maxMm,b.bound.maxMm]:[a.valueMm,b.valueMm],profile.workingWidthMm);
    if(low.geometryStatus!=='GEOMETRY_VALID'||high.geometryStatus!=='GEOMETRY_VALID') {
      issue('NUMERIC_RANGE','dimensions','Консервативный интервал площади не представим.',true); return finish();
    }
    uncertainty={basis:'CONDITIONAL_DECLARED_BOUNDS',surfaceAreaM2:areaBounded?[low.numericBounds.totalSurfaceAreaM2[0],high.numericBounds.totalSurfaceAreaM2[1]]:null,
      stripCountPerSlope:[low.nominalStripCountPerSlope,high.nominalStripCountPerSlope],quantityAmbiguous:low.nominalStripCountPerSlope!==high.nominalStripCountPerSlope};
    if(uncertainty.quantityAmbiguous) issue('QUANTITY_AMBIGUOUS','dimensions.L','Количество неоднозначно: диапазон пересекает границу числа виртуальных полос.');
    issue('CONDITIONAL_ENVELOPE','dimensions','Интервалы условны при корректности заявленных границ и прямоугольной гипотезы. Box служит внешней огибающей; совместная выполнимость и метрологическая сертификация не установлены.');
  }
  const slopes=[];
  let totalLength=0n;
  for(const [id,m] of [['A',a],['B',b]]) {
    const length=roundLengthUp(m.valueMm,profile.lengthStepMm);
    if(length===null) {issue('NUMERIC_RANGE','dimensions.'+id,'Округлённая виртуальная длина вне безопасного численного диапазона.',true); return finish();}
    const strips=[];
    for(let i=0;i<count;i++) {
      const start=i*profile.workingWidthMm,end=Math.min((i+1)*profile.workingWidthMm,L.valueMm);
      strips.push({id:id+'-'+String(i+1).padStart(2,'0'),slopeId:id,sequence:i+1,startMm:start,endMm:end,
        coverageWidthMm:end-start,nominalGrossWidthMm:profile.grossWidthMm,nominalWorkingWidthMm:profile.workingWidthMm,
        trueLengthMm:m.valueMm,roundedLengthMm:length,edgeCutAllowed:false});
      totalLength+=BigInt(length);
    }
    slopes.push({id,trueLengthMm:m.valueMm,spanMm:L.valueMm,strips});
  }
  const grossNumerator=totalLength*BigInt(profile.grossWidthMm);
  if(totalLength>BigInt(Number.MAX_SAFE_INTEGER) || grossNumerator>BigInt(Number.MAX_SAFE_INTEGER)) {
    issue('NUMERIC_RANGE','summary','Суммарные виртуальные величины вне безопасного численного диапазона.',true); return finish();
  }
  const summary={surfaceAreaM2:core.totalSurfaceAreaM2,surfaceAreaNumericBoundsM2:core.numericBounds.totalSurfaceAreaM2,
    stripCountPerSlope:count,totalStrips:count*2,runningLengthM:Number(totalLength)/1000,nominalGrossAreaM2:Number(grossNumerator)/1e6};
  // Independent snapshot checks: contiguous coverage, exact integer lengths,
  // positive final width, upward rounding and agreement with aggregate integers.
  let verifiedLength=0n;
  for(const slope of slopes) {
    let end=0;
    for(const strip of slope.strips) {
      if(strip.startMm!==end || !(strip.coverageWidthMm>0) || strip.coverageWidthMm>profile.workingWidthMm
        || strip.roundedLengthMm<strip.trueLengthMm || strip.roundedLengthMm%profile.lengthStepMm!==0
        || strip.roundedLengthMm-profile.lengthStepMm>=strip.trueLengthMm)
        issue('SNAPSHOT_INVARIANT_FAILED','slopes.'+slope.id,'Внутренняя проверка виртуальных полос не пройдена.',true);
      end=strip.endMm; verifiedLength+=BigInt(strip.roundedLengthMm);
    }
    if(end!==L.valueMm) issue('SNAPSHOT_INVARIANT_FAILED','slopes.'+slope.id,'Виртуальная ширина не покрыта.',true);
  }
  if(verifiedLength!==totalLength) issue('SNAPSHOT_INVARIANT_FAILED','summary','Виртуальный метраж не согласован.',true);
  return finish(summary,slopes,uncertainty);
}
