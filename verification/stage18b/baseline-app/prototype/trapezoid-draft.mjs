// One contained-top trapezoid, in surface coordinates. Preliminary geometry only.
// Public POC03 stripMaximum/trapezoid are reused without changing their contracts.
// Integer millimetres (0..1,000,000); exact rational intersections/ledger, no epsilon.
import {stripMaximum, trapezoid, analyzeFace} from '../poc/geometry.mjs';
import {isPhysicalDTO, freezeSnapshot} from '../poc/physical-sheet-validator.mjs';

export const trapezoidDefaults=Object.freeze({bottomMm:'6000',topMm:'4500',offsetMm:'500',heightMm:'4000',
  profile:'CUSTOM',grossWidthMm:'1150',workingWidthMm:'1100',minMm:'',maxMm:'',stepMm:''});
export class TrapezoidInputError extends Error {
  constructor(message,field,status='INVALID'){super(message);this.field=field;this.status=status;}
}
const labels={bottomMm:'Нижнее основание',topMm:'Верхнее основание',offsetMm:'Смещение верхнего левого угла',heightMm:'Высота по поверхности',
  grossWidthMm:'Полная ширина',workingWidthMm:'Рабочая ширина',minMm:'Минимальная длина',maxMm:'Максимальная длина',stepMm:'Шаг длины'};
const gcd=(a,b)=>{a=a<0n?-a:a;while(b)[a,b]=[b,a%b];return a;};
function q(n,d=1n){const g=gcd(n,d);return {n:n/g,d:d/g};}
const Q=n=>q(BigInt(n)),add=(a,b)=>q(a.n*b.d+b.n*a.d,a.d*b.d),sub=(a,b)=>q(a.n*b.d-b.n*a.d,a.d*b.d),
  mul=(a,b)=>q(a.n*b.n,a.d*b.d),div=(a,b)=>q(a.n*b.d,a.d*b.n),num=a=>Number(a.n)/Number(a.d),
  cmp=(a,b)=>a.n*b.d-b.n*a.d, dto=a=>({n:String(a.n),d:String(a.d)}),ceil=a=>(a.n+a.d-1n)/a.d;
function polygonArea(p){let a=Q(0);for(let i=0;i<p.length;i++){const b=p[(i+1)%p.length];a=add(a,sub(mul(p[i][0],b[1]),mul(b[0],p[i][1])));}return q(a.n<0n?-a.n:a.n,a.d*2n);}
const same=(a,b)=>cmp(a[0],b[0])===0n&&cmp(a[1],b[1])===0n;
const clean=p=>{const out=p.filter((a,i)=>i===0||!same(a,p[i-1]));if(out.length>1&&same(out[0],out.at(-1)))out.pop();return out;};

export function calculateTrapezoidDraft(raw){
  if(!isPhysicalDTO(raw)||!raw||Array.isArray(raw)||Object.keys(raw).sort().join()!==Object.keys(trapezoidDefaults).sort().join())
    throw new TrapezoidInputError('Повреждённый ввод. Верните начальные значения.');
  if(!['CUSTOM','MP20'].includes(raw.profile))throw new TrapezoidInputError('Неизвестный профиль.','profile');
  const v={};for(const key of Object.keys(labels)){
    const s=raw[key],optional=['minMm','maxMm','stepMm'].includes(key);
    if(optional&&s===''){v[key]=null;continue;}
    if(typeof s!=='string'||!/^\d{1,7}$/.test(s.trim())||Number(s)>1000000||Number(s)<(key==='offsetMm'?0:1))
      throw new TrapezoidInputError(labels[key]+': введите целые миллиметры '+(key==='offsetMm'?'0':'1')+'–1 000 000.',key,
        ['bottomMm','topMm','offsetMm','heightMm'].includes(key)&&typeof s==='string'&&s.trim()?'UNSUPPORTED':'INVALID');
    v[key]=Number(s);
  }
  const {bottomMm:B,topMm:T,offsetMm:X,heightMm:H,grossWidthMm:G,workingWidthMm:W,minMm:min,maxMm:max,stepMm:step}=v;
  if(T>B||X+T>B)throw new TrapezoidInputError('UNSUPPORTED: верхнее основание должно полностью находиться в пределах нижнего.','offsetMm','UNSUPPORTED');
  if(W>G)throw new TrapezoidInputError('Рабочая ширина больше полной.','workingWidthMm');
  if(min!==null&&max!==null&&min>max)throw new TrapezoidInputError('Минимальная длина больше максимальной.','minMm');
  if(raw.profile==='MP20'&&(G!==1150||W!==1100))throw new TrapezoidInputError('Номинальные ширины МП-20-R: 1150 / 1100 мм.','profile');
  const count=B<=G?1:1+Math.ceil((B-G)/W);
  if(count>512)throw new TrapezoidInputError('Больше 512 листов: предел локального экрана.','bottomMm');
  const polygon=[[0,0],[B,0],[X+T,H],[X,H]],geometry=T===B?analyzeFace(polygon.map(([x,y])=>[x,y,0])):trapezoid(polygon);
  if(geometry.geometryStatus!=='GEOMETRY_VALID')throw new TrapezoidInputError('Геометрия ядра: '+geometry.diagnostic,undefined,'UNSUPPORTED');

  // Specialized upper envelope, not a new polygon clipper. All x are integers.
  const height=x=>x<0||x>B?Q(0):x<X?div(Q(H*x),Q(X)):x>X+T?div(Q(H*(B-x)),Q(B-X-T)):Q(H);
  const chain=(a,b)=>[...new Set([a,...[X,X+T,B].filter(x=>x>a&&x<b),b])]
    .flatMap(x=>x===B&&b>B?[[Q(x),height(x)],[Q(x),Q(0)]]:[[Q(x),height(x)]]);
  const contour=(a,b)=>clean([[Q(a),Q(0)],[Q(b),Q(0)],...chain(a,b).reverse()]);
  const numeric=p=>p.map(pt=>pt.map(num)),exact=p=>p.map(pt=>pt.map(dto));
  let gross=Q(0),retained=Q(0),lap=Q(0),cut=Q(0),rounding=Q(0),running=Q(0),newCover=Q(0),right=0;
  const schedule=[],sheets=[],diagnostics=[];
  for(let i=0;i<count;i++){
    const a=i*W,b=Math.min(a+G,B),kept=contour(a,b),top=chain(a,b),area=polygonArea(kept);
    const required=top.map(p=>p[1]).reduce((a,b)=>cmp(a,b)>0n?a:b),core=stripMaximum(polygon,[a,a+G]);
    const bounds=core.numericBounds?.maximumRequiredVmm;
    if(core.geometryStatus!=='GEOMETRY_VALID'||!bounds||num(required)<bounds[0]||num(required)>bounds[1])
      throw Error('Protected core strip maximum disagrees with the specialized contour');
    let length=required;if(min!==null&&cmp(length,Q(min))<0n)length=Q(min);
    if(step!==null)length=Q(ceil(div(length,Q(step)))*BigInt(step));
    if(cmp(length,required)<0n)throw Error('Blank too short');
    const exceedsMax=max!==null&&cmp(length,Q(max))>0n,id='F1-'+String(i+1).padStart(2,'0');
    if(exceedsMax)diagnostics.push({code:'MAX_LENGTH_EXCEEDED',message:id+': условная длина '+num(length)+' мм превышает max '+max+' мм. Это только математическая потребность, цельный лист недопустим.'});
    const overlaps=i?[contour(a,Math.min(b,right))]:[],lapArea=overlaps.reduce((s,p)=>add(s,polygonArea(p)),Q(0));
    if(a>right)throw Error('Coverage gap');
    newCover=add(newCover,polygonArea(contour(right,b)));right=b;
    const cuts=[];
    for(let j=1;j<top.length;j++){
      const p=top[j-1],r=top[j];
      if(cmp(p[1],r[1])!==0n)cuts.push({edge:'DIAGONAL',x1:num(p[0]),y1:num(p[1]),x2:num(r[0]),y2:num(r[1])});
      else if(cmp(p[1],length)<0n)cuts.push({edge:'TOP',x1:num(p[0]),y1:num(p[1]),x2:num(r[0]),y2:num(r[1])});
    }
    if(b<a+G&&height(b).n>0n)cuts.push({edge:'RIGHT',x1:b,y1:0,x2:b,y2:num(height(b))});
    const removed=[];
    // The shape above the envelope, only below the required maximum; full-width
    // length-rounding strip sits ABOVE it, so these regions never overlap.
    const removedShape=clean([[Q(a),required],[Q(a+G),required],...chain(a,a+G).reverse()]);
    const cutArea=sub(mul(Q(G),required),area),roundArea=mul(Q(G),sub(length,required));
    if(cutArea.n<0n||roundArea.n<0n||cmp(polygonArea(removedShape),cutArea)!==0n)throw Error('Cut area mismatch');
    if(cutArea.n)removed.push(numeric(removedShape));
    if(roundArea.n)removed.push(numeric([[Q(a),required],[Q(a+G),required],[Q(a+G),length],[Q(a),length]]));
    const row={id,faceId:'F1',sequence:i+1,origin:{u:a,v:0},widthMm:G,requiredLengthMm:num(required),lengthMm:num(length),
      requiredLengthExact:dto(required),lengthExact:dto(length),conditionalLength:min!==null||step!==null,exceedsMax,cuts,
      cut_contour:numeric(kept),cutContourExact:exact(kept),retainedAreaMm2:num(area),lapAreaMm2:num(lapArea),cutAreaMm2:num(cutArea),roundingAreaMm2:num(roundArea)};
    schedule.push(row);sheets.push({...row,blank:{x:a,y:0,width:G,height:num(length)},keptPolygon:numeric(kept),
      overlapPolygons:overlaps.map(numeric),removedPolygons:removed,label:{x:(a+b)/2,y:num(required)*.3}});
    gross=add(gross,mul(Q(G),length));running=add(running,length);retained=add(retained,area);lap=add(lap,lapArea);cut=add(cut,cutArea);rounding=add(rounding,roundArea);
  }
  const cover=q(BigInt(B+T)*BigInt(H),2n);
  if(right!==B||cmp(newCover,cover)!==0n||cmp(retained,add(cover,lap))!==0n||cmp(gross,add(add(cover,lap),add(cut,rounding)))!==0n)
    throw Error('Exact coverage/material balance failed');
  const groups=[];for(const row of schedule){const key=row.lengthExact.n+'/'+row.lengthExact.d;let g=groups.find(g=>g.key===key);if(!g){g={key,lengthMm:row.lengthMm,count:0,ids:[]};groups.push(g);}g.count++;g.ids.push(row.id);}
  return freezeSnapshot({kind:'TRAPEZOID_DRAFT',status:'DRAFT',factoryStatus:diagnostics.length?'EXPLICIT_LENGTH_RULES_FAILED':'UNVERIFIED_PROFILE',
    geometryStatus:'TRAPEZOID_COVERAGE_CHECKED',orderExportAllowed:false,offcutReuseAllowed:false,input:structuredClone(raw),schedule,groups,diagnostics,
    source:raw.profile==='MP20'?'МП-20-R: номинальные ширины 1150/1100 мм, PRODUCT_CARD; exact SKU и монтаж не подтверждены.':'Пользовательские ширины; изготовитель и монтаж не подтверждены.',
    lengthRules:step!==null?'Явная сетка k × '+step+' мм от 0; min/max ограничивают выбор.':'Сетка не задана: математическая длина'+(min!==null?' с явно заданным минимумом.':', заводская доступность неизвестна.'),
    drawings:[{faceId:'F1',cover:{x:0,y:0,width:B,height:H},coverPolygon:polygon,sheets}],
    faces:[{faceId:'F1',count,requiredLengthMm:H,lengthMm:Math.max(...schedule.map(s=>s.lengthMm)),exceedsMax:diagnostics.length>0}],
    validation:{coverageProven:true,materialBalanceProven:true,exactCoverAreaMm2:dto(cover),exactLapAreaMm2:dto(lap),exactCutAreaMm2:dto(cut),exactGrossAreaMm2:dto(gross),exactRoundingAreaMm2:dto(rounding)},
    metrics:{blankCount:count,runningLengthMm:num(running),roofAreaMm2:num(cover),coverAreaMm2:num(cover),grossAreaMm2:num(gross),
      retainedAreaMm2:num(retained),lapAreaMm2:num(lap),geometricCutAreaMm2:num(cut),roundingAreaMm2:num(rounding),removedAreaMm2:num(add(cut,rounding))}});
}
export function createTrapezoidSession(){let raw={...trapezoidDefaults},result=null;
  return Object.freeze({get result(){return result;},update(next){result=null;raw=isPhysicalDTO(next)?structuredClone(next):null;},calculate(){result=null;result=calculateTrapezoidDraft(raw);return result;}});
}
