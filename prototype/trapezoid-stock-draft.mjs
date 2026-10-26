// Stage17: a transient physical-source ledger over the protected trapezoid result.
// Predicates, polygon partitions and areas use rational millimetres throughout.
import {freezeSnapshot,isPhysicalDTO} from '../poc/physical-sheet-validator.mjs';
import {StockInputError} from './standard-sheet-draft.mjs';

const fail=message=>{const e=new StockInputError('UNSUPPORTED: '+message,'supply-mode');e.status='UNSUPPORTED';throw e;};
const gcd=(a,b)=>{a=a<0n?-a:a;while(b)[a,b]=[b,a%b];return a;};
function q(n,d=1n){if(d===0n)fail('Нулевой знаменатель координаты.');if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return {n:n/g,d:d/g};}
const Q=n=>q(BigInt(n)),Z=Q(0),add=(a,b)=>q(a.n*b.d+b.n*a.d,a.d*b.d),sub=(a,b)=>q(a.n*b.d-b.n*a.d,a.d*b.d),
  mul=(a,b)=>q(a.n*b.n,a.d*b.d),div=(a,b)=>q(a.n*b.d,a.d*b.n),cmp=(a,b)=>a.n*b.d-b.n*a.d,
  num=a=>Number(a.n)/Number(a.d),dto=a=>({n:String(a.n),d:String(a.d)}),eq=(a,b)=>cmp(a,b)===0n;
const same=(a,b)=>eq(a[0],b[0])&&eq(a[1],b[1]),numeric=p=>p.map(v=>v.map(num)),exact=p=>p.map(v=>v.map(dto));
const cross=(a,b,c)=>sub(mul(sub(b[0],a[0]),sub(c[1],a[1])),mul(sub(b[1],a[1]),sub(c[0],a[0])));
const signedArea=p=>div(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return add(s,sub(mul(a[0],b[1]),mul(b[0],a[1])));},Z),Q(2));
function clean(points){
  let p=points.filter((v,i)=>!i||!same(v,points[i-1]));if(p.length>1&&same(p[0],p.at(-1)))p.pop();
  let changed=true;while(changed&&p.length>2){changed=false;for(let i=0;i<p.length;i++)if(cross(p[(i+p.length-1)%p.length],p[i],p[(i+1)%p.length]).n===0n){p.splice(i,1);changed=true;break;}}
  return p;
}
function canonical(points){
  const p=clean(points);if(p.length<3||signedArea(p).n===0n)fail('Нулевая или вырожденная сохраняемая область.');
  if(signedArea(p).n<0n)p.reverse();
  // Every point must lie in every oriented edge half-plane: excludes concavity,
  // crossed rings, repeated non-adjacent vertices and reversed individual edges.
  for(let i=0;i<p.length;i++)for(let j=0;j<p.length;j++)if(cross(p[i],p[(i+1)%p.length],p[j]).n<0n)fail('Некорректный или самопересекающийся многоугольник.');
  if(p.some((v,i)=>p.some((w,j)=>j!==i&&same(v,w))))fail('Повтор вершины.');
  const first=p.reduce((best,v,i)=>cmp(v[0],p[best][0])<0n||eq(v[0],p[best][0])&&cmp(v[1],p[best][1])<0n?i:best,0);
  return [...p.slice(first),...p.slice(0,first)];
}
function readQ(v){if(!v||Object.keys(v).sort().join()!=='d,n'||!['n','d'].every(k=>typeof v[k]==='string'&&/^-?\d{1,60}$/.test(v[k]))||BigInt(v.d)<=0n)fail('Повреждены точные координаты.');return q(BigInt(v.n),BigInt(v.d));}
function readPolygon(v){if(!Array.isArray(v)||v.length<3||v.length>12||v.some(p=>!Array.isArray(p)||p.length!==2))fail('Повреждён контур листа.');return canonical(v.map(p=>p.map(readQ)));}
function equalPolygon(a,b){return a.length===b.length&&a.some((v,i)=>same(v,b[0])&&b.every((w,j)=>same(w,a[(i+j)%a.length])));}
function equalNumeric(points,p){return Array.isArray(points)&&points.length===p.length&&points.every((v,i)=>Array.isArray(v)&&v.length===2&&v.every((n,j)=>Number.isFinite(n)&&n===num(p[i][j])));}
// Exact half-plane clipping is used only for independent checks/physical ledger.
// It never chooses lengths, positions, sheet count or a new roof layout.
function clip(p,a,b,inside=true){
  if(p.length<3)return [];
  const out=[],sign=v=>{const c=cross(a,b,v);return inside?c:q(-c.n,c.d);};
  for(let i=0;i<p.length;i++){const s=p[i],e=p[(i+1)%p.length],ds=sign(s),de=sign(e),si=ds.n>=0n,ei=de.n>=0n;
    if(si)out.push(s);
    if(si!==ei){const t=div(ds,sub(ds,de));out.push([add(s[0],mul(t,sub(e[0],s[0]))),add(s[1],mul(t,sub(e[1],s[1])))]);}
  }
  const r=clean(out);return r.length>=3&&signedArea(r).n!==0n?r:[];
}
const rect=(x0,y0,x1,y1)=>[[Q(x0),y0],[Q(x1),y0],[Q(x1),y1],[Q(x0),y1]];
function band(p,left,right){return clip(clip(p,[Q(left),Q(1)],[Q(left),Z]),[Q(right),Z],[Q(right),Q(1)]);}
function intersection(a,b){let p=a;for(let i=0;i<b.length&&p.length;i++)p=clip(p,b[i],b[(i+1)%b.length]);return p;}
const area=p=>p.length?signedArea(p):Z;
const sum=xs=>xs.reduce(add,Z);
const integer=(v,key,zero=false)=>{if(typeof v!=='string'||!/^\d{1,7}$/.test(v.trim())||Number(v)>1000000||Number(v)<(zero?0:1))fail('Некорректный размер '+key+'.');return Number(v);};

export function withTrapezoidStandardSheets(base,{material='PROFILED_SHEET'}={}){
  if(!isPhysicalDTO(base,0,{n:500000})||!base||base.kind!=='TRAPEZOID_DRAFT'||material!=='PROFILED_SHEET'||base.material==='METAL_TILE')fail('Листы 6 м в Stage17 поддержаны только для одного трапециевидного ската профлиста.');
  // Do not freeze a caller's mutable deserialised snapshot through shared fields.
  base=structuredClone(base);
  if(base.supply)fail('Повторная обработка складского расчёта запрещена.');
  if(base.status!=='DRAFT'||base.factoryStatus!=='UNVERIFIED_PROFILE'||base.orderExportAllowed!==false||base.offcutReuseAllowed!==false||base.survey||base.joints?.length||base.drawings?.length!==1||base.faces?.length!==1||!Array.isArray(base.schedule)||!base.schedule.length||base.schedule.length>512)fail('Нужен один предварительный скат без стыков, обмера и нарушений ограничений длины.');
  const raw=base.input;if(!raw||Object.keys(raw).sort().join()!==['bottomMm','topMm','offsetMm','heightMm','profile','grossWidthMm','workingWidthMm','minMm','maxMm','stepMm'].sort().join()||!['CUSTOM','MP20'].includes(raw.profile))fail('Повреждён исходный ввод трапеции.');
  const B=integer(raw.bottomMm,'B'),T=integer(raw.topMm,'T'),X=integer(raw.offsetMm,'X',true),H=integer(raw.heightMm,'H'),G=integer(raw.grossWidthMm,'G'),W=integer(raw.workingWidthMm,'W');
  if(T>B||X+T>B||W>G||G>2*W)fail('Нужна трапеция с верхом внутри нижнего края и 0 < W ≤ G ≤ 2W; многослойное перекрытие не поддержано.');
  if(raw.profile==='MP20'&&(G!==1150||W!==1100))fail('Номинальные ширины МП-20-R должны быть 1150/1100 мм.');
  const min=raw.minMm===''?null:integer(raw.minMm,'min'),max=raw.maxMm===''?null:integer(raw.maxMm,'max'),step=raw.stepMm===''?null:integer(raw.stepMm,'step');
  if(min!==null&&max!==null&&min>max)fail('Минимум больше максимума.');
  const C=canonical([[Q(0),Z],[Q(B),Z],[Q(X+T),Q(H)],[Q(X),Q(H)]]),cover=area(C),N=B<=G?1:1+Math.ceil((B-G)/W),face=base.drawings[0];
  if(N!==base.schedule.length||face.faceId!=='F1'||face.cover?.x!==0||face.cover?.y!==0||face.cover?.width!==B||face.cover?.height!==H||base.faces[0].faceId!=='F1'||base.faces[0].count!==N||!Array.isArray(face.sheets)||face.sheets.length!==N||!equalNumeric(face.coverPolygon,[[Q(0),Z],[Q(B),Z],[Q(X+T),Q(H)],[Q(X),Q(H)]]))fail('Контур или число листов расходятся с исходной трапецией.');
  const schedule=[],operations=[],offcuts=[],ids=new Set(),checks=[];let right=0,retained=Z,lapTotal=Z,uniqueCover=Z,sourceTotal=Z,finishTotal=Z,contourTotal=Z,selectedTotal=Z;
  for(let i=0;i<N;i++){
    const row=base.schedule[i],sheet=face.sheets[i],id='F1-'+String(i+1).padStart(2,'0'),u=i*W;
    if(!row||!sheet||row.id!==id||sheet.id!==id||ids.has(row.id)||row.faceId!=='F1'||row.sequence!==i+1||row.origin?.u!==u||row.origin?.v!==0||row.widthMm!==G||sheet.widthMm!==G||row.exceedsMax||row.lengthRulesPassed===false||(row.parts??1)!==1)fail('Повреждены ID, сетка или связь листа '+id+'.');
    ids.add(id);
    const global=readPolygon(row.cutContourExact),drawing=readPolygon(sheet.cutContourExact),expected=canonical(band(C,u,u+G));
    if(!equalPolygon(global,expected)||!equalPolygon(drawing,expected)||!equalNumeric(row.cut_contour,row.cutContourExact.map(p=>p.map(readQ)))||!equalNumeric(sheet.keptPolygon,sheet.cutContourExact.map(p=>p.map(readQ))))fail('Точный контур '+id+' не совпадает с пересечением ската и полосы.');
    const K=global.map(([x,y])=>[sub(x,Q(u)),y]),R=K.reduce((m,p)=>cmp(p[1],m)>0n?p[1]:m,Z),L=readQ(row.lengthExact),givenR=readQ(row.requiredLengthExact),sourceArea=Q(G*6000),kept=area(K);
    if(!eq(R,givenR)||row.requiredLengthMm!==num(R)||sheet.requiredLengthMm!==num(R)||row.lengthMm!==num(L)||sheet.lengthMm!==num(L)||!eq(readQ(sheet.lengthExact),L)||!eq(readQ(sheet.requiredLengthExact),R)||L.n<=0n||cmp(L,R)<0n||cmp(L,Q(6000))>0n)fail('Лист '+id+': выбрано '+num(L)+' мм, требуется '+num(R)+' мм; исходник 6000 мм не подходит.');
    if(min!==null&&cmp(L,Q(min))<0n||max!==null&&cmp(L,Q(max))>0n||step!==null&&(L.n%(L.d*BigInt(step)))!==0n)fail('Лист '+id+': выбранная длина нарушает введённый минимум, максимум или шаг.');
    // A selected length must also agree with the protected core's explicit rules.
    let selected=R;if(min!==null&&cmp(selected,Q(min))<0n)selected=Q(min);if(step!==null){const d=selected.d*BigInt(step);selected=Q(((selected.n+d-1n)/d)*BigInt(step));}
    if(!eq(L,selected))fail('Лист '+id+': длина не соответствует выбору существующего расчёта.');
    const sourceID=id+'-B6000',pieces=[],cuts=[];
    function operation(kind,a,b){const op={id:id+'-C'+(cuts.length+1),sheetID:id,sourceBlankID:sourceID,sequence:cuts.length+1,kind,from:a.map(num),to:b.map(num),fromExact:a.map(dto),toExact:b.map(dto),offcutIDs:[],kerfMm:null,status:'UNVERIFIED_PROFILE',geometricOnly:true};cuts.push(op);return op;}
    function piece(kind,p,op){if(!p.length||area(p).n===0n)return;const a=area(p);if(a.n<0n)fail('Неверный обход удаляемой части '+id+'.');const o={id:id+'-O'+(pieces.length+1),sheetID:id,sourceBlankID:sourceID,kind,polygon:numeric(p),polygonExact:exact(p),areaMm2:num(a),areaExact:dto(a),cutOperationIDs:[op.id],orientation:'AS_SOURCE',edges:'UNKNOWN',reuseAllowed:false,usableDimensionsGuaranteed:false};pieces.push(o);op.offcutIDs.push(o.id);}
    if(cmp(L,Q(6000))<0n){const op=operation('SOURCE_LENGTH',[Z,L],[Q(G),L]);piece('SOURCE_LENGTH',rect(0,L,G,Q(6000)),op);}
    if(cmp(R,L)<0n){const op=operation('FINISH_LENGTH',[Z,R],[Q(G),R]);piece('FINISH_LENGTH',rect(0,R,G,L),op);}
    let remaining=rect(0,Z,G,R);
    for(let j=0;j<K.length;j++){
      const a=K[j],b=K[(j+1)%K.length],removed=clip(remaining,a,b,false);
      if(removed.length){const op=operation('CONTOUR_TRIM',a,b);piece('CONTOUR_TRIM',removed,op);}
      remaining=clip(remaining,a,b,true);
    }
    if(!equalPolygon(canonical(remaining),canonical(K)))fail('Не доказана геометрическая разность для '+id+'.');
    const regions=[K,...pieces.map(o=>o.polygonExact.map(p=>p.map(readQ)))],blank=rect(0,Z,G,Q(6000));
    for(const p of regions){if(!eq(area(intersection(p,blank)),area(p)))fail('Область вне заготовки '+id+'.');}
    for(let a=0;a<regions.length;a++)for(let b=a+1;b<regions.length;b++)if(area(intersection(regions[a],regions[b])).n!==0n)fail('Перекрываются части заготовки '+id+'.');
    if(!eq(sum(regions.map(area)),sourceArea))fail('Не доказано полное покрытие и баланс заготовки '+id+'.');
    const previousRight=right,newArea=area(band(C,Math.max(u,right),Math.min(u+G,B))),lap=sub(kept,newArea);
    if(u>right||lap.n<0n)fail('Пробел или отрицательный нахлёст '+id+'.');right=Math.min(u+G,B);uniqueCover=add(uniqueCover,newArea);lapTotal=add(lapTotal,lap);retained=add(retained,kept);
    const byKind=kind=>sum(pieces.filter(o=>o.kind===kind).map(o=>readQ(o.areaExact))),source=byKind('SOURCE_LENGTH'),finish=byKind('FINISH_LENGTH'),contour=byKind('CONTOUR_TRIM');
    if(!eq(contour,sub(mul(Q(G),R),kept))||!eq(source,mul(Q(G),sub(Q(6000),L)))||!eq(finish,mul(Q(G),sub(L,R)))||row.retainedAreaMm2!==num(kept)||row.lapAreaMm2!==num(lap)||row.cutAreaMm2!==num(contour))fail('Ledger '+id+' расходится с геометрией.');
    sourceTotal=add(sourceTotal,source);finishTotal=add(finishTotal,finish);contourTotal=add(contourTotal,contour);
    selectedTotal=add(selectedTotal,L);
    const xs=K.map(p=>num(p[0])),ys=K.map(p=>num(p[1])),box={x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
    const localLap=i?band(global,u,Math.min(previousRight,u+G)).map(([x,y])=>[sub(x,Q(u)),y]):[];
    const risk=['Первая и последняя полосы, кромки и крепление требуют проверки для конкретного профиля.'];
    if(cuts.some(c=>c.kind==='CONTOUR_TRIM'))risk.push('Диагональные и боковые линии являются геометрической моделью. Пересечение зоны нахлёста и выход реза на карниз не подтверждают возможность монтажа.');
    const result={...row,sheetID:id,sourceBlank:{id:sourceID,sheetID:id,lengthMm:6000,widthMm:G,availability:'ASSUMED_STOCK',stockAvailability:'ASSUMED',profileStatus:'UNVERIFIED_PROFILE'},
      requiredCover:{lengthMm:num(R),widthMm:box.width,additionalCoverageWidthMm:Math.max(0,right-Math.max(u,previousRight)),areaMm2:num(newArea),polygon:numeric(global)},
      cutTarget:{lengthMm:num(L),widthMm:G,allowanceMm:0,ruleSource:'EXISTING_CORE_LENGTH_CHOICE'},
      installedFootprint:{...box,lengthMm:box.height,widthMm:box.width,polygon:numeric(K),polygonExact:exact(K),areaMm2:num(kept),areaExact:dto(kept),status:'PROPOSED_UNVERIFIED_CUTS'},
      globalPolygon:numeric(global),globalPolygonExact:exact(global),lapPolygon:numeric(localLap),lapAreaMm2:num(lap),newCoverAreaMm2:num(newArea),
      cutOperations:cuts,offcuts:pieces,installationStatus:'UNVERIFIED_PROFILE',sideLapWidthMm:i?Math.min(G-W,box.width):0,facePosition:i+1,
      edgePosition:i===0?(N===1?'FIRST_AND_LAST':'FIRST'):i===N-1?'LAST':'MIDDLE',risks:risk};
    schedule.push(result);operations.push(...cuts);offcuts.push(...pieces);checks.push({sheetID:id,sourceAreaExact:dto(sourceArea),retainedAreaExact:dto(kept),sourceLengthAreaExact:dto(source),finishLengthAreaExact:dto(finish),contourAreaExact:dto(contour),lapAreaExact:dto(lap),newCoverAreaExact:dto(newArea),insideSourceProven:true,disjointRegionsProven:true,sourcePartitionProven:true});
  }
  const gross=Q(N*G*6000),removed=add(add(sourceTotal,finishTotal),contourTotal);
  if(right!==B||!eq(uniqueCover,cover)||!eq(retained,add(cover,lapTotal))||!eq(gross,add(retained,removed)))fail('Не доказано покрытие ската или суммарный баланс.');
  const expectedMetrics={blankCount:N,runningLengthMm:num(selectedTotal),roofAreaMm2:num(cover),coverAreaMm2:num(cover),grossAreaMm2:num(mul(Q(G),selectedTotal)),retainedAreaMm2:num(retained),lapAreaMm2:num(lapTotal),geometricCutAreaMm2:num(contourTotal),roundingAreaMm2:num(finishTotal),removedAreaMm2:num(add(finishTotal,contourTotal))};
  if(!base.metrics||Object.entries(expectedMetrics).some(([k,v])=>base.metrics[k]!==v))fail('Исходная сводка не совпадает с проверенной геометрией.');
  const allIDs=[...schedule.map(r=>r.sourceBlank.id),...operations.map(o=>o.id),...offcuts.map(o=>o.id)];if(new Set(allIDs).size!==allIDs.length)fail('Повторяющиеся ID раскроя.');
  return freezeSnapshot({...base,supply:{version:1,mode:'STANDARD_6000',geometry:'TRAPEZOID_POLYGON',sourceLengthMm:6000,stockAvailability:'ASSUMED',reuseAllowed:false,kerfMm:null,offcutDimensions:'NOMINAL_ZERO_KERF_NOT_GUARANTEED',cutApproval:'UNVERIFIED_PROFILE'},schedule,cutOperations:operations,offcuts,
    drawings:[{...face,sheets:face.sheets.map((s,i)=>({...s,...schedule[i]}))}],cutToSizeMetrics:base.metrics,optimization:null,cutToSizeOptimization:base.optimization??null,
    metrics:{...base.metrics,blankCount:N,sourceBlankCount:N,runningLengthMm:N*6000,sourceRunningLengthMm:N*6000,grossAreaMm2:num(gross),grossOrderAreaMm2:num(gross),retainedAreaMm2:num(retained),lapAreaMm2:num(lapTotal),sideLapAreaMm2:num(lapTotal),endLapAreaMm2:0,sourceLengthOffcutAreaMm2:num(sourceTotal),finishingLengthOffcutAreaMm2:num(finishTotal),contourTrimAreaMm2:num(contourTotal),sideCutAreaMm2:num(contourTotal),roundingAreaMm2:num(finishTotal),removedAreaMm2:num(removed)},
    stockValidation:{oneSourcePerSheet:true,coverageProven:true,materialBalanceProven:true,disjointRegionsProven:true,exactArithmetic:true,coverageMethod:'EXACT_CONVEX_INTERSECTION_AND_CONTIGUOUS_STRIP_UNION',
      // Number is display-only: two rounded integer conversions and division,
      // each within binary64 rounding. 4 epsilon is a conservative relative bound.
      displayCoordinateErrorBoundMm:4*Number.EPSILON*Math.max(B,G,6000),displayAreaErrorBoundMm2:4*Number.EPSILON*num(gross),
      exactGrossAreaMm2:dto(gross),exactCoverAreaMm2:dto(cover),exactRetainedAreaMm2:dto(retained),exactLapAreaMm2:dto(lapTotal),exactRemovedAreaMm2:dto(removed),sources:checks},
    diagnostics:[...base.diagnostics,{code:'STOCK_TRAPEZOID_EDGE_RISK',message:'Один трапециевидный скат. Наличие исходных листов, диагональные резы, кромки и крепление не подтверждены. Ширина реза неизвестна; все удаляемые части номинальные. Повторное использование не учитывается.'}],orderExportAllowed:false,offcutReuseAllowed:false,factoryStatus:'UNVERIFIED_PROFILE'});
}
