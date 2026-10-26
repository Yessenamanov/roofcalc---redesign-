// Required cover is a separate surface subset. Measured vertices/topology stay
// owned by the accepted connected-roof adapter and protected POC modules.
import {calculateConnectedRoofDraft, ConnectedInputError} from './connected-roof-draft.mjs';
import {isPhysicalDTO, freezeSnapshot} from '../poc/physical-sheet-validator.mjs';

export class RequiredCoverInputError extends ConnectedInputError {
  constructor(message,field,status='INVALID',code='INVALID_REQUIRED_COVER'){
    super(message,field,status);this.name='RequiredCoverInputError';this.code=code;
  }
}
const fail=(message,field,status,code)=>{throw new RequiredCoverInputError(message,field,status,code);};
const keys=(v,expected)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===expected.slice().sort().join();
const gcd=(a,b)=>{a=a<0n?-a:a;while(b)[a,b]=[b,a%b];return a;};
function q(n,d=1n){if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return {n:n/g,d:d/g};}
const Q=n=>q(BigInt(n)),add=(a,b)=>q(a.n*b.d+b.n*a.d,a.d*b.d),sub=(a,b)=>q(a.n*b.d-b.n*a.d,a.d*b.d),
  mul=(a,b)=>q(a.n*b.n,a.d*b.d),div=(a,b)=>q(a.n*b.d,a.d*b.n),neg=a=>q(-a.n,a.d),
  cmp=(a,b)=>a.n*b.d-b.n*a.d,num=a=>Number(a.n)/Number(a.d),parse=a=>q(BigInt(a.n),BigInt(a.d)),dto=a=>({n:String(a.n),d:String(a.d)});
function decimalQ(value){
  const [mantissa,exp='0']=String(value).toLowerCase().split('e'),[whole,fraction='']=mantissa.split('.');
  const exponent=Number(exp)-fraction.length,n=BigInt(whole+fraction);
  return exponent>=0?q(n*10n**BigInt(exponent)):q(n,10n**BigInt(-exponent));
}
function dimension(s,field){
  if(typeof s!=='string'||s.length>32||!/^\d+(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i.test(s)||!Number.isFinite(Number(s))||Number(s)<0||Number(s)>100000||
    Number(s)===0&&/[1-9]/.test(s.split(/[eE]/)[0]))
    fail('Параметр '+field+': введите неотрицательные миллиметры до 100 000.',field);
  return Number(s);
}
const same=(a,b)=>cmp(a[0],b[0])===0n&&cmp(a[1],b[1])===0n;
const clean=p=>p.filter((a,i)=>!same(a,p[(i+p.length-1)%p.length]));
function signedArea(p){let v=Q(0);for(let i=0;i<p.length;i++){const b=p[(i+1)%p.length];v=add(v,sub(mul(p[i][0],b[1]),mul(b[0],p[i][1])));}return div(v,Q(2));}
const abs=a=>a.n<0n?neg(a):a;
const evalLine=(line,p)=>add(add(mul(line.a,p[0]),mul(line.b,p[1])),line.c);
// All half-plane predicates, intersections and area arithmetic below are exact
// rational operations. Only the explicitly bounded radical offset conversion
// and final Number serialisation are inexact; no construction/mounting epsilon.
function clip(poly,line){
  const out=[];if(!poly.length)return out;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],da=evalLine(line,a),db=evalLine(line,b),ai=da.n>=0n,bi=db.n>=0n;
    if(ai)out.push(a);
    if(ai!==bi){const t=div(da,sub(da,db));out.push(a.map((v,j)=>add(v,mul(t,sub(b[j],v)))));}
  }
  return clean(out);
}
function intersection(a,b){
  const det=sub(mul(a.a,b.b),mul(b.a,a.b));if(!det.n)return null;
  return [div(sub(mul(a.b,b.c),mul(b.b,a.c)),det),div(sub(mul(a.c,b.a),mul(b.c,a.a)),det)];
}
function halfPlanePolygon(lines){
  const points=[];for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){const p=intersection(lines[i],lines[j]);if(p)points.push(p);}
  if(!points.length)return [];
  // Every bounded feasible vertex is one of the pair intersections. This exact
  // bounding rectangle therefore contains the whole bounded solution, without
  // an arbitrary world-size constant or clipping tolerance.
  const min=j=>points.reduce((v,p)=>cmp(p[j],v)<0n?p[j]:v,points[0][j]),max=j=>points.reduce((v,p)=>cmp(p[j],v)>0n?p[j]:v,points[0][j]);
  const x0=sub(min(0),Q(1)),x1=add(max(0),Q(1)),y0=sub(min(1),Q(1)),y1=add(max(1),Q(1));
  let poly=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  for(const line of lines)poly=clip(poly,line);
  return clean(poly);
}
function chartFor(base,drawing){
  const vertices=base.geometryInput.model.vertices,[a,b]=drawing.eave.map(id=>vertices[id]),axis=a[0]!==b[0]?0:1,other=1-axis,dir=Math.sign(b[axis]-a[axis]);
  const top=drawing.vertexIds.map(id=>vertices[id]).find(p=>p[other]!==a[other]),run=Math.abs(top[other]-a[other]),rise=top[2]-a[2],inward=Math.sign(top[other]-a[other]);
  const scale=Math.sqrt(num(parse(drawing.vScaleSquared))),surfaceHeight=run*scale;
  return {axis,other,dir,inward,origin:a,run,rise,scale,surfaceHeight,
    to3d:([u,w])=>{const p=[...a];p[axis]+=u*dir;p[other]+=w*inward;p[2]+=w*rise/run;return p;}};
}
function hasRidge(base,id){return base.edges.some(e=>e.kind==='RIDGE'&&e.faceIds.includes(id));}
function compatibleBoundary(base,eave,ridge){
  const charts=base.drawings.map(d=>chartFor(base,d)),reference=charts[0];
  return {faces:Object.fromEntries(base.drawings.map((d,i)=>[d.faceId,{eaveMm:String(eave*(charts[i].surfaceHeight/reference.surfaceHeight)),ridgeMm:hasRidge(base,d.faceId)?String(ridge):'0'}]))};
}
// Convenience for the single UI control: eave is the surface release of F1;
// all other releases correspond to the same 3D vertical lowering. This is not
// a common plan offset and not an invented common surface release.
export function boundaryFromEave(roofRaw,eaveMm,ridgeMm='0'){
  const eave=dimension(eaveMm,'eaveMm'),ridge=dimension(ridgeMm,'ridgeMm'),base=calculateConnectedRoofDraft(roofRaw);
  const boundary=compatibleBoundary(base,eave,ridge);
  for(const [id,v]of Object.entries(boundary.faces))dimension(v.eaveMm,id+'.eaveMm');
  return freezeSnapshot(boundary);
}

export function calculateRequiredCover(roofRaw,boundaryRaw){
  const base=calculateConnectedRoofDraft(roofRaw),faceIds=base.drawings.map(d=>d.faceId);
  if(!isPhysicalDTO(boundaryRaw)||!keys(boundaryRaw,['faces'])||!keys(boundaryRaw.faces,faceIds))
    fail('Нужны параметры покрытия каждого ската без пропущенных или дополнительных полей.','boundary');
  const drawings=[],faces=[],diagnostics=[],charts=new Map();let roofAreaMm2=0,coverAreaMm2=0,numericLengthErrorBoundMm=0,numericAreaErrorBoundMm2=0;
  for(const original of base.drawings){
    const id=original.faceId,raw=boundaryRaw.faces[id];
    if(!keys(raw,['eaveMm','ridgeMm']))fail(id+': нужны только карнизный выпуск и отступ конька.','boundary.faces.'+id);
    const eaveMm=dimension(raw.eaveMm,id+'.eaveMm'),ridgeMm=dimension(raw.ridgeMm,id+'.ridgeMm'),ridgeApplicable=hasRidge(base,id),chart=chartFor(base,original);
    charts.set(id,chart);
    if(!ridgeApplicable&&ridgeMm!==0)fail(id+': у ската нет горизонтального ребра RIDGE; отступ от фиктивного конька недопустим.',id+'.ridgeMm','UNSUPPORTED','RIDGE_NOT_PRESENT');
    if(ridgeMm>=chart.surfaceHeight)fail(id+': отступ от конька должен быть меньше исходной высоты ската по поверхности.',id+'.ridgeMm','UNSUPPORTED','RIDGE_REMOVES_MEASURED_FACE');
    const polygon=original.polygonUw.map(p=>p.map(parse)),orientation=signedArea(polygon).n>0n?Q(1):Q(-1),lines=[];
    let maxDxDw=1;
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],dx=sub(b[0],a[0]),dy=sub(b[1],a[1]);
      const vertexIds=[original.vertexIds[i],original.vertexIds[(i+1)%polygon.length]],edge=base.edges.find(e=>vertexIds.every(v=>e.vertexIds.includes(v)));
      if(dy.n)maxDxDw=Math.max(maxDxDw,Math.abs(num(div(dx,dy))));
      if(vertexIds.every(v=>original.eave.includes(v)))lines.push({a:Q(0),b:Q(1),c:decimalQ(eaveMm/chart.scale),kind:'EAVE'});
      else if(edge.kind==='RIDGE')lines.push({a:Q(0),b:Q(-1),c:sub(a[1],decimalQ(ridgeMm/chart.scale)),kind:'RIDGE'});
      else lines.push({a:mul(orientation,neg(dy)),b:mul(orientation,dx),c:mul(orientation,sub(mul(dy,a[0]),mul(dx,a[1]))),kind:edge.kind});
    }
    let coverPlan=halfPlanePolygon(lines);
    if(coverPlan.length<3||signedArea(coverPlan).n===0n)fail(id+': параметры удалили полезную площадь покрытия.',id,'UNSUPPORTED','EMPTY_REQUIRED_COVER');
    // Preserve zero-boundary identity, including vertex order, byte-for-byte.
    if(eaveMm===0&&ridgeMm===0)coverPlan=polygon;
    const surface=p=>p.map(v=>[num(v[0]),num(v[1])*chart.scale]),measuredPolygon=surface(polygon),coverPolygon=surface(coverPlan);
    const xs=coverPolygon.map(p=>p[0]),ys=coverPolygon.map(p=>p[1]),cover={x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
    const measuredArea=num(abs(signedArea(polygon)))*chart.scale,requiredArea=num(abs(signedArea(coverPlan)))*chart.scale;
    // Conservative forward error budget: fewer than 256 floating operations per
    // vertex/3D image, sqrt/division/decimal roundtrip included. Exact rational
    // clipping adds no rounding. The run ratio is the condition number of the
    // moved horizontal-line / unchanged diagonal-line intersection. 512 eps
    // covers both operands of shared-endpoint comparisons. This is arithmetic
    // roundoff in millimetres, never a survey or installation tolerance.
    const magnitude=Math.max(1,...coverPolygon.flat().map(Math.abs),...measuredPolygon.flat().map(Math.abs),...chart.origin.map(Math.abs));
    const condition=Math.max(1,maxDxDw,chart.scale,Math.abs(chart.rise/chart.run));
    const lengthBound=512*Number.EPSILON*magnitude*condition;
    const areaBound=16*coverPlan.length*lengthBound*Math.max(1,cover.width,cover.height)+512*Number.EPSILON*Math.max(1,measuredArea,requiredArea);
    numericLengthErrorBoundMm=Math.max(numericLengthErrorBoundMm,lengthBound);numericAreaErrorBoundMm2+=areaBound;
    if(![...coverPolygon.flat(),measuredArea,requiredArea,lengthBound,areaBound].every(Number.isFinite)||requiredArea<=areaBound)
      fail(id+': численная точность недостаточна для положительной площади покрытия.',id,'UNSUPPORTED','NUMERIC_CONDITION_NOT_PROVEN');
    const boundary={eaveMm,ridgeMm,ridgeApplicable};
    drawings.push({faceId:id,measuredPolygon,coverPolygon,coverPolygonUw:coverPlan.map(p=>p.map(dto)),cover,vertexIds:original.vertexIds,eave:original.eave,
      vScaleSquared:original.vScaleSquared,boundary,source:'USER_BOUNDARY_SURFACE_MM; ORIGINAL_PLANE_INTERSECTIONS; EXACT_RATIONAL_HALF_PLANES',
      validation:{numericLengthErrorBoundMm:lengthBound,numericAreaErrorBoundMm2:areaBound}});
    faces.push({faceId:id,metrics:{roofAreaMm2:measuredArea,coverAreaMm2:requiredArea}});roofAreaMm2+=measuredArea;coverAreaMm2+=requiredArea;
    if(ridgeMm>0)diagnostics.push({code:'INTENTIONAL_RIDGE_SETBACK',faceId:id,message:id+': покрытие заканчивается за '+ridgeMm+' мм до настоящего конька по поверхности. Укороченные верхние участки HIP могут не совпадать с соседним скатом: это заданный открытый участок у конька, исходные плоскости и HIP не изменены.'});
  }
  const sharedEdges=[];
  for(const edge of base.edges.filter(e=>e.faceIds.length===2)){
    if(edge.kind==='RIDGE'){sharedEdges.push({edgeId:edge.id,kind:edge.kind,faceIds:edge.faceIds,policy:'PER_FACE_INTENTIONAL_RIDGE_SETBACK'});continue;}
    if(edge.kind!=='HIP')fail('Неподдержанное общее ребро покрытия.',edge.id,'UNSUPPORTED','UNKNOWN_SHARED_EDGE');
    const points=edge.vertexIds.map(id=>base.geometryInput.model.vertices[id]).sort((a,b)=>a[2]-b[2]),[bottom,top]=points;
    if(bottom[2]!==0||top[2]<=0)fail('Общий HIP не имеет доказанного карнизного конца.',edge.id,'UNSUPPORTED','HIP_ENDPOINT_NOT_PROVEN');
    const endpoints=edge.faceIds.map(id=>{
      const d=drawings.find(f=>f.faceId===id),chart=charts.get(id),t=-d.boundary.eaveMm/chart.surfaceHeight;
      return bottom.map((v,j)=>v+t*(top[j]-v));
    });
    const distance=Math.hypot(...endpoints[0].map((v,j)=>v-endpoints[1][j]));
    const bound=edge.faceIds.reduce((sum,id)=>sum+drawings.find(d=>d.faceId===id).validation.numericLengthErrorBoundMm,0);
    if(distance>bound){
      const error=new RequiredCoverInputError(edge.id+': карнизные выпуски соседних скатов дают разные общие 3D-углы. Нужны выпуски с одинаковым вертикальным понижением; используйте связный выпуск.',edge.id,'UNSUPPORTED','INCOMPATIBLE_HIP_EAVES');
      error.compatibleBoundary=freezeSnapshot(compatibleBoundary(base,drawings[0].boundary.eaveMm,drawings[0].boundary.ridgeMm));throw error;
    }
    sharedEdges.push({edgeId:edge.id,kind:edge.kind,faceIds:edge.faceIds,eaveEndpoints3D:endpoints,endpointDistanceMm:distance,numericLengthErrorBoundMm:bound,
      policy:'UNCHANGED_PLANE_INTERSECTION; MATCHED_EAVE_ENDPOINTS; PER_FACE_RIDGE_TRUNCATION'});
  }
  return freezeSnapshot({kind:'REQUIRED_COVER_DRAFT',status:'DRAFT',factoryStatus:'UNVERIFIED_PROFILE',orderExportAllowed:false,
    input:{roof:structuredClone(roofRaw),boundary:structuredClone(boundaryRaw)},geometryInput:base.geometryInput,edges:base.edges,drawings,faces,sharedEdges,
    metrics:{roofAreaMm2,coverAreaMm2},diagnostics,
    validation:{sharedTopologyProven:true,originalGeometryPreserved:true,numericLengthErrorBoundMm,numericAreaErrorBoundMm2,
      arithmetic:'EXACT_RATIONAL_PLAN_CLIPPING; BOUNDED_IEEE754_RADICAL_OFFSETS_AND_SURFACE_SERIALIZATION'},
    source:'Параметры покрытия заданы по поверхности. Исходная измеренная крыша сохранена. Выпуски, отступы и монтаж exact SKU не подтверждены.'});
}
