// Transient S11/S12/S13/S20 stock ledger. The connected engine remains the layout authority.
import {freezeSnapshot,isPhysicalDTO} from '../poc/physical-sheet-validator.mjs';
import {templateInput} from '../poc/multi-slope-preview.mjs';
import {StockInputError} from './standard-sheet-draft.mjs';

const reject=(message,template='S11/S12')=>{throw new StockInputError(template+' · вся крыша: '+message,'supply-mode');};
const fail=message=>reject(message);
const gcd=(a,b)=>{a=a<0n?-a:a;while(b)[a,b]=[b,a%b];return a;};
function q(n,d=1n){if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return {n:n/g,d:d/g};}
const Q=x=>Number.isSafeInteger(x)?q(BigInt(x)):q(BigInt(x*2),2n),Z=Q(0);
const add=(a,b)=>q(a.n*b.d+b.n*a.d,a.d*b.d),sub=(a,b)=>q(a.n*b.d-b.n*a.d,a.d*b.d),
  mul=(a,b)=>q(a.n*b.n,a.d*b.d),div=(a,b)=>q(a.n*b.d,a.d*b.n),neg=a=>q(-a.n,a.d),
  cmp=(a,b)=>a.n*b.d-b.n*a.d,num=a=>Number(a.n)/Number(a.d),dto=a=>({n:String(a.n),d:String(a.d)});
function parse(a){if(!a||!/^\-?\d{1,60}$/.test(a.n)||!/^\d{1,60}$/.test(a.d)||BigInt(a.d)<=0n)fail('Повреждена точная координата.');return q(BigInt(a.n),BigInt(a.d));}
const same=(a,b)=>!cmp(a[0],b[0])&&!cmp(a[1],b[1]);
function clean(p){return p.filter((v,i)=>!same(v,p[(i+p.length-1)%p.length]));}
function area(p){let s=Z;for(let i=0;i<p.length;i++){const b=p[(i+1)%p.length];s=add(s,sub(mul(p[i][0],b[1]),mul(p[i][1],b[0])));}return div(s.n<0n?neg(s):s,Q(2));}
const cross=(a,b,p)=>sub(mul(sub(b[0],a[0]),sub(p[1],a[1])),mul(sub(b[1],a[1]),sub(p[0],a[0])));
function clip(p,value){
  const out=[];for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],da=value(a),db=value(b),ai=da.n>=0n,bi=db.n>=0n;
    if(ai)out.push(a);if(ai!==bi){const t=div(da,sub(da,db));out.push(a.map((v,j)=>add(v,mul(t,sub(b[j],v)))));}}
  const r=clean(out);return area(r).n?r:[];
}
const band=(p,a,b)=>clip(clip(p,v=>sub(v[0],Q(a))),v=>sub(Q(b),v[0]));
const rect=(w,y0,y1)=>[[Z,y0],[Q(w),y0],[Q(w),y1],[Z,y1]];
// Sequential half-plane difference: emitted pieces have disjoint interiors.
function difference(blank,kept){let rest=blank;const pieces=[];
  for(let i=0;i<kept.length;i++){const fn=p=>cross(kept[i],kept[(i+1)%kept.length],p),outside=clip(rest,p=>neg(fn(p)));
    if(outside.length)pieces.push(outside);rest=clip(rest,fn);}
  return pieces;
}
const approx=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=4096*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b));
const assertNear=(a,b)=>{if(!approx(a,b))fail('Контур или баланс расходится с исходным snapshot.');};
const pointsDTO=p=>p.map(v=>v.map(dto));
const surface=(p,scale)=>p.map(([x,y])=>[num(x),num(y)*scale]);
const numericArea=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0))/2;
const polygonNear=(a,b)=>a?.length===b.length&&a.every((p,i)=>p?.length===2&&p.every((v,j)=>approx(v,b[i][j])));
const cyclicNear=(a,b)=>a?.length===b.length&&b.some((_,i)=>polygonNear(a,[...b.slice(i),...b.slice(0,i)]));
const metricKeys=['blankCount','runningLengthMm','grossAreaMm2','roofAreaMm2','coverAreaMm2','retainedAreaMm2','sideLapAreaMm2','lapAreaMm2','sourceLengthOffcutAreaMm2','finishingLengthOffcutAreaMm2','geometricCutAreaMm2','removedAreaMm2'];
const empty=()=>Object.fromEntries(metricKeys.map(k=>[k,0]));

export function connectedStockSettings(settings){
  const fail=message=>reject(message,['S12','S13','S20'].includes(settings.roof?.template)?settings.roof.template:'S11');
  const zero=v=>typeof v==='string'&&v.length<=32&&/^0+(?:\.0+)?(?:e[+-]?\d{1,3})?$/i.test(v);
  const parts=settings.rows?.maxParts;
  if(settings.material!=='PROFILED_SHEET'||settings.metalProfile!==null||settings.rows?.endLapMm!==''||settings.rows?.metalJoint!=='UNKNOWN'||!['WHOLE','AUTO'].includes(settings.rows?.mode)||
    typeof parts!=='string'||!/^\d{1,6}(?:\.\d{1,6})?$/.test(parts)||!Number.isInteger(Number(parts))||Number(parts)<1||Number(parts)>8||
    Object.keys(settings.boundary?.faces??{}).sort().join()!==(settings.roof?.template==='S20'?'F1,F2,F3':'F1,F2,F3,F4')||Object.values(settings.boundary.faces).some(b=>Object.keys(b).sort().join()!=='eaveMm,ridgeMm'||!['eaveMm','ridgeMm'].every(k=>zero(b[k]))))
    fail('UNSUPPORTED: нужны профлист, цельные листы и нулевые свесы/отступы. Составные ряды и изменённый контур для S11/S12/S13 не поддержаны.');
}

export function withConnectedStandardSheets(base,{material='PROFILED_SHEET'}={}){
  const template=base?.input?.template,fail=message=>reject(message,['S11','S12','S13','S20'].includes(template)?template:'S11/S12');
  if(!isPhysicalDTO(base,0,{n:1000000})||base?.kind!=='CONNECTED_ROOF_DRAFT'||!['S11','S12','S13','S20'].includes(template)||material!=='PROFILED_SHEET'||base.material&&base.material!=='PROFILED_SHEET')
    fail('UNSUPPORTED: поддержаны только полные S11/S12/S13 и трёхскатная S20 профлиста.');
  if(base.supply||base.stage||base.requiredCover||base.survey||base.joints?.length||base.compoundRowsAllowed!==false||base.orderExportAllowed!==false||base.offcutReuseAllowed!==false||base.status!=='DRAFT')
    fail('UNSUPPORTED: нужен исходный connected snapshot без изменённого контура, стыков или повторной stock-обработки.');
  if(template==='S20'&&(base.coCutEnabled===true||base.sourceAllocation))fail('UNSUPPORTED: S20 использует отдельный исходник на каждую деталь, без co-cut.');
  const raw=base.input,G=Number(raw.grossWidthMm),W=Number(raw.workingWidthMm),params=Object.fromEntries(Object.entries(raw.params).map(([k,v])=>[k,Number(v)]));
  if(!Number.isSafeInteger(G)||!Number.isSafeInteger(W)||W<=0||G<W||G>2*W)fail('UNSUPPORTED: требуется 0 < W ≤ G ≤ 2W.');
  const expected=templateInput(template,params);
  const faceCount=expected.model?.faces?.length??0;
  if(JSON.stringify(expected)!==JSON.stringify(base.geometryInput)||base.drawings?.length!==faceCount||base.faces?.length!==faceCount||!base.validation?.sharedTopologyProven||!base.validation?.coverageProven||!base.validation?.materialBalanceProven)
    fail('Не подтверждены '+(template==='S20'?'три':'четыре')+' связанные грани, вершины и оси исходной '+template+'.');
  // Validate shared edge identities and kinds against the existing model, without a new roof calculation.
  const vertex=base.geometryInput.model.vertices,modelFaces=base.geometryInput.model.faces,edgeMap=new Map();
  if(template==='S20'&&(faceCount!==3||Object.keys(vertex).sort().join()!=='E0,E1,E2,E3,R0,R1'||base.edges?.filter(e=>e.kind==='RIDGE').length!==1||base.edges?.filter(e=>e.kind==='HIP').length!==2||base.edges?.filter(e=>e.kind==='EXTERIOR').length!==5))fail('Повреждена S20: нужны три ската, один конёк, две вальмы и пять внешних рёбер; фронтон не является F4.');
  if(template==='S13'&&(Object.keys(vertex).sort().join()!=='A,E0,E1,E2,E3'||modelFaces.some(f=>f.length!==3||!f.includes('A'))||base.edges?.filter(e=>e.kind==='HIP').length!==4||base.edges?.filter(e=>e.kind==='EXTERIOR').length!==4||base.edges?.some(e=>e.kind==='RIDGE')))fail('Повреждён шатёр: нужны четыре треугольника, одна вершина A, четыре HIP; конька нет.');
  modelFaces.forEach((face,j)=>face.forEach((a,i)=>{const b=face[(i+1)%face.length],key=[a,b].sort().join('/');if(!edgeMap.has(key))edgeMap.set(key,[]);edgeMap.get(key).push('F'+(j+1));}));
  if(base.edges?.length!==edgeMap.size||new Set(base.edges.map(e=>e.id)).size!==edgeMap.size)fail('Повреждён граф рёбер.');
  for(const e of base.edges){const key=e.vertexIds.slice().sort().join('/'),faces=edgeMap.get(key),kind=faces?.length===1?'EXTERIOR':e.vertexIds.every(id=>id.startsWith('R'))?'RIDGE':'HIP';
    if(!faces||JSON.stringify(e.faceIds)!==JSON.stringify(faces)||e.kind!==kind)fail('Повреждены общие рёбра или типы HIP/RIDGE.');edgeMap.delete(key);}
  if(edgeMap.size)fail('Не хватает общего ребра.');
  const min=raw.minMm===''?null:Number(raw.minMm),max=raw.maxMm===''?null:Number(raw.maxMm),step=raw.stepMm===''?null:Number(raw.stepMm);
  for(const value of [min,max,step])if(value!==null&&(!Number.isSafeInteger(value)||value<=0))fail('Некорректное ограничение длины.');
  if(min!==null&&max!==null&&min>max)fail('Минимум больше максимума.');
  const schedule=[],drawings=[],faces=[],checks=[],allIds=new Set(),totals=empty();let projectedArea=0,selectedRun=0;
  const idCheck=id=>{if(allIds.has(id))fail('Повтор ID: '+id);allIds.add(id);return id;};
  for(let fi=0;fi<faceCount;fi++){
    const d=base.drawings[fi],faceId='F'+(fi+1),eave=expected.eaves[fi],vertexIds=modelFaces[fi];
    if(d.faceId!==faceId||JSON.stringify(d.eave)!==JSON.stringify(eave)||JSON.stringify(d.vertexIds)!==JSON.stringify(vertexIds)||base.faces[fi].faceId!==faceId)fail('Неверное направление карниза '+faceId+'.');
    const [a,b]=eave.map(id=>vertex[id]),axis=a[0]!==b[0]?0:1,other=1-axis,dir=Math.sign(b[axis]-a[axis]),top=vertexIds.map(id=>vertex[id]).find(p=>p[other]!==a[other]),inward=Math.sign(top[other]-a[other]),run=Math.abs(top[other]-a[other]),rise=top[2]-a[2];
    const factor=parse(d.vScaleSquared),scale=Math.sqrt(num(factor));
    if(cmp(factor,div(add(mul(Q(run),Q(run)),mul(Q(rise),Q(rise))),mul(Q(run),Q(run)))))fail('Неверный масштаб истинной поверхности '+faceId+'.');
    const C=vertexIds.map(id=>{const p=vertex[id];return [Q((p[axis]-a[axis])*dir),Q((p[other]-a[other])*inward)];});
    if(JSON.stringify(pointsDTO(C))!==JSON.stringify(d.polygonUw)||!polygonNear(d.coverPolygon,surface(C,scale)))fail('Локальный полигон не совпадает с XYZ '+faceId+'.');
    const width=Math.abs(b[axis]-a[axis]),N=width<=G?1:1+Math.ceil((width-G)/W),rows=base.schedule.filter(r=>r.faceId===faceId),fm=empty(),sheets=[];
    if(template==='S20'&&(d.cover?.x!==0||d.cover?.y!==0||d.cover?.width!==width||!approx(d.cover?.height,Math.max(...C.map(p=>num(p[1])))*scale)))fail('Повреждены габариты истинной развёртки '+faceId+'.');
    if(N>512||rows.length!==N||d.sheets?.length!==N||base.faces[fi].count!==N)fail('Неполное число полос '+faceId+'.');
    let right=0,unique=Z,lap=Z,keptTotal=Z;
    for(let i=0;i<N;i++){
      const r=rows[i],sheet=d.sheets[i],id=faceId+'-'+String(i+1).padStart(2,'0'),u=i*W,global=band(C,u,u+G),K=global.map(([x,y])=>[sub(x,Q(u)),y]),local=surface(K,scale),globalTrue=surface(global,scale);
      if(!area(K).n||r.id!==id||sheet.id!==id||r.sequence!==i+1||r.widthMm!==G||r.origin?.u!==u||r.origin?.v!==0||sheet.faceId!==faceId||!cyclicNear(r.cut_contour,globalTrue)||!cyclicNear(sheet.keptPolygon,globalTrue))fail('Нарушен контур/ID/начало полосы '+id+'.');
      const R=K.reduce((v,p)=>cmp(p[1],v)>0n?p[1]:v,Z),square=mul(mul(R,R),factor),givenSquare=parse(r.requiredLengthSquaredMm2),required=Math.sqrt(num(square)),L=r.lengthMm;
      if(cmp(square,givenSquare)||!approx(required,r.requiredLengthMm)||!approx(L,sheet.lengthMm)||!Number.isFinite(L)||L<=0)fail('Повреждена требуемая длина '+id+'.');
      if(cmp(square,Q(6000*6000))>0n||L>6000||r.exceedsMax||max!==null&&L>max||base.factoryStatus!=='UNVERIFIED_PROFILE')
        fail(id+': требуется ≈'+required+' мм, выбрано '+L+' мм; исходник 6000 мм. Общая закупка отклонена, частичного итога нет.'+(template==='S20'?' Исходник недостаточен: оцените «Листы под размер» или снабжение вручную; режим автоматически не меняется.':''));
      if(step!==null){const prev=L-step;if(!Number.isSafeInteger(L)||L%step||cmp(square,Q(L*L))>0n||min!==null&&L<min||prev>=Math.max(1,min??1)&&cmp(square,Q(prev*prev))<=0n)fail('Нарушен выбор длины '+id+'.');}
      else if(L!==Math.max(min??0,required))fail('Нарушен выбор длины без сетки '+id+'.');
      const trueR=num(R)*scale,retained=num(area(K))*scale,fresh=band(C,right,Math.min(u+G,width)),overlap=band(C,u,Math.min(right,u+G)),lapArea=num(area(overlap))*scale;
      // The selector and its requirement use the same squared length.
      const needsFinish=L>required;
      unique=add(unique,area(fresh));lap=add(lap,area(overlap));keptTotal=add(keptTotal,area(K));right=Math.min(u+G,width);
      assertNear(retained,r.retainedAreaMm2);assertNear(lapArea,r.lapAreaMm2);
      const offcuts=[],operations=[],sourceBlank={id:idCheck(id+'-B6000'),sheetId:id,lengthMm:6000,widthMm:G,polygon:[[0,0],[G,0],[G,6000],[0,6000]]};idCheck(id);
      const addOffcut=(kind,polygon,projected=null)=>{const ar=projected?num(area(projected))*scale:numericArea(polygon);if(ar>0)offcuts.push({id:idCheck(id+'-O'+(offcuts.length+1)),sheetId:id,sourceBlankId:sourceBlank.id,kind,polygon,areaMm2:ar,...(projected?{polygonUw:pointsDTO(projected),vScaleSquared:d.vScaleSquared}:{}),reusable:false});};
      if(L<6000)addOffcut('SOURCE_LENGTH',[[0,L],[G,L],[G,6000],[0,6000]]);
      if(needsFinish)addOffcut('FINISH_LENGTH',[[0,trueR],[G,trueR],[G,L],[0,L]]);
      for(const p of difference(rect(G,Z,R),K))addOffcut('CONTOUR_TRIM',surface(p,scale),p);
      const operation=(kind,from,to)=>operations.push({id:idCheck(id+'-C'+(operations.length+1)),sheetId:id,sourceBlankId:sourceBlank.id,kind,from,to,status:'UNVERIFIED'});
      if(L<6000)operation('SOURCE_LENGTH',[0,L],[G,L]);
      if(needsFinish)operation('FINISH_LENGTH',[0,trueR],[G,trueR]);
      // Nominal contour segments only; no claim about machine sequence/reachability.
      for(let j=0;j<local.length;j++){const p=local[j],t=local[(j+1)%local.length];if(p[1]===0&&t[1]===0||p[0]===0&&t[0]===0||p[0]===G&&t[0]===G||p[1]===trueR&&t[1]===trueR)continue;operation('CONTOUR_TRIM',p,t);}
      const upper=local.filter(p=>p[1]>0).sort((a,b)=>a[0]-b[0]),markingPoints=upper.map((p,j)=>({id:String.fromCharCode(65+j),point:p,chartPoint:pointsDTO([K.find(k=>approx(num(k[0]),p[0])&&approx(num(k[1])*scale,p[1]))])[0],vScaleSquared:d.vScaleSquared}));
      const removed=offcuts.reduce((s,o)=>s+o.areaMm2,0);assertNear(G*6000,retained+removed);
      const row={...structuredClone(r),sourceBlank,cutTarget:{lengthMm:L,widthMm:G},requiredCover:{lengthMm:required},globalPolygon:globalTrue,
        installedFootprint:{polygon:local,polygonUw:pointsDTO(K),vScaleSquared:d.vScaleSquared},planPolygon:local.map(([x,y])=>{const p=[a[0],a[1]];p[axis]+=(u+x)*dir;p[other]+=y/scale*inward;return p;}),
        overlapPolygons:area(overlap).n?[surface(overlap.map(([x,y])=>[sub(x,Q(u)),y]),scale)]:[],markingPoints,offcuts,cutOperations:operations,
        retainedAreaMm2:retained,lapAreaMm2:lapArea,removedAreaMm2:removed,newCoverAreaMm2:retained-lapArea};
      schedule.push(row);sheets.push({...structuredClone(sheet),...row,blank:{x:u,y:0,width:G,height:6000}});selectedRun+=L;
      const amount=kind=>offcuts.filter(o=>o.kind===kind).reduce((s,o)=>s+o.areaMm2,0);
      const values={blankCount:1,runningLengthMm:6000,grossAreaMm2:G*6000,retainedAreaMm2:retained,sideLapAreaMm2:lapArea,lapAreaMm2:lapArea,
        sourceLengthOffcutAreaMm2:amount('SOURCE_LENGTH'),finishingLengthOffcutAreaMm2:amount('FINISH_LENGTH'),geometricCutAreaMm2:amount('CONTOUR_TRIM'),removedAreaMm2:removed};
      for(const [k,v]of Object.entries(values))fm[k]+=v;
      checks.push({sheetId:id,sourceBlankId:sourceBlank.id,positiveProjectedArea: dto(area(K)),partitionAreaErrorMm2:G*6000-retained-removed});
    }
    if(cmp(unique,area(C))||cmp(keptTotal,add(area(C),lap)))fail('Точное покрытие '+faceId+' содержит пробел или двойной нахлёст.');
    fm.roofAreaMm2=fm.coverAreaMm2=num(area(C))*scale;assertNear(base.faces[fi].metrics.coverAreaMm2,fm.coverAreaMm2);projectedArea+=num(area(C));
    drawings.push({...structuredClone(d),sheets,chart:{origin:a,uAxis:axis,uSign:dir,inwardSign:inward,scale,run,rise},physicalFaceName:['Передний','Правый','Задний','Левый'][fi]});
    faces.push({...structuredClone(base.faces[fi]),metrics:fm});for(const k of metricKeys)totals[k]+=fm[k];
  }
  if(schedule.length!==base.schedule.length||schedule.length!==base.metrics.blankCount)fail('Неполная общая ведомость.');
  assertNear(totals.coverAreaMm2,base.metrics.coverAreaMm2);assertNear(totals.retainedAreaMm2,base.metrics.retainedAreaMm2);assertNear(totals.lapAreaMm2,base.metrics.lapAreaMm2);
  return freezeSnapshot({...structuredClone(base),material:'PROFILED_SHEET',supply:{mode:'STANDARD_6000',stockLengthMm:6000,adapter:template==='S20'?'S20_POLYGON_STOCK_18E':template==='S13'?'S13_POLYGON_STOCK_18C':template==='S11'?'S11_POLYGON_STOCK_18A':'S12_POLYGON_STOCK_18B',kerf:'UNKNOWN'},
    schedule,drawings,faces,groups:[{key:'STOCK6000',lengthMm:6000,count:schedule.length,ids:schedule.map(r=>r.id)}],metrics:{...totals,endLapAreaMm2:0,projectedAreaMm2:projectedArea,selectedRunningLengthMm:selectedRun},
    operations:schedule.flatMap(r=>r.cutOperations),offcuts:schedule.flatMap(r=>r.offcuts),
    diagnostics:[...base.diagnostics,{code:template+'_STOCK_DRAFT',message:'Полная '+template+': '+(template==='S20'?'три ската':'четыре ската')+'. Остатки номинальные, reuse выключен. Ширина реза, замок, крепление и диагональные резы не подтверждены. Узкие крайние части не аттестованы для монтажа.'}],
    validation:{...base.validation,stockLedger:{checks,projectedPartitionExact:true,numericAreaErrorBoundMm2:4096*Number.EPSILON*totals.grossAreaMm2*schedule.length}}});
}
