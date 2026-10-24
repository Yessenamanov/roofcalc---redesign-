// POC05 only: exact half-millimetre XY charts and rational clipping. No physical sheet
// authority. analyzeRoof remains the sole roof topology / true-area authority.
import {analyzeRoof,analyzeFace} from './geometry.mjs';
import {VIRTUAL_PROFILE} from './gable-preview.mjs';

const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
const rec=x=>x!==null&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const dense=(x,max)=>Array.isArray(x)&&x.length<=max&&Object.keys(x).length===x.length&&Array.from({length:x.length},(_,i)=>Object.hasOwn(x,i)).every(Boolean);
const safe=Number.isSafeInteger;
const halfSafe=n=>safe(n)||typeof n==='number'&&safe(n*2);
const gcd=(a,b)=>{a=a<0n?-a:a;while(b){[a,b]=[b,a%b];}return a;};
function q(n,d=1n){if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return {n:n/g,d:d/g};}
const Q=n=>typeof n==='number'&&!safe(n)?q(BigInt(n*2),2n):q(BigInt(n)),add=(a,b)=>q(a.n*b.d+b.n*a.d,a.d*b.d),neg=a=>q(-a.n,a.d),sub=(a,b)=>add(a,neg(b));
const mul=(a,b)=>q(a.n*b.n,a.d*b.d),div=(a,b)=>q(a.n*b.d,a.d*b.n);
const cmp=(a,b)=>{const v=a.n*b.d-b.n*a.d;return v<0n?-1:v>0n?1:0;};
const abs=a=>a.n<0n?neg(a):a,number=a=>Number(a.n)/Number(a.d),dto=a=>({n:String(a.n),d:String(a.d)});
const cross=(a,b,c)=>sub(mul(sub(b.u,a.u),sub(c.w,a.w)),mul(sub(b.w,a.w),sub(c.u,a.u)));
function area(poly){let a=Q(0);poly.forEach((p,i)=>{const v=poly[(i+1)%poly.length];a=add(a,sub(mul(p.u,v.w),mul(v.u,p.w)));});return div(abs(a),Q(2));}
const same=(a,b)=>cmp(a.u,b.u)===0&&cmp(a.w,b.w)===0;
function clean(poly){return poly.filter((p,i)=>!same(p,poly[(i+poly.length-1)%poly.length]));}
// Sutherland-Hodgman with exact rational half-plane predicates/intersections.
function clip(poly,bound,lower){
  const out=[];if(!poly.length)return out;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    const ai=lower?cmp(a.u,bound)>=0:cmp(a.u,bound)<=0,bi=lower?cmp(b.u,bound)>=0:cmp(b.u,bound)<=0;
    if(ai)out.push(a);
    if(ai!==bi){const t=div(sub(bound,a.u),sub(b.u,a.u));out.push({u:bound,w:add(a.w,mul(t,sub(b.w,a.w)))});}
  }
  return clean(out);
}
// Smallest integer grid length whose square encloses the exact rational v².
// All comparisons, including exactly-on-grid roots, happen before Number sqrt.
function ceilingLength(square){
  let hi=1n;while(hi*hi*100n*square.d<square.n)hi*=2n;
  let lo=0n;while(lo<hi){const mid=(lo+hi)/2n;if(mid*mid*100n*square.d>=square.n)hi=mid;else lo=mid+1n;}
  return Number(lo*10n);
}
const pointDto=p=>({u:dto(p.u),w:dto(p.w)});
const boundedTree=(x,depth=0,budget={left:4096})=>{
  if(--budget.left<0||depth>12)return false;
  if(x===null||typeof x==='boolean')return true;
  if(typeof x==='string')return x.length<=512;
  if(typeof x==='number')return Number.isFinite(x);
  if(Array.isArray(x))return dense(x,1024)&&x.every(v=>boundedTree(v,depth+1,budget));
  return rec(x)&&Object.keys(x).length<=64&&Object.values(x).every(v=>boundedTree(v,depth+1,budget));
};
const edgeKey=(a,b)=>JSON.stringify([a,b].sort());
const physicalDiagnostics=[
  {code:'TEST_ONLY_PROFILE',message:'Виртуальные 1150/1100/10 мм условны; правила МП-20-R и exact SKU не подтверждены.'},
  {code:'INSTALLATION_NOT_PROVEN',message:'Математические u/v не задают сторону замка, монтаж, допустимость резов, свесов или стыков.'},
  {code:'FIELD_NOT_VERIFIED',message:'Точная синтетическая модель не подтверждает натурный обмер. Заказный экспорт запрещён.'}
];
const failureMessages={
  INVALID_TEMPLATE:'Шаблон не распознан.',
  INVALID_TEMPLATE_DIMENSION:'Каждый размер должен быть положительным безопасным целым числом в мм.',
  TEMPLATE_CONSTRAINT:'Размеры нарушают ограничения выбранного шаблона. Проверьте положение конька и отступы.',
  CHART_NOT_PROVEN:'Локальный базис не доказан: нужны координаты на сетке 0,5 мм и горизонтальный осевой карниз с целыми координатами. Раскладка не построена.',
  STRIP_RESOURCE_LIMIT:'Превышен вычислительный бюджет: допускается до 128 виртуальных полос на скат.',
  EAVE_NOT_EXTERNAL:'Вместо внешнего карниза указано внутреннее ребро.',
  EAVE_VERTEX_NOT_IN_FACE:'Вершины карниза должны принадлежать одному скату и быть различными.',
  EAVE_EDGE_NOT_FOUND:'Указанные вершины не образуют ребро ската.',
  REAL_PROFILE_UNSUPPORTED:'Поддерживается только условный TEST_ONLY профиль.'
};

// Original fixture defaults, copied from JSON and equality-checked against that
// immutable source by tests. Edits rebuild a single shared-vertex model.
export const templateDefinitions=freeze([
  {id:'S19',name:'Два прямоугольных ската',defaults:{L:12000,W:9000,r:4000,h:3000}},
  {id:'S20',name:'Три связанных ската',defaults:{L:12000,W:8000,r:4000,h:3000,c:3000}},
  {id:'S11',name:'Симметричная вальма',defaults:{L:12000,W:8000,h:3000,a:3000}},
  {id:'S12',name:'Несимметричная вальма',defaults:{L:12000,W:8000,r:3500,h:2800,a:2000,c:2400}},
  {id:'S13',name:'Шатёр',defaults:{L:12000,W:8000,h:3000}}
]);
export function templateInput(id,params){
  const def=templateDefinitions.find(t=>t.id===id);
  if(!def||!rec(params??{}))return {templateError:'INVALID_TEMPLATE'};
  const d={...def.defaults,...params};
  if(Object.keys(d).some(k=>!Object.hasOwn(def.defaults,k))||Object.values(d).some(v=>!safe(v)||v<=0))return {templateError:'INVALID_TEMPLATE_DIMENSION'};
  const {L,W,h}=d,r=d.r??W/2,a=id==='S19'||id==='S20'?0:d.a,c=id==='S19'?0:id==='S11'?a:d.c;
  if(r<=0||r>=W||id!=='S13'&&(a+c>=L))return {templateError:'TEMPLATE_CONSTRAINT'};
  const vertices={E0:[0,0,0],E1:[L,0,0],E2:[L,W,0],E3:[0,W,0]};
  const base=[['E0','E1','R1','R0'],['E1','E2','R1'],['E2','E3','R0','R1'],['E3','E0','R0']];
  let faces,eaves;
  if(id==='S13'){vertices.A=[L/2,W/2,h];faces=[['E0','E1','A'],['E1','E2','A'],['E2','E3','A'],['E3','E0','A']];}
  else {vertices.R0=[a,r,h];vertices.R1=[L-c,r,h];faces=id==='S19'?[base[0],base[2]]:id==='S20'?base.slice(0,3):base;}
  eaves=id==='S19'?[['E0','E1'],['E2','E3']]:[['E0','E1'],['E1','E2'],['E2','E3'],['E3','E0']].slice(0,faces.length);
  return {model:{vertices,faces},eaves};
}

// Validator uses containment half-planes and exact area accounting, never clip.
// Convex closed subsets contained in disjoint slab interiors, with total area
// equal to their parent, prove no positive-area gaps and no positive overlaps.
export function validateFaceLayout(face){
  const fail=code=>({coverageProven:false,code});
  if(!rec(face)||!boundedTree(face,0,{left:65536})||!dense(face.polygonUw,4)||face.polygonUw.length<3||!dense(face.strips,128)||!face.strips.length)return fail('INVALID_LAYOUT_SCHEMA');
  const parse=x=>rec(x)&&typeof x.n==='string'&&/^-?\d{1,100}$/.test(x.n)&&typeof x.d==='string'&&/^[1-9]\d{0,99}$/.test(x.d)?q(BigInt(x.n),BigInt(x.d)):null;
  const point=p=>rec(p)?{u:parse(p.u),w:parse(p.w)}:null;
  const good=p=>p&&p.u&&p.w;
  const parent=face.polygonUw.map(point);if(!parent.every(good))return fail('INVALID_LAYOUT_SCHEMA');
  const factor=parse(face.vScaleSquared),expectedArea=parse(face.projectedAreaMm2);
  if(!factor||factor.n<=0n||!expectedArea||cmp(area(parent),expectedArea)!==0)return fail('AREA_MISMATCH');
  // For every directed side, every other vertex must be in its closed inner
  // half-plane. This excludes self-intersecting stars as well as concave rings.
  const convexSign=poly=>{
    let sign=0;
    for(let i=0;i<poly.length;i++)for(let j=i+1;j<poly.length;j++)if(same(poly[i],poly[j]))return 0;
    for(let i=0;i<poly.length;i++)for(let j=0;j<poly.length;j++){
      const c=cmp(cross(poly[i],poly[(i+1)%poly.length],poly[j]),Q(0));
      if(c){if(sign&&c!==sign)return 0;sign=c;}
    }
    return sign;
  };
  const orientation=convexSign(parent);
  if(!orientation)return fail('ZERO_AREA_LAYOUT');
  let sum=Q(0),end=null,total=0;const seen=new Set();
  for(const s of face.strips){
    if(!rec(s)||!dense(s.uMm,2)||s.uMm.length!==2||!s.uMm.every(safe)||s.uMm[0]>=s.uMm[1]||s.uMm[1]-s.uMm[0]>1100||!safe(s.roundedLengthMm)||s.roundedLengthMm<=0||s.roundedLengthMm%10||typeof s.id!=='string'||seen.has(s.id)||!dense(s.polygonUw,8)||s.polygonUw.length<3)return fail('INVALID_STRIP');
    seen.add(s.id);const poly=s.polygonUw.map(point);if(!poly.every(good))return fail('INVALID_STRIP');
    const [l,h]=s.uMm.map(Q),reported=parse(s.projectedAreaMm2);
    if(end!==null&&s.uMm[0]!==end)return fail('GAP_OR_OVERLAP');end=s.uMm[1];
    const ar=area(poly);if(ar.n===0n||!reported||cmp(ar,reported)!==0)return fail('AREA_MISMATCH');
    const sq=parse(s.requiredLengthSquaredMm2);let max=Q(0);
    for(const p of poly){
      if(cmp(p.u,l)<0||cmp(p.u,h)>0||p.w.n<0n)return fail('BLANK_UNDERCOVERAGE');
      for(let i=0;i<parent.length;i++)if(cmp(cross(parent[i],parent[(i+1)%parent.length],p),Q(0))*orientation<0)return fail('OUTSIDE_PARENT');
      if(cmp(p.w,max)>0)max=p.w;
    }
    // No self-intersecting/reversed replacement polygon may forge area.
    if(convexSign(poly)!==orientation)return fail('INVALID_STRIP_CONTOUR');
    const needed=mul(mul(max,max),factor),rounded=Q(s.roundedLengthMm);
    if(!sq||cmp(sq,needed)!==0||cmp(mul(rounded,rounded),needed)<0||s.roundedLengthMm!==ceilingLength(needed))return fail('BLANK_UNDERCOVERAGE');
    sum=add(sum,ar);total+=s.roundedLengthMm;
  }
  if(cmp(sum,expectedArea)!==0)return fail('COVERAGE_AREA_MISMATCH');
  return {coverageProven:true,projectionAreaMm2:dto(sum),roundedLengthSumMm:total,proof:'CONVEX_CONTAINMENT_DISJOINT_SLABS_EXACT_AREA_EQUALITY'};
}

export function calculateMultiSlopePreview(raw){
  const diagnostics=physicalDiagnostics.map(d=>({...d}));
  const fail=(code,status='INVALID',path='input')=>freeze({version:'MULTI_SLOPE_POC_05_V1',status,usage:'TEST_ONLY',orderExportAllowed:false,profile:VIRTUAL_PROFILE,input:null,geometry:null,faces:[],edges:[],summary:null,validation:{coverageProven:false},diagnostics:[...diagnostics,{code,path,message:failureMessages[code]??'Модель отклонена: '+code+'.'}]});
  if(raw===undefined||raw===null)return fail('MISSING_INPUT','DRAFT');
  if(!rec(raw))return fail('INVALID_INPUT');
  if(!boundedTree(raw))return fail('INPUT_RESOURCE_OR_SCHEMA_LIMIT');
  if(Object.hasOwn(raw,'templateError'))return fail(Object.keys(raw).length===1&&['INVALID_TEMPLATE','INVALID_TEMPLATE_DIMENSION','TEMPLATE_CONSTRAINT'].includes(raw.templateError)?raw.templateError:'INVALID_INPUT');
  if(Object.keys(raw).some(k=>!['model','eaves','uvFace','metadata','profileId'].includes(k)))return fail('UNKNOWN_INPUT_FIELD');
  if(raw.profileId!==undefined&&raw.profileId!==VIRTUAL_PROFILE.id)return fail('REAL_PROFILE_UNSUPPORTED','DRAFT');
  let model,eaves,geometry,standalone=false;
  if(Object.hasOwn(raw,'uvFace')){
    if(raw.model!==undefined||raw.eaves!==undefined)return fail('AMBIGUOUS_INPUT');
    const f=raw.uvFace;
    if(!rec(f)||Object.keys(f).some(k=>!['points','eave'].includes(k))||!dense(f.points,4)||f.points.length<3||!f.points.every(p=>dense(p,2)&&p.length===2&&p.every(safe))||!dense(f.eave,2)||f.eave.length!==2||!f.eave.every(i=>safe(i)&&i>=0&&i<f.points.length))return fail('INVALID_UV_FACE');
    model={vertices:Object.fromEntries(f.points.map((p,i)=>['V'+i,[...p,0]])),faces:[f.points.map((_,i)=>'V'+i)]};eaves=[f.eave.map(i=>'V'+i)];standalone=true;
    const g=analyzeFace(Object.values(model.vertices));geometry={...g,faces:[g],faceCount:1};
  }else{
    if(raw.model===undefined||raw.eaves===undefined)return fail('MISSING_MODEL_OR_EAVES','DRAFT');
    if(!rec(raw.model)||!rec(raw.model.vertices)||Object.keys(raw.model.vertices).length>16||!dense(raw.model.faces,4)||!dense(raw.eaves,4))return fail('INVALID_MODEL');
    if(Object.keys(raw.model).some(k=>!['vertices','faces','declaredShapes','metadata'].includes(k)))return fail('UNKNOWN_MODEL_FIELD');
    if(!Object.values(raw.model.vertices).every(p=>dense(p,3)&&p.length===3&&p.every(halfSafe)))return fail('CHART_NOT_PROVEN','DRAFT');
    model=JSON.parse(JSON.stringify(raw.model));eaves=JSON.parse(JSON.stringify(raw.eaves));
    geometry=analyzeRoof(model,{evidence:{classification:'TEST_ONLY_EXACT'}});
  }
  if(geometry.geometryStatus!=='GEOMETRY_VALID')return fail(geometry.diagnostic,geometry.geometryStatus==='DRAFT'?'DRAFT':'INVALID','geometry');
  if(eaves.length!==model.faces.length||!eaves.every(e=>dense(e,2)&&e.length===2&&e.every(id=>typeof id==='string')))return fail('INVALID_EAVES');
  const incidence=new Map();
  model.faces.forEach((f,i)=>f.forEach((a,j)=>{const b=f[(j+1)%f.length],key=edgeKey(a,b);if(!incidence.has(key))incidence.set(key,[]);incidence.get(key).push({a,b,face:i});}));
  const faces=[];let totalLength=0;
  for(let fi=0;fi<model.faces.length;fi++){
    const ids=model.faces[fi],eave=eaves[fi],[aid,bid]=eave;
    if(aid===bid||!ids.includes(aid)||!ids.includes(bid))return fail('EAVE_VERTEX_NOT_IN_FACE');
    const edge=incidence.get(edgeKey(aid,bid));
    if(!edge)return fail('EAVE_EDGE_NOT_FOUND');if(edge.length!==1)return fail('EAVE_NOT_EXTERNAL');
    if(![...model.vertices[aid],...model.vertices[bid]].every(safe))return fail('CHART_NOT_PROVEN','DRAFT','eaves['+fi+']');
    const a=model.vertices[aid].map(Q),b=model.vertices[bid].map(Q),dx=sub(b[0],a[0]),dy=sub(b[1],a[1]);
    if(cmp(a[2],b[2])!==0||(dx.n===0n)===(dy.n===0n))return fail('CHART_NOT_PROVEN','DRAFT','eaves['+fi+']');
    const axis=dx.n!==0n?0:1,other=1-axis,dir=cmp(b[axis],a[axis])>0?1n:-1n,width=mul(sub(b[axis],a[axis]),Q(dir));
    const nonEave=ids.map(id=>model.vertices[id].map(Q)).filter(p=>cmp(p[other],a[other])!==0);
    if(!nonEave.length)return fail('CHART_NOT_PROVEN','DRAFT');
    const inward=cmp(nonEave[0][other],a[other])>0?1n:-1n;
    if(nonEave.some(p=>cmp(mul(sub(p[other],a[other]),Q(inward)),Q(0))<=0))return fail('EAVE_INTERIOR_SIDE_CONFLICT');
    const poly=ids.map(id=>{const p=model.vertices[id].map(Q);return {u:mul(sub(p[axis],a[axis]),Q(dir)),w:mul(sub(p[other],a[other]),Q(inward))};});
    const sample=nonEave[0],run=mul(sub(sample[other],a[other]),Q(inward)),rise=sub(sample[2],a[2]),runSquared=mul(run,run),factor=div(add(runSquared,mul(rise,rise)),runSquared);
    const min=poly.reduce((v,p)=>cmp(p.u,v)<0?p.u:v,poly[0].u),max=poly.reduce((v,p)=>cmp(p.u,v)>0?p.u:v,poly[0].u);
    const span=sub(max,min),count=(span.n+1100n*span.d-1n)/(1100n*span.d);
    if(count>128n||count<=0n||[min,max].some(v=>v.n>BigInt(Number.MAX_SAFE_INTEGER)||v.n< -BigInt(Number.MAX_SAFE_INTEGER)))return fail('STRIP_RESOURCE_LIMIT');
    const faceId='F'+(fi+1),strips=[];
    const toXY=p=>{const xy=[0,0];xy[axis]=number(add(a[axis],mul(Q(dir),p.u)));xy[other]=number(add(a[other],mul(Q(inward),p.w)));return xy;};
    for(let j=0;j<Number(count);j++){
      const lo=add(min,Q(j*1100)),end=add(lo,Q(1100)),hi=cmp(end,max)>0?max:end;
      const clipped=clip(clip(poly,lo,true),hi,false),ar=area(clipped);if(ar.n===0n)continue;
      const maxW=clipped.reduce((v,p)=>cmp(p.w,v)>0?p.w:v,Q(0)),sq=mul(mul(maxW,maxW),factor),rounded=ceilingLength(sq);
      if(!safe(rounded)||!Number.isFinite(number(sq)))return fail('NUMERIC_RANGE');
      const anchored=cmp(lo,Q(0))>=0&&cmp(hi,width)<=0;
      const polygonXY=clipped.map(toXY),id=faceId+'-S'+(j+1);
      strips.push({id,faceId,number:j+1,uMm:[number(lo),number(hi)],coverageWidthMm:number(sub(hi,lo)),polygonUw:clipped.map(pointDto),polygonXY,
        labelXY:[polygonXY.reduce((s,p)=>s+p[0],0)/polygonXY.length,polygonXY.reduce((s,p)=>s+p[1],0)/polygonXY.length],
        projectedAreaMm2:dto(ar),requiredLengthSquaredMm2:dto(sq),requiredLengthMm:Math.sqrt(number(sq)),roundedLengthMm:rounded,eaveAnchorageProven:anchored,
        diagnostics:anchored?[]:['EAVE_ANCHORAGE_NOT_PROVEN']});totalLength+=rounded;
    }
    if(strips.some(s=>!s.eaveAnchorageProven))diagnostics.push({code:'EAVE_ANCHORAGE_NOT_PROVEN',path:faceId,message:faceId+': контур выходит за поперечный диапазон карниза; опирание не подтверждено.'});
    const face={id:faceId,name:'Скат '+(fi+1),vertexIds:ids,eave,axis:{uAxis:axis===0?'X':'Y',uSign:Number(dir),inwardSign:Number(inward)},polygonUw:poly.map(pointDto),polygonXY:poly.map(toXY),vScaleSquared:dto(factor),projectedAreaMm2:dto(area(poly)),trueAreaM2:geometry.faces[fi].areaM2,strips};
    const validation=validateFaceLayout(face);if(!validation.coverageProven)return fail('COVERAGE_NOT_PROVEN:'+validation.code);
    face.validation=validation;faces.push(face);
  }
  const stripCount=faces.reduce((s,f)=>s+f.strips.length,0);
  const edges=[...incidence.values()].map(e=>({vertexIds:[e[0].a,e[0].b],kind:e.length===1?'EXTERIOR':model.vertices[e[0].a][2]===model.vertices[e[0].b][2]?'RIDGE':'HIP',xy:[model.vertices[e[0].a].slice(0,2),model.vertices[e[0].b].slice(0,2)]}));
  const summary={roofAreaM2:geometry.areaM2,projectedAreaM2:standalone?geometry.areaM2:geometry.projectedAreaM2,stripCount,runningMetres:totalLength/1000,virtualBlankAreaM2:totalLength*1150/1e6};
  if(!Object.values(summary).every(Number.isFinite)||!safe(totalLength)||faces.reduce((s,f)=>s+f.validation.roundedLengthSumMm,0)!==totalLength)return fail('SUMMARY_NOT_PROVEN');
  const xy=Object.values(model.vertices),xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1]),bounds={minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)};
  const w=bounds.maxX-bounds.minX,h=bounds.maxY-bounds.minY,pad=Math.max(w,h)*.1,fontSize=Math.max(w,h)/44;
  const drawing={viewBox:[bounds.minX-pad,bounds.minY-pad,w+2*pad,h+2*pad],fontSize,faceFontSize:fontSize*1.05};
  for(const f of faces){const s=f.strips[Math.floor(f.strips.length/2)];f.labelXY=[s.labelXY[0],s.labelXY[1]+fontSize*1.8];}
  return freeze({version:'MULTI_SLOPE_POC_05_V1',status:'DRAFT',usage:'TEST_ONLY',orderExportAllowed:false,profile:VIRTUAL_PROFILE,input:{model,eaves},geometry,faces,edges,bounds,drawing,summary,validation:{coverageProven:true},diagnostics});
}
