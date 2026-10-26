// Explicit SYNTHETIC metal-tile rules. No manufacturer, order or installation
// approval is inferred from a module pitch, a successful length search or YES.
import {isPhysicalDTO, freezeSnapshot} from '../poc/physical-sheet-validator.mjs';

export const metalProfileDefaults=freezeSnapshot({grossWidthMm:'1150',workingWidthMm:'1100',
  modulePitchMm:'350',modulePhaseMm:'50',minMm:'',maxMm:'',orderLengthStepMm:'',orderLengthOriginMm:'',
  lowerEndPhaseMm:'',upperEndPhaseMm:'',allowLowerTrim:'UNKNOWN',allowUpperTrim:'UNKNOWN',
  installationDirection:'UNKNOWN',forbiddenIntervals:[]});
export class MetalProfileInputError extends Error {
  constructor(message,field,status='INVALID'){super(message);this.name='MetalProfileInputError';this.field=field;this.status=status;}
}
const fail=(message,field,status)=>{throw new MetalProfileInputError(message,field,status);};
const keys=(v,ks)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Reflect.ownKeys(v).every(k=>typeof k==='string')&&Reflect.ownKeys(v).sort().join()===ks.slice().sort().join();
const numericFields=['grossWidthMm','workingWidthMm','modulePitchMm','modulePhaseMm','minMm','maxMm',
  'orderLengthStepMm','orderLengthOriginMm','lowerEndPhaseMm','upperEndPhaseMm'];
const zeroFields=['modulePhaseMm','orderLengthOriginMm','lowerEndPhaseMm','upperEndPhaseMm'];
const intervalKeys=['fromMm','toMm','includeFrom','includeTo'];
function integer(s,key,optional=false,zero=false){
  if(optional&&s==='')return null;
  if(typeof s!=='string'||!/^\d{1,6}$/.test(s.trim())||Number(s)<(zero?0:1)||Number(s)>100000)
    fail(key+': нужны целые миллиметры от '+(zero?'0':'1')+' до 100 000.',key);
  return Number(s);
}
export function normalizeMetalProfile(raw){
  if(!isPhysicalDTO(raw)||!keys(raw,Object.keys(metalProfileDefaults)))fail('Нужен полный JSON-профиль металлочерепицы без неизвестных полей.');
  const out={};for(const k of numericFields)out[k]=integer(raw[k],k,!['grossWidthMm','workingWidthMm'].includes(k),zeroFields.includes(k));
  for(const k of ['allowLowerTrim','allowUpperTrim']){
    if(!['UNKNOWN','YES','NO'].includes(raw[k]))fail(k+': выберите UNKNOWN, YES или NO.',k);out[k]=raw[k];
  }
  if(!['UNKNOWN','LEFT_TO_RIGHT','RIGHT_TO_LEFT'].includes(raw.installationDirection))fail('Неизвестное направление монтажа.','installationDirection');
  out.installationDirection=raw.installationDirection;
  if(out.workingWidthMm>out.grossWidthMm)fail('Рабочая ширина больше полной.','workingWidthMm');
  if(out.minMm!==null&&out.maxMm!==null&&out.minMm>out.maxMm)fail('Минимальная длина больше максимальной.','minMm');
  for(const k of ['modulePhaseMm','lowerEndPhaseMm','upperEndPhaseMm'])
    if(out.modulePitchMm!==null&&out[k]!==null&&out[k]>=out.modulePitchMm)fail(k+': фаза должна быть меньше шага модуля.',k);
  if(!Array.isArray(raw.forbiddenIntervals)||raw.forbiddenIntervals.length>128)fail('Нужно не более 128 запрещённых интервалов.','forbiddenIntervals');
  out.forbiddenIntervals=raw.forbiddenIntervals.map((v,i)=>{
    const field='forbiddenIntervals.'+i;
    if(!keys(v,intervalKeys)||typeof v.includeFrom!=='boolean'||typeof v.includeTo!=='boolean')fail('Интервал требует две границы и явные boolean включённости.',field);
    const fromMm=integer(v.fromMm,field+'.fromMm',false,true),toMm=integer(v.toMm,field+'.toMm',false,true);
    if(fromMm>toMm||fromMm===toMm&&!(v.includeFrom&&v.includeTo))fail('Интервал должен быть непустым, границы по возрастанию.',field);
    return {fromMm,toMm,includeFrom:v.includeFrom,includeTo:v.includeTo};
  });
  return freezeSnapshot(out);
}
// The public normalized DTO survives JSON round-trip, but is revalidated before
// computation; accepting an arbitrary object must not bypass raw validation.
function checkedProfile(v){
  if(!isPhysicalDTO(v)||!keys(v,Object.keys(metalProfileDefaults)))fail('Повреждён нормализованный профиль.');
  const raw={...v};for(const k of numericFields){
    if(v[k]!==null&&(!Number.isSafeInteger(v[k])||v[k]<0||v[k]>100000))fail('Повреждён числовой параметр.',k);
    raw[k]=v[k]===null?'':String(v[k]);
  }
  if(!Array.isArray(v.forbiddenIntervals))fail('Повреждены запрещённые интервалы.','forbiddenIntervals');
  raw.forbiddenIntervals=v.forbiddenIntervals.map((x,i)=>{
    if(!keys(x,intervalKeys)||!Number.isSafeInteger(x.fromMm)||!Number.isSafeInteger(x.toMm))fail('Повреждён запрещённый интервал.','forbiddenIntervals.'+i);
    return {...x,fromMm:String(x.fromMm),toMm:String(x.toMm)};
  });
  return normalizeMetalProfile(raw);
}
const mod=(a,m)=>((a%m)+m)%m;
function parseSquare(v){
  if(!isPhysicalDTO(v)||!keys(v,['n','d'])||typeof v.n!=='string'||typeof v.d!=='string'||
    !/^\d{1,160}$/.test(v.n)||!/^\d{1,160}$/.test(v.d)||BigInt(v.n)<=0n||BigInt(v.d)<=0n)
    fail('Нужен положительный точный квадрат геометрической длины.','requiredLengthSquaredMm2');
  const n=BigInt(v.n),d=BigInt(v.d),number=Number(n)/Number(d);
  if(!Number.isFinite(number)||number>1e12)fail('Длина вне численного домена DRAFT.','requiredLengthSquaredMm2','UNSUPPORTED');
  return {n,d,number};
}
const gcd=(a,b)=>{while(b)[a,b]=[b,a%b];return a;};
function inverse(a,m){let [r,s,t,u]=[a,m,1n,0n];while(s){const q=r/s;[r,s,t,u]=[s,r-q*s,u,t-q*u];}return mod(t,m);}
// Combine the independent order lattice and a preserved upper-end phase.
function combine(a,b){
  if(!a)return b;if(!b)return a;
  const g=gcd(a.step,b.step),diff=b.origin-a.origin;if(diff%g)return null;
  const m=b.step/g,k=m===1n?0n:mod(diff/g*inverse(a.step/g,m),m),step=a.step*m;
  return {origin:mod(a.origin+a.step*k,step),step};
}
function unionIntervals(intervals){
  const sorted=intervals.map(x=>({...x})).sort((a,b)=>a.fromMm-b.fromMm||Number(b.includeFrom)-Number(a.includeFrom));
  const out=[];for(const x of sorted){const last=out.at(-1);
    if(!last||x.fromMm>last.toMm||x.fromMm===last.toMm&&!last.includeTo&&!x.includeFrom){out.push(x);continue;}
    if(x.toMm>last.toMm){last.toMm=x.toMm;last.includeTo=x.includeTo;}
    else if(x.toMm===last.toMm)last.includeTo=last.includeTo||x.includeTo;
  }return out;
}

/** End phases are coordinates modulo pitch of an UNCUT end: (edgeY-phase)%P.
 * Eave edgeY=0 for every blank; upper edgeY=length. Explicit YES permits that
 * end to be cut at a different phase. NO/UNKNOWN never invent that permission.
 * A datum defines the full positive lattice origin+k*step, k in Z.
 */
export function chooseMetalLength(requiredLengthSquared,normalized){
  const p=checkedProfile(normalized),sq=parseSquare(requiredLengthSquared),required=Math.sqrt(sq.number),warnings=[];
  const result=(lengthMm,rulesPassed,reason,conditionalLength=false)=>freezeSnapshot({lengthMm,requiredLengthMm:required,rulesPassed,
    conditionalLength,reason,code:rulesPassed?'EXPLICIT_RULES_SATISFIED':'EXPLICIT_LENGTH_RULES_FAILED',
    profileStatus:'UNVERIFIED_PROFILE',phaseAnchor:'EAVE',warnings});
  const failed=reason=>result(required,false,reason);
  warnings.push('Синтетический профиль: производственная допустимость и монтаж не подтверждены.');
  if(p.installationDirection==='UNKNOWN')warnings.push('Направление монтажа неизвестно.');
  for(const end of ['Lower','Upper']){
    if(p['allow'+end+'Trim']==='UNKNOWN')warnings.push((end==='Lower'?'Нижняя':'Верхняя')+' подрезка не подтверждена.');
    if(p[end.toLowerCase()+'EndPhaseMm']===null)warnings.push((end==='Lower'?'Нижнее':'Верхнее')+' заводское окончание неизвестно.');
  }
  const hasPhase=p.modulePitchMm!==null&&p.modulePhaseMm!==null;
  if(!hasPhase)warnings.push('Положение модульных линий неизвестно: нужны шаг и фаза.');
  for(const end of ['lower','upper'])if(p[end+'EndPhaseMm']!==null&&p['allow'+(end==='lower'?'Lower':'Upper')+'Trim']!=='YES'&&!hasPhase)
    return failed('Явное '+(end==='lower'?'нижнее':'верхнее')+' окончание нельзя проверить без шага и фазы модуля.');
  if(p.lowerEndPhaseMm!==null&&hasPhase&&mod(-p.modulePhaseMm,p.modulePitchMm)!==p.lowerEndPhaseMm){
    if(p.allowLowerTrim!=='YES')return failed('Нижнее окончание несовместимо с фазой у карниза; разрешение нижней подрезки не задано.');
    warnings.push('Нижнее окончание отличается от нетронутого: явно разрешена нижняя подрезка.');
  }
  let lattice=null;
  if(p.orderLengthStepMm!==null&&p.orderLengthOriginMm!==null)
    lattice={origin:BigInt(p.orderLengthOriginMm%p.orderLengthStepMm),step:BigInt(p.orderLengthStepMm)};
  else warnings.push(p.orderLengthStepMm!==null?'Начало сетки неизвестно: шаг сетки не применён.':'Сетка заказных длин неизвестна: длина остаётся условной геометрической.');
  const upper=p.upperEndPhaseMm!==null&&p.allowUpperTrim!=='YES'?{origin:BigInt((p.modulePhaseMm+p.upperEndPhaseMm)%p.modulePitchMm),step:BigInt(p.modulePitchMm)}:null;
  if(lattice&&upper){const joined=combine(lattice,upper);if(!joined)return failed('Сетка заказных длин несовместима с фазой верхнего окончания.');lattice=joined;}
  else if(upper)lattice=upper;
  if(p.upperEndPhaseMm!==null&&p.allowUpperTrim==='YES')warnings.push('Верхняя подрезка явно разрешена: фаза нетронутого верхнего конца не ограничивает длину.');
  const intervals=unionIntervals(p.forbiddenIntervals);
  // Compare an exact integer candidate, or the exact radical, to integer bounds.
  let candidate=p.minMm!==null&&BigInt(p.minMm)**2n*sq.d>=sq.n?BigInt(p.minMm):null;
  const compare=b=>candidate===null?(sq.n-BigInt(b)**2n*sq.d):candidate-BigInt(b);
  const overMax=()=>p.maxMm!==null&&compare(p.maxMm)>0n;
  if(overMax())return failed('Геометрическая потребность или явный минимум превышает max.');
  if(lattice){
    const enough=k=>{const x=lattice.origin+k*lattice.step;return x>0n&&x*x*sq.d>=sq.n&&(p.minMm===null||x>=BigInt(p.minMm));};
    let lo=0n,hi=1n;while(!enough(hi))hi*=2n;
    while(lo<hi){const mid=(lo+hi)/2n;if(enough(mid))hi=mid;else lo=mid+1n;}candidate=lattice.origin+lo*lattice.step;
  }
  for(const x of intervals){
    const lo=compare(x.fromMm),hi=compare(x.toMm),inside=(lo>0n||lo===0n&&x.includeFrom)&&(hi<0n||hi===0n&&x.includeTo);
    if(!inside)continue;
    if(lattice){
      const bound=BigInt(x.toMm),delta=bound-lattice.origin;
      let k=delta<0n?0n:delta/lattice.step;
      if(lattice.origin+k*lattice.step<bound||x.includeTo&&lattice.origin+k*lattice.step===bound)k++;
      candidate=lattice.origin+k*lattice.step;
    }else if(!x.includeTo)candidate=BigInt(x.toMm);
    else return failed(p.maxMm!==null&&x.toMm>=p.maxMm?'Нет допустимой длины до max: запрещённый интервал включает границу.':'В непрерывной модели после включённой запрещённой границы нет наименьшей допустимой длины. Задайте явную сетку.');
  }
  if(overMax())return failed('После применения сетки/интервалов нет допустимой длины до max.');
  const length=candidate===null?required:Number(candidate);
  if(!Number.isSafeInteger(length)&&candidate!==null)return failed('Допустимая длина вне безопасного численного домена.');
  return result(length,true,candidate===null?'Геометрический минимум; неизвестные заводские правила не применены.':'Минимальная длина, удовлетворяющая только явно заданным ограничениям.',candidate!==null);
}

export function moduleLines(lengthMm,normalized){
  const p=checkedProfile(normalized);
  if(typeof lengthMm!=='number'||!Number.isFinite(lengthMm)||lengthMm<=0||lengthMm>1e6)fail('Недопустимая длина для модульных линий.','lengthMm');
  if(p.modulePitchMm===null||p.modulePhaseMm===null)return [];
  const count=lengthMm<p.modulePhaseMm?0:Math.floor((lengthMm-p.modulePhaseMm)/p.modulePitchMm)+1;
  if(count>2048)fail('Больше 2048 модульных линий на лист: увеличьте шаг модуля.','modulePitchMm','UNSUPPORTED');
  return Array.from({length:count},(_,i)=>p.modulePhaseMm+i*p.modulePitchMm);
}
