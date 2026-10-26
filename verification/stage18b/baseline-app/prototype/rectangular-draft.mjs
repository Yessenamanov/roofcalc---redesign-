// Local preliminary geometry, NOT a factory or installation validator.
// Two rectangles share an eave/ridge length; each has an independent surface length.
// Millimetres: plain decimals, up to 6 fractional digits, 0.001..1,000,000.
// BigInt millionths of a millimetre keep thresholds and grid rounding exact.
// Grid: k*step from ZERO, constrained by min/max. No implicit factory defaults.
// Reuses the POC06 display DTO (cover/blank/kept/overlaps/removed/cuts), not its ring.
import {isPhysicalDTO, freezeSnapshot} from '../poc/physical-sheet-validator.mjs';

export const draftDefaults=Object.freeze({widthMm:'12000',slope1Mm:'5000',slope2Mm:'5830.952',
  profile:'CUSTOM',grossWidthMm:'1150',workingWidthMm:'1100',eaveMm:'0',ridgeMm:'0',
  minMm:'',maxMm:'',stepMm:''});
export class DraftInputError extends Error {constructor(message,field){super(message);this.field=field;}}
const U=1000000n, ceil=(a,b)=>(a+b-1n)/b, mm=x=>Number(x)/1e6, area=x=>Number(x)/1e12;
const labels={widthMm:'Общий карниз',slope1Mm:'Истинная длина ската F1',slope2Mm:'Истинная длина ската F2',
  grossWidthMm:'Полная ширина',workingWidthMm:'Рабочая ширина',eaveMm:'Карнизный выпуск',ridgeMm:'Отступ от конька',
  minMm:'Минимальная длина',maxMm:'Максимальная длина',stepMm:'Шаг длины'};
function parse(raw,key,optional=false,zero=false){
  const s=raw[key];
  if(optional&&s==='')return null;
  if(typeof s!=='string'||!s.trim())throw new DraftInputError('Укажите: '+labels[key]+' (мм).',key);
  if(!/^\d{1,7}([.,]\d{1,6})?$/.test(s.trim()))throw new DraftInputError(labels[key]+': введите число мм, до 6 знаков после запятой.',key);
  const [whole,fraction='']=s.trim().replace(',','.').split('.'),v=BigInt(whole)*U+BigInt(fraction.padEnd(6,'0'));
  if(v>(1000000n*U)||v<(zero?0n:1000n))throw new DraftInputError(labels[key]+': допустимо '+(zero?'0':'0,001')+'–1 000 000 мм.',key);
  return v;
}
export function calculateRectangularDraft(raw,{trimAllowanceMm='0'}={}){
  if(!isPhysicalDTO(raw)||!raw||Array.isArray(raw)||Object.keys(raw).sort().join()!==Object.keys(draftDefaults).sort().join())
    throw new DraftInputError('Повреждённый ввод параметров. Верните начальные значения.');
  if(!['CUSTOM','MP20'].includes(raw.profile))throw new DraftInputError('Неизвестный профиль.','profile');
  const v={};for(const key of Object.keys(labels))v[key]=parse(raw,key,['minMm','maxMm','stepMm'].includes(key),['eaveMm','ridgeMm'].includes(key));
  // Explicit blank allowance. Required cover and retained footprint stay unchanged.
  const allowance=parse({eaveMm:trimAllowanceMm},'eaveMm',false,true);
  if(raw.profile==='MP20'&&(v.grossWidthMm!==1150n*U||v.workingWidthMm!==1100n*U))
    throw new DraftInputError('Номинальные ширины МП-20×1100-R: 1150 / 1100 мм. Для иных ширин выберите пользовательский профиль.','profile');
  const {widthMm:E,grossWidthMm:G,workingWidthMm:W,minMm:min,maxMm:max,stepMm:step}=v;
  if(W>G)throw new DraftInputError('Рабочая ширина не может быть больше полной.','workingWidthMm');
  if(min&&max&&min>max)throw new DraftInputError('Минимальная длина больше максимальной.','minMm');
  const count=E<=G?1n:1n+ceil(E-G,W);
  if(count>512n)throw new DraftInputError('Больше 512 листов на скат: предел локального экрана. Уточните карниз и ширины.','widthMm');
  const schedule=[],drawings=[],faces=[],diagnostics=[];
  let roof=0n,cover=0n,gross=0n,lap=0n,side=0n,rounding=0n,running=0n;
  for(const [f,key] of ['slope1Mm','slope2Mm'].entries()){
    const faceId='F'+(f+1),required=v[key]+v.eaveMm-v.ridgeMm;
    if(v.ridgeMm>=v[key])throw new DraftInputError('Отступ от конька должен быть меньше истинной длины '+faceId+'.','ridgeMm');
    let length=required+allowance;if(min&&length<min)length=min;if(step)length=ceil(length,step)*step;
    const exceedsMax=!!max&&length>max;
    if(exceedsMax)diagnostics.push({code:'MAX_LENGTH_EXCEEDED',message:faceId+': требуется '+mm(required)+' мм, условная длина '+mm(length)+' мм превышает max '+mm(max)+' мм. Цельный лист по этим правилам недопустим.'});
    const sheets=[];
    for(let i=0n;i<count;i++){
      const x=i*W,keptW=G<E-x?G:E-x,overlap=i===0n?0n:G-W,id=faceId+'-'+String(i+1n).padStart(2,'0');
      const box=(x,y,w,h)=>({x:mm(x),y:mm(y),width:mm(w),height:mm(h)});
      const cuts=[],removed=[];
      if(keptW<G){cuts.push({edge:'RIGHT',x1:mm(E),x2:mm(E),y1:0,y2:mm(required)});removed.push(box(E,0,G-keptW,required));}
      if(length>required){cuts.push({edge:'TOP',x1:mm(x),x2:mm(x+G),y1:mm(required),y2:mm(required)});removed.push(box(x,required,G,length-required));}
      const row={id,faceId,sequence:Number(i+1n),origin:{u:mm(x),v:0},widthMm:mm(G),requiredLengthMm:mm(required),
        lengthMm:mm(length),conditionalLength:!!step||!!min,exceedsMax,cuts};
      schedule.push(row);sheets.push({...row,blank:box(x,0,G,length),kept:box(x,0,keptW,required),
        overlaps:overlap?[box(x,0,overlap,required)]:[],removed,cuts});
      gross+=G*length;running+=length;lap+=overlap*required;side+=(G-keptW)*required;rounding+=G*(length-required);
    }
    roof+=E*v[key];cover+=E*required;
    faces.push({faceId,count:Number(count),surfaceLengthMm:mm(v[key]),requiredLengthMm:mm(required),lengthMm:mm(length),exceedsMax,
      roofAreaMm2:area(E*v[key]),coverAreaMm2:area(E*required),runningLengthMm:mm(count*length)});
    drawings.push({faceId,cover:{x:0,y:0,width:mm(E),height:mm(required)},sheets});
  }
  // Exact material ledger; rounding is the full-width top strip, side cut below it.
  if(gross!==cover+lap+side+rounding)throw Error('Internal material balance mismatch');
  const groups=[];for(const row of schedule){let g=groups.find(g=>g.lengthMm===row.lengthMm);if(!g){g={lengthMm:row.lengthMm,count:0,ids:[]};groups.push(g);}g.count++;g.ids.push(row.id);}
  return freezeSnapshot({kind:'RECTANGULAR_DRAFT',status:'DRAFT',orderExportAllowed:false,
    geometryStatus:'RECTANGULAR_COVERAGE_CHECKED',factoryStatus:diagnostics.length?'EXPLICIT_LENGTH_RULES_FAILED':'UNVERIFIED_PROFILE',
    input:structuredClone(raw),faces,schedule,drawings,groups,diagnostics,
    source:raw.profile==='MP20'?'PROJECT_CONTEXT.md v3.2 §6: PRODUCT_CARD, номинальные ширины 1150/1100; exact SKU не подтверждён.':'Пользовательские ширины; изготовитель и монтаж не подтверждены.',
    lengthRules:step?'Явная сетка k × '+mm(step)+' мм от 0; min/max ограничивают выбор.':'Сетка не задана: показана геометрическая длина'+(min?' с явно заданным минимумом.':', заводская доступность неизвестна.'),
    metrics:{blankCount:schedule.length,runningLengthMm:mm(running),roofAreaMm2:area(roof),coverAreaMm2:area(cover),grossAreaMm2:area(gross),
      lapAreaMm2:area(lap),sideCutAreaMm2:area(side),roundingAreaMm2:area(rounding),removedAreaMm2:area(side+rounding),retainedAreaMm2:area(cover+lap)}});
}
export function createDraftSession(){
  let raw={...draftDefaults},result=null;
  return Object.freeze({get result(){return result;},update(next){result=null;raw=isPhysicalDTO(next)?structuredClone(next):null;},
    calculate(){result=null;result=calculateRectangularDraft(raw);return result;}});
}
