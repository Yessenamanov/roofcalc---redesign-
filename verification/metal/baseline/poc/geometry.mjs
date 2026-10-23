// Geometry POC only. No factory, installation or order authority.
const finite = x => typeof x === 'number' && Number.isFinite(x);
const positive = x => finite(x) && x > 0;
const missing = x => x === null || x === undefined || x === 'UNKNOWN';
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x)
  && [Object.prototype,null].includes(Object.getPrototypeOf(x));
const shapeNames = ['TRIANGLE','RECTANGLE','TRAPEZOID'];
const vertexName = x => typeof x === 'string' && x.trim() !== '';
// Computational budgets, not limits on the physical size of a roof.
const MAX_ARRAY = 1024, MAX_VERTICES = 16;
function denseArray(x,max=MAX_ARRAY) {
  if(!Array.isArray(x) || Object.getPrototypeOf(x)!==Array.prototype || x.length>max) return false;
  for(let j=0;j<x.length;j++) if(!Object.hasOwn(x,j)) return false;
  return Object.keys(x).length===x.length;
}
const finiteTree = x => typeof x==='number' ? finite(x)
  : x && typeof x==='object' ? Object.values(x).every(finiteTree) : true;
function result(geometryStatus,diagnostic=null,data={}) {
  if(!finiteTree(data)) return result('INVALID','NUMERIC_RANGE');
  return {...canonicalDto(data),geometryStatus,diagnostic,
    orderStatus:geometryStatus==='GEOMETRY_VALID'?'UNVERIFIED_PROFILE':geometryStatus,
    orderExportAllowed:false};
}
// JSON has one zero; canonicalise output -0 without modifying caller data.
const canonicalDto=x=>typeof x==='number'?(x===0?0:x):Array.isArray(x)?x.map(canonicalDto):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,canonicalDto(v)])):x;
const invalid=(code,data)=>result('INVALID',code,data);
const draft=(code,data)=>result('DRAFT',code,data);
const valid=data=>result('GEOMETRY_VALID',null,data);
function category(code,status) {
  // Duplicate indices and forbidden edge incidence are structural conflicts.
  if(['REPEATED_VERTEX','NON_MANIFOLD_EDGE'].includes(code)) return 0;
  if(/DECLARED_.*REFUTED/.test(code)) return 1;
  if(/NUMERIC/.test(code)) return 3;
  if(status==='INVALID') return diagnosticOrder.includes(code)||['SHARED_EDGE_CONFLICT','VERTEX_Z_CONFLICT','NEGATIVE_WIDTH_REMNANT','STRIP_ZERO_AREA_INTERSECTION'].includes(code)?2:0;
  return /PROVENANCE|FLAG|ORIENTATION|REMEASURED|NOT_PROVEN/.test(code)?4:5;
}
const issue=(status,code,path)=>({status,code,path,category:category(code,status)});
// Stable rule order preserves the original candidate diagnostics when several
// dependent topology failures follow from the same defect.
const diagnosticOrder=['REPEATED_VERTEX','ZERO_AREA_FACE','NON_COPLANAR_FACE','SELF_INTERSECTION',
  'UNSUPPORTED_NONCONVEX_FACE','UNSUPPORTED_QUADRILATERAL','UNUSED_VERTEX','NON_MANIFOLD_EDGE',
  'SHARED_EDGE_DIRECTION_CONFLICT','DISCONNECTED_FACES','DEGENERATE_PLAN_PROJECTION',
  'POSITIVE_PROJECTION_OVERLAP','INVERTED_PLAN_FACE','DUPLICATE_PLAN_VERTEX',
  'UNREPRESENTED_PLAN_INTERSECTION','NON_SIMPLE_BOUNDARY','BOUNDARY_NOT_CLOSED',
  'PLAN_HOLE_OR_MULTIPLE_BOUNDARIES','SELF_INTERSECTING_BOUNDARY','NON_DISK_TOPOLOGY'];
const diagnosticRank=code=>{const j=diagnosticOrder.indexOf(code);return j<0?diagnosticOrder.length:j;};
function report(issues) {
  if(!issues.length) return null;
  const unique=[...new Map(issues.map(x=>[JSON.stringify([x.status,x.code,x.path]),x])).values()];
  const sorted=unique.sort((a,b)=>(a.status==='INVALID'?0:1)-(b.status==='INVALID'?0:1)
    || a.category-b.category || diagnosticRank(a.code)-diagnosticRank(b.code) || (a.path<b.path?-1:a.path>b.path?1:0)
    || (a.code<b.code?-1:a.code>b.code?1:0));
  return result(sorted[0].status,sorted[0].code,{diagnostics:sorted.map(x=>({code:x.code,path:x.path}))});
}
const fromResult=(r,path)=>r.geometryStatus==='GEOMETRY_VALID'?null:issue(r.geometryStatus,r.diagnostic,path);
function unknownFields(x,allowed,path,issues) {
  if(!record(x)) return;
  let count=0;
  for(const key in x) if(Object.hasOwn(x,key)) {
    if(++count>64) {issues.push(issue('INVALID','INPUT_RESOURCE_LIMIT',path));return;}
    if(!allowed.includes(key)) issues.push(issue('INVALID','UNKNOWN_INPUT_FIELD',path?path+'.'+key:key));
  }
}
function dto(x,depth=0,budget={left:4096}) {
  if(--budget.left<0 || depth>12) return false;
  if(x===null || typeof x==='string' || typeof x==='boolean' || finite(x)) return true;
  if(Array.isArray(x)) return denseArray(x) && x.every(v=>dto(v,depth+1,budget));
  return record(x) && Object.keys(x).length<=64 && Object.values(x).every(v=>dto(v,depth+1,budget));
}
function numberField(x,key,issues,{required=true,kind='positive',missingCode='MISSING_MEASUREMENT',badCode='INVALID_MEASUREMENT',path=key}={}) {
  if(!Object.hasOwn(x,key) && !required) return;
  const value=x[key];
  if(missing(value)) issues.push(issue('DRAFT',missingCode,path));
  else if(!finite(value) || (kind==='positive'&&value<=0) || (kind==='nonnegative'&&value<0))
    issues.push(issue('INVALID',badCode,path));
}
const flagNames={
  shape_known:'INVALID_SHAPE_KNOWN_FLAG',exact_measurements:'INVALID_EXACT_MEASUREMENTS_FLAG',
  known_parallel_bases:'INVALID_KNOWN_PARALLEL_BASES_FLAG',
  explicit_shape_change_confirmed:'INVALID_EXPLICIT_SHAPE_CHANGE_CONFIRMED_FLAG',
  lateral_boundary_control:'INVALID_LATERAL_BOUNDARY_CONTROL_FLAG',
  roof_is_existing:'INVALID_EXISTING_ROOF_FLAG',existingRoof:'INVALID_EXISTING_ROOF_FLAG',
  only_old_documented_plan:'INVALID_ONLY_OLD_DOCUMENTED_PLAN_FLAG',
  current_site_measurement:'INVALID_CURRENT_SITE_MEASUREMENT_FLAG',
  currentSiteMeasurement:'INVALID_CURRENT_SITE_MEASUREMENT_FLAG',
  orientationKnown:'INVALID_ORIENTATION_KNOWN_FLAG',independentControl:'INVALID_INDEPENDENT_CONTROL_FLAG',
};
function flagIssues(x,keys,path='') {
  return keys.filter(k=>Object.hasOwn(x,k)&&typeof x[k]!=='boolean')
    .map(k=>issue('DRAFT',flagNames[k],path?path+'.'+k:k));
}
function coordinateIssues(p,path,code='INVALID_FACE_INPUT',dim=3) {
  if(!denseArray(p,dim)||p.length!==dim) return [issue('INVALID',code,path)];
  const issues=[];
  p.forEach((x,j)=>{
    if(missing(x)) issues.push(issue('DRAFT','MISSING_MEASUREMENT',path+'['+j+']'));
    else if(!finite(x)) issues.push(issue('INVALID','NON_FINITE_COORDINATE',path+'['+j+']'));
  });
  return issues;
}
function faceIssues(points,path='points',dim=3) {
  if(missing(points)) return [issue('DRAFT','ROOF_CONTOUR_UNKNOWN',path)];
  if(!denseArray(points,5)) return [issue('INVALID','INVALID_FACE_INPUT',path)];
  if(points.length===5) return [issue('INVALID','UNSUPPORTED_PENTAGON_FACE',path)];
  if(![3,4].includes(points.length)) return [issue('INVALID',dim===2?'INVALID_FACE_INPUT':'UNSUPPORTED_FACE',path)];
  const issues=points.flatMap((p,j)=>coordinateIssues(p,path+'['+j+']','INVALID_FACE_INPUT',dim));
  if(!issues.some(x=>x.status==='INVALID')) issues.push(...independentFaceIssues(points,undefined,path,dim));
  return issues;
}
const sub=(a,b)=>a.map((x,j)=>x-b[j]);
const dot=(a,b)=>a.reduce((s,x,j)=>s+x*b[j],typeof a[0]==='bigint'?0n:0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const zero=a=>a.every(x=>x===0n);
const abs=x=>x<0n?-x:x;
const sign=x=>x>0n?1:x<0n?-1:0;
const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

// Exact rational arithmetic on represented IEEE-754 inputs. Internal BigInts
// never enter a public result. Division is used by exact strip intersections.
const bitsView=new DataView(new ArrayBuffer(8));
function gcd(a,b) { a=abs(a); while(b!==0n) {const t=a%b;a=b;b=t;} return a; }
function rat(n,d=1n) {
  if(d<0n) {n=-n;d=-d;}
  if(n===0n) return {n:0n,d:1n};
  const g=gcd(n,abs(d));return {n:n/g,d:d/g};
}
function R(x) {
  bitsView.setFloat64(0,x);
  const bits=bitsView.getBigUint64(0),e=Number((bits>>52n)&2047n),f=bits&((1n<<52n)-1n);
  const n=(e?(1n<<52n)|f:f)*(bits>>63n?-1n:1n),power=e?e-1075:-1074;
  return power>=0?rat(n<<BigInt(power)):rat(n,1n<<BigInt(-power));
}
const addR=(a,b)=>rat(a.n*b.d+b.n*a.d,a.d*b.d);
const negR=a=>({n:-a.n,d:a.d});
const subR=(a,b)=>addR(a,negR(b));
const mulR=(a,b)=>rat(a.n*b.n,a.d*b.d);
const divR=(a,b)=>rat(a.n*b.d,a.d*b.n);
const cmpR=(a,b)=>sign(a.n*b.d-b.n*a.d);
const absR=a=>({n:abs(a.n),d:a.d});
const sumR=a=>a.reduce(addR,rat(0n));
const dotR=(a,b)=>sumR(a.map((x,j)=>mulR(x,b[j])));
const subRvec=(a,b)=>a.map((x,j)=>subR(x,b[j]));
const crossR=(a,b)=>[
  subR(mulR(a[1],b[2]),mulR(a[2],b[1])),
  subR(mulR(a[2],b[0]),mulR(a[0],b[2])),
  subR(mulR(a[0],b[1]),mulR(a[1],b[0])),
];
function nextUp(x) {
  if(x===0) return Number.MIN_VALUE;
  bitsView.setFloat64(0,x);let b=bitsView.getBigUint64(0);
  b+=x>0?1n:-1n;bitsView.setBigUint64(0,b);return bitsView.getFloat64(0);
}
const nextDown=x=>-nextUp(-x);
function exponentR(a) {
  const n=abs(a.n),d=a.d;
  let e=n.toString(2).length-d.toString(2).length;
  if((e>=0?n<(d<<BigInt(e)):(n<<BigInt(-e))<d)) e--;
  return e;
}
// Exact floor quantisation at the binary64 spacing: enclosing adjacent Numbers,
// including subnormals. A nonzero value below MIN_VALUE is deliberately refused.
function intervalR(a) {
  if(a.n===0n) return [0,0];
  if(a.n<0n) {const b=intervalR(negR(a));return b&&[-b[1],-b[0]];}
  const e=exponentR(a);
  if(e>1023 || e< -1074) return null;
  const k=Math.max(e-52,-1074);
  const n=k<0?a.n<<BigInt(-k):a.n,d=k>0?a.d<<BigInt(k):a.d;
  const q=n/d,lo=Number(q)*2**k,hi=n%d===0n?lo:nextUp(lo);
  return finite(lo)&&finite(hi)?[lo,hi]:null;
}
function sqrtR(a) {
  if(a.n<0n) return null;
  if(a.n===0n) return [0,0];
  const power=2*Math.floor(exponentR(a)/2);
  const scaled=power>=0?rat(a.n,a.d<<BigInt(power)):rat(a.n<<BigInt(-power),a.d);
  const small=intervalR(scaled);
  if(!small) return null;
  const guess=Math.sqrt(small[0])*2**(power/2);
  if(!positive(guess)) return null;
  let lo=guess,hi=guess;
  // Math.sqrt is merely a candidate. Exact squaring proves both bounds;
  // failure of the bounded bracketing search is a numeric refusal.
  for(let j=0;j<8 && cmpR(mulR(R(lo),R(lo)),a)>0;j++) lo=nextDown(lo);
  for(let j=0;j<8 && cmpR(mulR(R(hi),R(hi)),a)<0;j++) hi=nextUp(hi);
  if(!finite(lo)||!finite(hi)||cmpR(mulR(R(lo),R(lo)),a)>0||cmpR(mulR(R(hi),R(hi)),a)<0) return null;
  return [lo,hi];
}
function enclosure(low,high) {
  const a=intervalR(low),b=intervalR(high);return a&&b?[a[0],b[1]]:null;
}
const pointI=x=>[x,x];
const addI=(a,b)=>a&&b?enclosure(addR(R(a[0]),R(b[0])),addR(R(a[1]),R(b[1]))):null;
const subI=(a,b)=>a&&b?enclosure(subR(R(a[0]),R(b[1])),subR(R(a[1]),R(b[0]))):null;
function extremaR(values) {
  return values.reduce(([lo,hi],x)=>[cmpR(x,lo)<0?x:lo,cmpR(x,hi)>0?x:hi],[values[0],values[0]]);
}
function mulI(a,b) {
  if(!a||!b) return null;
  return enclosure(...extremaR(a.flatMap(x=>b.map(y=>mulR(R(x),R(y))))));
}
function divI(a,b) {
  if(!a||!b||(b[0]<=0&&b[1]>=0)) return null;
  return enclosure(...extremaR(a.flatMap(x=>b.map(y=>divR(R(x),R(y))))));
}
function sqrtI(a) {
  if(!a||a[0]<0) return null;
  const lo=sqrtR(R(a[0])),hi=sqrtR(R(a[1]));return lo&&hi?[lo[0],hi[1]]:null;
}
const sumI=a=>a.reduce(addI,[0,0]);
const dotI=(a,b)=>sumI(a.map((x,j)=>mulI(x,b[j])));
const crossI=(a,b)=>[
  subI(mulI(a[1],b[2]),mulI(a[2],b[1])),
  subI(mulI(a[2],b[0]),mulI(a[0],b[2])),
  subI(mulI(a[0],b[1]),mulI(a[1],b[0])),
];
const pickI=a=>a[0];
function accurateI(a,reference=a) {
  // Explicit computational domain: at least 32 relative bits for nonzero
  // published magnitudes. This is not a geometric/measurement epsilon.
  return a&&reference&&reference[0]>0 &&
    cmpR(subR(R(a[1]),R(a[0])),divR(R(reference[0]),rat(1n<<32n)))<=0;
}
function resolvedI(a) {
  if(!a) return false;
  if(a[0]===0&&a[1]===0) return true;
  return a[0]>0?accurateI(a):a[1]<0?accurateI([-a[1],-a[0]]):false;
}
function signedAreaR(p) {
  return sumR(p.map((a,j)=>{const b=p[(j+1)%p.length];return subR(mulR(a[0],b[1]),mulR(a[1],b[0]));}));
}
function areaVectorR(points) {
  const p=points.map(a=>a.map(R)),origin=p[0];
  const terms=p.slice(1,-1).map((a,j)=>crossR(subRvec(a,origin),subRvec(p[j+2],origin)));
  return [0,1,2].map(j=>sumR(terms.map(t=>t[j])));
}
function faceNumerics(points) {
  const av=areaVectorR(points),magnitude=sqrtR(dotR(av,av));
  if(!magnitude) return invalid('NUMERIC_RANGE');
  const area=divI(magnitude,pointI(2e6));
  if(!area) return invalid('NUMERIC_RANGE');
  if(!accurateI(area)) return invalid('NUMERIC_PRECISION_UNPROVEN');
  const first=subRvec(points[1].map(R),points[0].map(R));
  const length=sqrtR(dotR(first,first));
  if(!length) return invalid('NUMERIC_RANGE');
  const u=first.map(x=>divI(intervalR(x),length));
  const normal=av.map(x=>divI(intervalR(x),magnitude));
  if([...u,...normal].some(x=>!x)) return invalid('NUMERIC_RANGE');
  const v=crossI(normal,u);
  if(v.some(x=>!x)) return invalid('NUMERIC_RANGE');
  const uv=points.map(p=>{
    const d=subRvec(p.map(R),points[0].map(R)).map(intervalR);
    return [dotI(d,u),dotI(d,v)];
  });
  if(uv.flat().some(x=>!x)) return invalid('NUMERIC_RANGE');
  const localTwice=sumI(uv.map((a,j)=>{const b=uv[(j+1)%uv.length];return subI(mulI(a[0],b[1]),mulI(a[1],b[0]));}));
  const local=divI(localTwice,pointI(2e6));
  if(!accurateI(local,area)||local[1]<area[0]||local[0]>area[1]) return invalid('NUMERIC_PRECISION_UNPROVEN');
  const localUvMm=uv.map(p=>p.map(pickI));
  const roundedLocal=intervalR(divR(absR(signedAreaR(localUvMm.map(p=>p.map(R)))),R(2e6)));
  if(!roundedLocal||roundedLocal[0]<=0||!accurateI([Math.min(local[0],roundedLocal[0]),Math.max(local[1],roundedLocal[1])],area))
    return invalid('NUMERIC_PRECISION_UNPROVEN');
  return valid({areaM2:pickI(area),localAreaM2:pickI(roundedLocal),localUvMm,
    localFrame:{origin:[...points[0]],u:u.map(pickI),v:v.map(pickI),normal:normal.map(pickI)},
    numericBounds:{areaM2:area,localAreaM2:local,localUvMm:uv,localFrame:{u,v,normal}}});
}

// Exact predicates on represented IEEE-754 values: lift all coordinates to a
// common binary integer scale. No geometry epsilon, including fractional inputs.
function exactPoints(points) {
  const view = new DataView(new ArrayBuffer(8));
  const parts = points.flat().map(x => {
    view.setFloat64(0, x);
    const bits = view.getBigUint64(0);
    const exponent = Number((bits >> 52n) & 2047n);
    const fraction = bits & ((1n << 52n)-1n);
    const mantissa = (exponent ? (1n << 52n) | fraction : fraction) * (bits >> 63n ? -1n : 1n);
    return [mantissa, exponent ? exponent-1075 : -1074];
  });
  const scale = Math.min(...parts.filter(([n]) => n !== 0n).map(([, e]) => e), 0);
  let index = 0;
  return points.map(p => p.map(() => {
    const [n, e] = parts[index++];
    return n === 0n ? 0n : n << BigInt(e-scale);
  }));
}

const signedArea2 = p => p.reduce((s, a, i) => {
  const b = p[(i+1)%p.length];
  return s + a[0]*b[1]-a[1]*b[0];
}, 0n);

function onSegment(a, b, p) {
  return turn(a,b,p) === 0n && p.every((x,i) => x >= (a[i]<b[i]?a[i]:b[i]) && x <= (a[i]>b[i]?a[i]:b[i]));
}
function segmentsMeet(a,b,c,d) {
  const t = [turn(a,b,c),turn(a,b,d),turn(c,d,a),turn(c,d,b)];
  return (sign(t[0])*sign(t[1]) < 0 && sign(t[2])*sign(t[3]) < 0)
    || (t[0] === 0n && onSegment(a,b,c)) || (t[1] === 0n && onSegment(a,b,d))
    || (t[2] === 0n && onSegment(c,d,a)) || (t[3] === 0n && onSegment(c,d,b));
}
function simple(p) {
  for (let i=0;i<p.length;i++) for (let j=i+1;j<p.length;j++) {
    if (j === i+1 || (i === 0 && j === p.length-1)) continue;
    if (segmentsMeet(p[i],p[(i+1)%p.length],p[j],p[(j+1)%p.length])) return false;
  }
  return true;
}


// Convex separating-axis theorem, strict positive intersection. Exact integer
// projections distinguish touching boundaries from positive-area overlaps.
function overlap(a,b) {
  for (const p of [a,b]) for (let i=0;i<p.length;i++) {
    const d=sub(p[(i+1)%p.length],p[i]), axis=[-d[1],d[0]];
    const ranges=[a,b].map(q=>{
      const values=q.map(x=>dot(x,axis));
      return [values.reduce((x,y)=>x<y?x:y),values.reduce((x,y)=>x>y?x:y)];
    });
    if (ranges[0][1]<=ranges[1][0] || ranges[1][1]<=ranges[0][0]) return false;
  }
  return true;
}




function independentFaceIssues(points,declaredShape,path='points',dim=3) {
  if(!denseArray(points,4)||![3,4].includes(points.length)) return [];
  const issues=[],known=points.map((p,j)=>({p,j})).filter(({p})=>denseArray(p,dim)&&p.length===dim&&p.every(finite));
  for(let j=0;j<known.length;j++) for(let k=j+1;k<known.length;k++)
    if(known[j].p.every((x,index)=>x===known[k].p[index]))
      issues.push(issue('INVALID','REPEATED_VERTEX',path+'['+known[j].j+','+known[k].j+']'));
  if(declaredShape!==undefined&&shapeNames.includes(declaredShape)
    &&(declaredShape==='TRIANGLE'?points.length!==3:points.length!==4))
    issues.push(issue('INVALID','DECLARED_SHAPE_REFUTED',path));
  return issues;
}

function faceGeometry(points,declaredShape) {
  const schema=[...faceIssues(points),...independentFaceIssues(points,declaredShape)],found=report(schema);
  if(found) return found;
  if(new Set(points.map(p=>JSON.stringify(p))).size!==points.length) return invalid('REPEATED_VERTEX');
  const e=exactPoints(points);
  let n;
  for(let j=1;j<e.length-1;j++) {
    const c=cross(sub(e[j],e[0]),sub(e[j+1],e[0]));
    if(!zero(c)) {n=c;break;}
  }
  if(!n) return invalid('ZERO_AREA_FACE');
  if(e.some(p=>dot(n,sub(p,e[0]))!==0n)) return invalid('NON_COPLANAR_FACE');
  const dropped=n.map(abs).indexOf(n.map(abs).reduce((a,b)=>a>b?a:b));
  const flat=e.map(p=>p.filter((_,j)=>j!==dropped));
  if(!simple(flat)) return invalid('SELF_INTERSECTION');
  const turns=flat.map((p,j)=>sign(turn(p,flat[(j+1)%flat.length],flat[(j+2)%flat.length])));
  if(turns.includes(0)||turns.some(t=>t!==turns[0])) return invalid('UNSUPPORTED_NONCONVEX_FACE');
  let shape='TRIANGLE',needsDeclaration=false;
  if(e.length===4) {
    const sides=e.map((p,j)=>sub(e[(j+1)%4],p));
    const parallel=[zero(cross(sides[0],sides[2])),zero(cross(sides[1],sides[3]))];
    const rectangle=parallel[0]&&parallel[1]&&dot(sides[0],sides[1])===0n;
    if(!parallel[0]&&!parallel[1]) return invalid('UNSUPPORTED_QUADRILATERAL');
    shape=rectangle?'RECTANGLE':'TRAPEZOID';
    needsDeclaration=!rectangle&&parallel[0]&&parallel[1];
  }
  if(declaredShape!==undefined&&declaredShape!==shape) return invalid('DECLARED_SHAPE_REFUTED');
  if(needsDeclaration&&declaredShape===undefined) return draft('PARALLELOGRAM_REQUIRES_EXPLICIT_TRAPEZOID');
  const numerical=faceNumerics(points);
  return numerical.geometryStatus==='GEOMETRY_VALID'?{...numerical,shape}:numerical;
}
export function analyzeFace(points,options={}) {
  if(!record(options)) return invalid('INVALID_FACE_OPTIONS');
  const issues=[...faceIssues(points),...independentFaceIssues(points,options.declaredShape)];
  unknownFields(options,['declaredShape'],'options',issues);
  if(Object.hasOwn(options,'declaredShape')&&!shapeNames.includes(options.declaredShape))
    issues.push(issue('INVALID','INVALID_DECLARED_SHAPE','options.declaredShape'));
  return report(issues)??faceGeometry(points,options.declaredShape);
}
function faceFromUv(points,declaredShape) {
  return report([...faceIssues(points,'points',2),...independentFaceIssues(points,declaredShape,'points',2)])??faceGeometry(points.map(p=>[...p,0]),declaredShape);
}
const evidenceKeys=['classification','path','origin','method','source','uncertaintyMm',
  'orientationKnown','independentControl','existingRoof','currentSiteMeasurement'];
function provenanceSchemaIssues(evidence) {
  if(evidence===undefined||evidence===null) return [];
  if(!record(evidence)) return [issue('INVALID','INVALID_EVIDENCE_INPUT','options.evidence')];
  const issues=flagIssues(evidence,['existingRoof','currentSiteMeasurement','orientationKnown','independentControl'],'options.evidence');
  unknownFields(evidence,evidenceKeys,'options.evidence',issues);
  if(Object.hasOwn(evidence,'classification')&&evidence.classification!=='TEST_ONLY_EXACT')
    issues.push(issue('INVALID','INVALID_EVIDENCE_CLASSIFICATION','options.evidence.classification'));
  const knownText=x=>typeof x==='string'&&x.trim()!==''&&x.trim()!=='UNKNOWN';
  for(const key of ['path','origin','method','source']) if(Object.hasOwn(evidence,key)) {
    const value=evidence[key],path='options.evidence.'+key;
    if((value!==null&&typeof value==='object')||['function','symbol','bigint'].includes(typeof value)) {
      issues.push(issue('INVALID','INVALID_EVIDENCE_INPUT',path));continue;
    }
    const okay=key==='path'?['A','B','C'].includes(value)
      :key==='origin'?['measured','documented_plan','derived'].includes(value):knownText(value);
    if(!okay) issues.push(issue('DRAFT','MEASUREMENT_PROVENANCE_UNKNOWN',path));
  }
  if(Object.hasOwn(evidence,'uncertaintyMm')) {
    if(missing(evidence.uncertaintyMm)) issues.push(issue('DRAFT','MEASUREMENT_PROVENANCE_UNKNOWN','options.evidence.uncertaintyMm'));
    else if(!finite(evidence.uncertaintyMm)||evidence.uncertaintyMm<0)
      issues.push(issue('INVALID','INVALID_MEASUREMENT','options.evidence.uncertaintyMm'));
    else if(evidence.uncertaintyMm!==0)
      issues.push(issue('DRAFT','MEASUREMENT_GEOMETRY_NOT_PROVEN','options.evidence.uncertaintyMm'));
  }
  return issues;
}
function provenanceIssues(evidence,schema=provenanceSchemaIssues(evidence)) {
  const issues=[...schema];
  if(!record(evidence)) return issues.length?issues:[issue('DRAFT','MEASUREMENT_PROVENANCE_UNKNOWN','options.evidence')];
  // Current survey is an independent gate for every origin, including fixtures.
  // Absence means unconfirmed; a supplied bad type keeps its distinct flag code.
  if(evidence.existingRoof===true&&(!Object.hasOwn(evidence,'currentSiteMeasurement')||evidence.currentSiteMeasurement===false))
    issues.push(issue('DRAFT','EXISTING_ROOF_NOT_REMEASURED','options.evidence.currentSiteMeasurement'));
  if(schema.length) return issues;
  // The synthetic marker only supplies absent measurement sufficiency. All
  // present fields have already passed exactly the same schema guards.
  if(evidence.classification==='TEST_ONLY_EXACT') {
    if(evidence.orientationKnown===false) issues.push(issue('DRAFT','KEY_ORIENTATION_UNKNOWN','options.evidence.orientationKnown'));
    if(evidence.independentControl===false) issues.push(issue('DRAFT','MEASUREMENT_GEOMETRY_NOT_PROVEN','options.evidence.independentControl'));
    return issues;
  }
  if(['path','origin','method','source','uncertaintyMm'].some(k=>!Object.hasOwn(evidence,k)))
    issues.push(issue('DRAFT','MEASUREMENT_PROVENANCE_UNKNOWN','options.evidence'));
  if(evidence.orientationKnown!==true)
    issues.push(issue('DRAFT','KEY_ORIENTATION_UNKNOWN','options.evidence.orientationKnown'));
  if(evidence.independentControl!==true)
    issues.push(issue('DRAFT','MEASUREMENT_GEOMETRY_NOT_PROVEN','options.evidence.independentControl'));
  return issues;
}
function observationIssues(observations) {
  if(!denseArray(observations)) return [issue('INVALID','INVALID_OBSERVATIONS','options.observations')];
  const issues=[];
  observations.forEach((o,j)=>{
    const path='options.observations['+j+']';
    if(!record(o)||!vertexName(o.vertexId)||!Object.hasOwn(o,'coordinates')) {
      issues.push(issue('INVALID','INVALID_OBSERVATION_INPUT',path));return;
    }
    unknownFields(o,['vertexId','coordinates'],path,issues);
    issues.push(...coordinateIssues(o.coordinates,path+'.coordinates','INVALID_OBSERVATION_INPUT'));
  });
  return issues;
}
const modelMetadata=['id','kind','description','units','expected','rulesOrigin','orderExportAllowed'];
export function analyzeRoof(model,options={}) {
  if(!record(options)) return invalid('INVALID_ROOF_OPTIONS');
  const issues=[];
  unknownFields(options,['evidence','observations'],'options',issues);
  const evidenceSchema=provenanceSchemaIssues(options.evidence);
  const measurements=provenanceIssues(options.evidence,evidenceSchema);
  // A general survey error is not an independent interval on each coordinate.
  // Exact comparisons require the synthetic convention or complete zero-error
  // research evidence. Positive/unknown error never proves a nominal conflict.
  const proof=options.evidence;
  const exactObservations=record(proof)&&evidenceSchema.length===0
    &&(proof.classification==='TEST_ONLY_EXACT'||(proof.uncertaintyMm===0
      &&['path','origin','method','source'].every(k=>Object.hasOwn(proof,k))
      &&proof.orientationKnown===true&&proof.independentControl===true));
  // Structural options are checked even if the contour is absent.
  const observations=Object.hasOwn(options,'observations')?options.observations:[];
  const observationsOk=denseArray(observations);
  issues.push(...observationIssues(observations));
  if(missing(model)) return report([...issues,...measurements,issue('DRAFT','ROOF_CONTOUR_UNKNOWN','model')]);
  if(!record(model)) return report([...issues,...measurements,issue('INVALID','INVALID_ROOF_INPUT','model')]);
  unknownFields(model,['vertices','faces','declaredShapes',...modelMetadata],'model',issues);
  for(const key of modelMetadata) if(Object.hasOwn(model,key)&&!dto(model[key]))
    issues.push(issue('INVALID','INVALID_METADATA','model.'+key));
  // Metadata are accepted only as inert DTO in this research POC. Neither a
  // metadata value nor rulesOrigin establishes geometry, provenance or authority.
  const {vertices,faces}=model;
  const haveVertices=!missing(vertices),haveFaces=!missing(faces);
  const verticesOk=haveVertices&&record(vertices),facesOk=haveFaces&&denseArray(faces,4);
  let ids=[];
  if(!haveVertices||!haveFaces) issues.push(issue('DRAFT','ROOF_CONTOUR_UNKNOWN','model'));
  if(haveVertices&&!verticesOk) issues.push(issue('INVALID','INVALID_VERTICES_INPUT','model.vertices'));
  if(verticesOk) {
    ids=Object.keys(vertices);
    if(ids.length>MAX_VERTICES) issues.push(issue('INVALID','INPUT_RESOURCE_LIMIT','model.vertices'));
    else {
      if(!ids.length&&haveFaces) issues.push(issue('DRAFT','MISSING_MEASUREMENT','model.vertices'));
      for(const id of ids) {
        if(!vertexName(id)) issues.push(issue('INVALID','INVALID_VERTICES_INPUT','model.vertices'));
        issues.push(...coordinateIssues(vertices[id],'model.vertices.'+id,'INVALID_VERTEX_INPUT'));
      }
    }
  }
  if(haveFaces) {
    if(!denseArray(faces))
      issues.push(issue('INVALID','INVALID_FACES_INPUT','model.faces'));
    else if(faces.length<2||faces.length>4) issues.push(issue('INVALID','UNSUPPORTED_FACE_COUNT','model.faces'));
    if(facesOk) for(let j=0;j<faces.length;j++) {
      const f=faces[j],path='model.faces['+j+']';
      if(!denseArray(f,5)||!f.every(vertexName)) {issues.push(issue('INVALID','INVALID_FACE_INPUT',path));continue;}
      if(f.length===5) issues.push(issue('INVALID','UNSUPPORTED_PENTAGON_FACE',path));
      else if(![3,4].includes(f.length)) issues.push(issue('INVALID','UNSUPPORTED_FACE',path));
      if(verticesOk&&ids.length&&f.some(id=>!Object.hasOwn(vertices,id))) issues.push(issue('INVALID','UNKNOWN_VERTEX',path));
    }
  }
  const declaredShapes=Object.hasOwn(model,'declaredShapes')?model.declaredShapes:undefined;
  if(Object.hasOwn(model,'declaredShapes')&&(!denseArray(declaredShapes,4)
    ||declaredShapes.length<2||!declaredShapes.every(s=>shapeNames.includes(s))
    ||(facesOk&&declaredShapes.length!==faces.length)))
    issues.push(issue('INVALID','INVALID_DECLARED_SHAPES','model.declaredShapes'));
  if(observationsOk) for(let j=0;j<observations.length;j++) {
    const o=observations[j],path='options.observations['+j+']';
    // Entry schema was collected independently of the model above. This pass
    // adds only cross-reference and repeated-observation constraints.
    if(!record(o)||!vertexName(o.vertexId)||!Object.hasOwn(o,'coordinates')) continue;
    if(verticesOk&&ids.length&&!Object.hasOwn(vertices,o.vertexId)) issues.push(issue('INVALID','UNKNOWN_VERTEX',path+'.vertexId'));
    else if(exactObservations&&verticesOk&&Object.hasOwn(vertices,o.vertexId)&&!coordinateIssues(o.coordinates,path).length
      &&!coordinateIssues(vertices[o.vertexId],path).length&&o.coordinates.some((x,k)=>x!==vertices[o.vertexId][k]))
      issues.push(issue('INVALID','SHARED_VERTEX_CONFLICT',path+'.coordinates'));
  }
  if(issues.some(x=>x.status==='INVALID')) return report([...issues,...measurements]);
  if(!verticesOk||!facesOk||!ids.length) return report([...issues,...measurements]);
  const edges=new Map(),used=new Set(),details=[];
  for(let fi=0;fi<faces.length;fi++) {
    const f=faces[fi],path='model.faces['+fi+']';
    if(new Set(f).size!==f.length) issues.push(issue('INVALID','REPEATED_VERTEX',path));
    const detail=faceGeometry(f.map(id=>vertices[id]),declaredShapes?.[fi]);
    if(detail.geometryStatus!=='GEOMETRY_VALID') issues.push(fromResult(detail,path));
    details.push(detail);
    f.forEach((a,j)=>{
      used.add(a);const b=f[(j+1)%f.length],key=JSON.stringify([a,b].sort());
      if(!edges.has(key)) edges.set(key,[]);
      edges.get(key).push({a,b,fi});
    });
  }
  if(used.size!==ids.length) issues.push(issue('INVALID','UNUSED_VERTEX','model.vertices'));
  const entries=[...edges.values()];
  if(entries.some(e=>e.length>2)) issues.push(issue('INVALID','NON_MANIFOLD_EDGE','model.faces'));
  if(entries.some(e=>e.length===2&&(e[0].a!==e[1].b||e[0].b!==e[1].a)))
    issues.push(issue('INVALID','SHARED_EDGE_DIRECTION_CONFLICT','model.faces'));
  const reached=new Set([0]);
  for(let pass=0;pass<faces.length;pass++) for(const e of entries)
    if(e.length===2&&e.some(x=>reached.has(x.fi))) e.forEach(x=>reached.add(x.fi));
  if(reached.size!==faces.length) issues.push(issue('INVALID','DISCONNECTED_FACES','model.faces'));
  // All exact checks that have enough known coordinates run before DRAFT.
  // A missing point or an undeclared parallelogram cannot hide another overlap.
  const knownIds=ids.filter(id=>!coordinateIssues(vertices[id],'').length);
  const exact=Object.fromEntries(exactPoints(knownIds.map(id=>vertices[id])).map((p,j)=>[knownIds[j],p]));
  const projected=faces.map(f=>f.every(id=>Object.hasOwn(exact,id))?f.map(id=>exact[id].slice(0,2)):null);
  const areaSigns=projected.map(p=>p?sign(signedArea2(p)):null);
  areaSigns.forEach((s,j)=>{if(s===0) issues.push(issue('INVALID','DEGENERATE_PLAN_PROJECTION','model.faces['+j+']'));});
  for(let j=0;j<projected.length;j++) for(let k=j+1;k<projected.length;k++) {
    if(projected[j]&&projected[k]&&overlap(projected[j],projected[k]))
      issues.push(issue('INVALID','POSITIVE_PROJECTION_OVERLAP','model.faces['+j+','+k+']'));
  }
  const knownSigns=areaSigns.filter(s=>s!==null&&s!==0);
  if(knownSigns.some(s=>s!==knownSigns[0])) issues.push(issue('INVALID','INVERTED_PLAN_FACE','model.faces'));
  for(const [a,p] of Object.entries(exact)) for(const [b,q] of Object.entries(exact))
    if(a<b&&p.slice(0,2).every((x,j)=>x===q[j]))
      issues.push(issue('INVALID','DUPLICATE_PLAN_VERTEX','model.vertices.'+a+','+b));
  const segments=entries.map(e=>e[0]).filter(e=>Object.hasOwn(exact,e.a)&&Object.hasOwn(exact,e.b));
  for(let j=0;j<segments.length;j++) for(let k=j+1;k<segments.length;k++) {
    const a=segments[j],b=segments[k];
    if([a.a,a.b].some(id=>id===b.a||id===b.b)) continue;
    if(segmentsMeet(exact[a.a].slice(0,2),exact[a.b].slice(0,2),exact[b.a].slice(0,2),exact[b.b].slice(0,2)))
      issues.push(issue('INVALID','UNREPRESENTED_PLAN_INTERSECTION','model.faces.edges'));
  }
  const boundary=entries.filter(e=>e.length===1).map(e=>e[0]),next=new Map(),incoming=new Map();
  let simpleBoundary=true;
  for(const e of boundary) {
    if(next.has(e.a)||incoming.has(e.b)) simpleBoundary=false;
    next.set(e.a,e.b);incoming.set(e.b,e.a);
  }
  if(!simpleBoundary) issues.push(issue('INVALID','NON_SIMPLE_BOUNDARY','model.faces.boundary'));
  const loop=[];
  if(!boundary.length||next.size!==incoming.size) issues.push(issue('INVALID','BOUNDARY_NOT_CLOSED','model.faces.boundary'));
  else if(simpleBoundary) {
    const start=boundary[0].a;let cursor=start,closed=true;
    do {
      if(!next.has(cursor)||loop.includes(cursor)) {closed=false;break;}
      loop.push(cursor);cursor=next.get(cursor);
    } while(cursor!==start);
    if(!closed) issues.push(issue('INVALID','BOUNDARY_NOT_CLOSED','model.faces.boundary'));
    else if(loop.length!==boundary.length) issues.push(issue('INVALID','PLAN_HOLE_OR_MULTIPLE_BOUNDARIES','model.faces.boundary'));
    else if(loop.every(id=>Object.hasOwn(exact,id))&&!simple(loop.map(id=>exact[id].slice(0,2))))
      issues.push(issue('INVALID','SELF_INTERSECTING_BOUNDARY','model.faces.boundary'));
  }
  if(used.size-edges.size+faces.length!==1) issues.push(issue('INVALID','NON_DISK_TOPOLOGY','model.faces'));
  if(issues.length) return report([...issues,...measurements]);
  if(measurements.length) return report(measurements);
  const projections=faces.map(f=>intervalR(divR(absR(signedAreaR(f.map(id=>vertices[id].slice(0,2).map(R)))),R(2e6))));
  const projectedArea=sumI(projections),area=sumI(details.map(d=>d.numericBounds.areaM2));
  if(!projectedArea||!area) return invalid('NUMERIC_RANGE');
  if(!accurateI(projectedArea)||!accurateI(area)) return invalid('NUMERIC_PRECISION_UNPROVEN');
  return valid({areaM2:pickI(area),projectedAreaM2:pickI(projectedArea),
    faceCount:faces.length,vertexCount:used.size,edgeCount:edges.size,
    interiorEdgeCount:entries.filter(e=>e.length===2).length,exteriorEdgeCount:boundary.length,
    faces:details,boundary:loop,projectionCheck:'NO_OVERLAPS_SINGLE_BOUNDARY_DISK',
    evidenceClassification:options.evidence.classification??'MEASURED_EXACT',
    numericBounds:{areaM2:area,projectedAreaM2:projectedArea}});
}


function scalarIssues(values,kinds=values.map(()=>'positive'),missingCode='MISSING_LENGTH') {
  const issues=[];
  values.forEach((x,j)=>numberField({x},'x',issues,{kind:kinds[j],missingCode,badCode:'INVALID_LENGTH',path:'arguments['+j+']'}));
  return issues;
}
function rationalResult(data) {
  const intervals=Object.fromEntries(Object.entries(data).map(([k,x])=>[k,intervalR(x)]));
  if(Object.values(intervals).some(x=>!x)) return invalid('NUMERIC_RANGE');
  return valid({...Object.fromEntries(Object.entries(intervals).map(([k,x])=>[k,pickI(x)])),numericBounds:intervals});
}
export function rectanglePair(span,lengths,stripWidth) {
  const issues=scalarIssues([span,stripWidth]);
  if(missing(lengths)) issues.push(issue('DRAFT','MISSING_LENGTH','lengths'));
  else if(!denseArray(lengths,2)||lengths.length!==2) issues.push(issue('INVALID','INVALID_LENGTH','lengths'));
  else issues.push(...scalarIssues(lengths));
  const bad=report(issues);if(bad) return bad;
  const area=intervalR(divR(mulR(R(span),addR(R(lengths[0]),R(lengths[1]))),R(1e6)));
  const quotient=divR(R(span),R(stripWidth)),count=quotient.n/quotient.d+(quotient.n%quotient.d===0n?0n:1n);
  if(!area||count>BigInt(Number.MAX_SAFE_INTEGER)) return invalid('NUMERIC_RANGE');
  if(!accurateI(area)) return invalid('NUMERIC_PRECISION_UNPROVEN');
  return valid({totalSurfaceAreaM2:pickI(area),nominalStripCountPerSlope:Number(count),numericBounds:{totalSurfaceAreaM2:area}});
}
export function trueLength(run,rise) {
  const bad=report(scalarIssues([run,rise],['positive','nonnegative']));if(bad) return bad;
  const length=sqrtR(addR(mulR(R(run),R(run)),mulR(R(rise),R(rise))));
  if(!length) return invalid('NUMERIC_RANGE');
  if(!accurateI(length)) return invalid('NUMERIC_PRECISION_UNPROVEN');
  return valid({trueLengthMm:pickI(length),numericBounds:{trueLengthMm:length}});
}
function clipR(points,boundary,greater) {
  const inside=p=>greater?cmpR(p[0],boundary)>=0:cmpR(p[0],boundary)<=0;
  const clipped=[];
  for(let j=0;j<points.length;j++) {
    const p=points[j],q=points[(j+1)%points.length],a=inside(p),b=inside(q);
    if(a!==b) {
      const fraction=divR(subR(boundary,p[0]),subR(q[0],p[0]));
      clipped.push([boundary,addR(p[1],mulR(subR(q[1],p[1]),fraction))]);
    }
    if(b) clipped.push(q);
  }
  return clipped;
}
export function stripMaximum(points,interval) {
  const issues=faceIssues(points,'points',2);
  if(missing(interval)) issues.push(issue('DRAFT','MISSING_STRIP_INTERVAL','interval'));
  else if(!denseArray(interval,2)||interval.length!==2) issues.push(issue('INVALID','INVALID_STRIP_INTERVAL','interval'));
  else {
    interval.forEach((x,j)=>numberField({x},'x',issues,{kind:'signed',missingCode:'MISSING_STRIP_INTERVAL',badCode:'INVALID_STRIP_INTERVAL',path:'interval['+j+']'}));
    if(interval.every(finite)&&interval[0]>=interval[1]) issues.push(issue('INVALID','INVALID_STRIP_INTERVAL','interval'));
  }
  const bad=report(issues);if(bad) return bad;
  const face=faceFromUv(points);if(face.geometryStatus!=='GEOMETRY_VALID') return face;
  const clipped=clipR(clipR(points.map(p=>p.map(R)),R(interval[0]),true),R(interval[1]),false);
  if(clipped.length<3||signedAreaR(clipped).n===0n) return invalid('STRIP_ZERO_AREA_INTERSECTION');
  const maximum=clipped.map(p=>p[1]).reduce((a,b)=>cmpR(a,b)>0?a:b);
  const bound=intervalR(maximum);
  if(!bound) return invalid('NUMERIC_RANGE');
  if(!resolvedI(bound)) return invalid('NUMERIC_PRECISION_UNPROVEN');
  return valid({areaM2:face.areaM2,maximumRequiredVmm:pickI(bound),
    numericBounds:{areaM2:face.numericBounds.areaM2,maximumRequiredVmm:bound}});
}
export function trapezoid(points) {
  const face=faceFromUv(points,'TRAPEZOID');if(face.geometryStatus!=='GEOMETRY_VALID') return face;
  // P0->P1 and P3->P2 are the declared bases, not a physical eave claim.
  const e=exactPoints(points),first=sub(e[1],e[0]),second=sub(e[2],e[3]);
  if(first[0]*second[1]-first[1]*second[0]!==0n)
    return report([issue('INVALID','TRAPEZOID_BASE_ORDER_INVALID','points')]);
  const base=subRvec(points[1].map(R),points[0].map(R)),offset=subRvec(points[3].map(R),points[0].map(R));
  const length=sqrtR(dotR(base,base)),numerator=intervalR(dotR(offset,base)),bound=divI(numerator,length);
  if(!bound) return invalid('NUMERIC_RANGE');
  if(!resolvedI(bound)) return invalid('NUMERIC_PRECISION_UNPROVEN');
  return valid({areaM2:face.areaM2,topOffsetMm:pickI(bound),numericBounds:{areaM2:face.numericBounds.areaM2,topOffsetMm:bound}});
}
export function widthRemnants(bottom,top,width,count) {
  const issues=scalarIssues([bottom,top,width]);
  if(missing(count)) issues.push(issue('DRAFT','MISSING_LENGTH','count'));
  else if(!Number.isSafeInteger(count)||count<0) issues.push(issue('INVALID','INVALID_LENGTH','count'));
  let covered;
  if(positive(width)&&Number.isSafeInteger(count)&&count>=0) {
    covered=mulR(R(width),R(count));
    if(!intervalR(covered)) issues.push(issue('INVALID','NUMERIC_RANGE','width*count'));
    else [bottom,top].forEach((x,j)=>{
      if(positive(x)&&cmpR(R(x),covered)<0) issues.push(issue('INVALID','NEGATIVE_WIDTH_REMNANT',j?'top':'bottom'));
    });
  }
  const bad=report(issues);if(bad) return bad;
  const a=subR(R(bottom),covered),b=subR(R(top),covered);
  return rationalResult({bottomRemnantMm:a,topRemnantMm:b});
}
export function rectangleDiagonal(width,height,measured) {
  const bad=report(scalarIssues([width,height,measured]));if(bad) return bad;
  const predicted=sqrtR(addR(mulR(R(width),R(width)),mulR(R(height),R(height))));
  const residual=subI(pointI(measured),predicted);
  if(!predicted||!residual) return invalid('NUMERIC_RANGE');
  if(!accurateI(predicted)) return invalid('NUMERIC_PRECISION_UNPROVEN');
  return draft('MEASUREMENT_UNCERTAINTY_UNKNOWN',{predictedDiagonalMm:pickI(predicted),residualMm:pickI(residual),
    numericBounds:{predictedDiagonalMm:predicted,residualMm:residual}});
}


const ruleSchemas={
  shared_edge_consistency:{numbers:['edge_a_mm','edge_b_mm'],errors:['uncertainty_mm']},
  shared_vertex_z:{errors:['uncertainty_mm'],extra:['shared_vertex_observations_z_mm']},
  hip_ridge_coordinates_required:{optionalNumbers:['eave_L_mm','eave_W_mm','ridge_height_mm'],extra:['ridge_start','ridge_end']},
  face_coplanarity:{optionalErrors:['uncertainty_mm'],extra:['vertices_mm']},
  supported_face_shape:{flags:['shape_known'],extra:['face_uv_mm']},
  measurement_intervals_and_lateral_orientation:{numbers:['lower_width_mm','upper_width_mm'],errors:['lower_uncertainty_mm','upper_uncertainty_mm'],flags:['lateral_boundary_control']},
  rectangle_or_trapezoid:{numbers:['lower_width_mm','upper_width_mm','height_mm'],signed:['x_offset_mm'],flags:['exact_measurements','known_parallel_bases','explicit_shape_change_confirmed']},
  existing_roof_with_old_plan:{flags:['roof_is_existing','only_old_documented_plan','current_site_measurement']},
  triangle_vertex_not_located:{numbers:['base_mm','altitude_mm'],optionalSigned:['apex_u_mm'],extra:['altitude_measurement_frame','apex_side_orientation','evidence_origin']},
};
const outOfScopeRules=['allowed_order_lengths','composition_requires_rules','print_result_snapshot',
  'full_strip_coverage','diagonal_cut_permission','joint_geometry_profile_interaction'];
function measurementSchema(rule,input) {
  const s=ruleSchemas[rule],issues=[];
  unknownFields(input,Object.values(s).flat(),'input',issues);
  issues.push(...flagIssues(input,s.flags??[],'input'));
  const uncertain=['shared_edge_consistency','shared_vertex_z','measurement_intervals_and_lateral_orientation'].includes(rule);
  for(const [kind,keys,required] of [
    ['positive',s.numbers??[],true],['signed',s.signed??[],true],['nonnegative',s.errors??[],true],
    ['positive',s.optionalNumbers??[],false],['signed',s.optionalSigned??[],false],['nonnegative',s.optionalErrors??[],false],
  ]) for(const key of keys) {
    // Unknown optional apex position preserves the conditional-area M05 path.
    if(!required && kind==='signed' && missing(input[key])) continue;
    numberField(input,key,issues,{
      kind,required,path:'input.'+key,
      missingCode:uncertain?'MEASUREMENT_UNCERTAINTY_UNKNOWN':'MISSING_MEASUREMENT',
      badCode:rule==='triangle_vertex_not_located'?'INVALID_LENGTH':'INVALID_MEASUREMENT',
    });
  }
  if(rule==='shared_vertex_z') {
    const x=input.shared_vertex_observations_z_mm,path='input.shared_vertex_observations_z_mm';
    if(missing(x)) issues.push(issue('DRAFT','MEASUREMENT_UNCERTAINTY_UNKNOWN',path));
    else if(!denseArray(x)||x.length<2) issues.push(issue('INVALID','INVALID_MEASUREMENT_INPUT',path));
    else x.forEach((v,j)=>{
      if(missing(v)) issues.push(issue('DRAFT','MEASUREMENT_UNCERTAINTY_UNKNOWN',path+'['+j+']'));
      else if(!finite(v)) issues.push(issue('INVALID','INVALID_MEASUREMENT_INPUT',path+'['+j+']'));
    });
  }
  if(rule==='hip_ridge_coordinates_required') for(const key of ['ridge_start','ridge_end']) {
    if(missing(input[key])) issues.push(issue('DRAFT','RIDGE_POSITION_UNKNOWN','input.'+key));
    else issues.push(...coordinateIssues(input[key],'input.'+key,'INVALID_MEASUREMENT_INPUT'));
  }
  if(rule==='face_coplanarity') issues.push(...faceIssues(input.vertices_mm,'input.vertices_mm'));
  if(rule==='supported_face_shape') issues.push(...faceIssues(input.face_uv_mm,'input.face_uv_mm',2));
  if(rule==='triangle_vertex_not_located') {
    if(Object.hasOwn(input,'evidence_origin')&&typeof input.evidence_origin!=='string')
      issues.push(issue('INVALID','INVALID_MEASUREMENT_INPUT','input.evidence_origin'));
    for(const key of ['altitude_measurement_frame','apex_side_orientation'])
      if(Object.hasOwn(input,key)&&!missing(input[key])&&typeof input[key]!=='string')
        issues.push(issue('INVALID','INVALID_MEASUREMENT_INPUT','input.'+key));
  }
  return issues;
}
function intersectMeasurements(values,errors) {
  const lows=values.map((x,j)=>subR(R(x),R(errors[j]))),highs=values.map((x,j)=>addR(R(x),R(errors[j])));
  const low=lows.reduce((a,b)=>cmpR(a,b)>0?a:b),high=highs.reduce((a,b)=>cmpR(a,b)<0?a:b);
  // Bounds of each measurement must be representable too, even for conflicts.
  if([...lows,...highs].some(x=>!intervalR(x))) return {error:'NUMERIC_RANGE'};
  if(cmpR(low,high)>0) return {disjoint:true};
  const lo=intervalR(low),hi=intervalR(high);
  return {interval:[lo[0],hi[1]]};
}
function localMeasurement(r,issues) {
  if(r.geometryStatus!=='GEOMETRY_VALID') issues.push(fromResult(r,'input'));
  if(issues.length) return report(issues);
  const {geometryStatus,orderStatus,orderExportAllowed,diagnostic,...data}=r;
  return draft('LOCAL_FACE_ONLY',{...data,localCheckPassed:true});
}
export function assessMeasurement(rule,input) {
  if(typeof rule!=='string'||(!Object.hasOwn(ruleSchemas,rule)&&!outOfScopeRules.includes(rule)))
    return invalid('UNKNOWN_MEASUREMENT_RULE');
  if(input===null||input===undefined) return draft('MEASUREMENT_INPUT_UNKNOWN');
  if(!record(input)) return invalid('INVALID_MEASUREMENT_INPUT');
  if(outOfScopeRules.includes(rule)) return dto(input)?draft('OUT_OF_POC_SCOPE',{rule}):invalid('INVALID_MEASUREMENT_INPUT');
  const issues=measurementSchema(rule,input),i=input;
  // Exact independent contradictions are evaluated even when a different size
  // is absent. Arithmetic never receives a malformed or unknown operand.
  if(rule==='rectangle_or_trapezoid'&&i.exact_measurements===true&&(
    (positive(i.lower_width_mm)&&positive(i.upper_width_mm)&&i.lower_width_mm!==i.upper_width_mm)
    ||(finite(i.x_offset_mm)&&i.x_offset_mm!==0)))
    issues.push(issue('INVALID','DECLARED_RECTANGLE_REFUTED','input'));
  if(rule==='face_coplanarity'||rule==='supported_face_shape') {
    const points=rule==='face_coplanarity'?i.vertices_mm:i.face_uv_mm;
    const geometryIssues=faceIssues(points,'input',rule==='face_coplanarity'?3:2);
    if(!geometryIssues.length) {
      const r=rule==='face_coplanarity'?faceGeometry(points):faceFromUv(points);
      if(rule==='supported_face_shape'&&i.shape_known!==true&&!issues.some(x=>x.code==='INVALID_SHAPE_KNOWN_FLAG'))
        issues.push(issue('DRAFT','ROOF_CONTOUR_UNKNOWN','input.shape_known'));
      return localMeasurement(r,issues);
    }
  }
  const bad=report(issues);if(bad) return bad;
  switch(rule) {
    case 'shared_edge_consistency':
    case 'shared_vertex_z': {
      const vertex=rule==='shared_vertex_z',values=vertex?i.shared_vertex_observations_z_mm:[i.edge_a_mm,i.edge_b_mm];
      const intersection=intersectMeasurements(values,values.map(()=>i.uncertainty_mm));
      if(intersection.error) return invalid(intersection.error);
      if(intersection.disjoint) return invalid(vertex?'VERTEX_Z_CONFLICT':'SHARED_EDGE_CONFLICT');
      return draft('GEOMETRY_NOT_UNIQUE',{compatibleIntervalMm:intersection.interval,localCheckPassed:true});
    }
    case 'hip_ridge_coordinates_required': return draft('FULL_TOPOLOGY_REQUIRED');
    case 'measurement_intervals_and_lateral_orientation': {
      const intersection=intersectMeasurements([i.lower_width_mm,i.upper_width_mm],[i.lower_uncertainty_mm,i.upper_uncertainty_mm]);
      if(intersection.error) return invalid(intersection.error);
      // This rule has no declared equal-boundary candidate in its schema.
      // Lateral orientation control alone does not assert equal widths.
      return draft('GEOMETRY_NOT_UNIQUE',{compatibleWidthIntersectionMm:intersection.disjoint?null:intersection.interval,
        intervalInterpretation:intersection.disjoint?'DISJOINT_WITHOUT_EQUAL_BOUNDARY_HYPOTHESIS':'COMPATIBLE_NOT_UNIQUE'});
    }
    case 'rectangle_or_trapezoid': return draft('GEOMETRY_NOT_UNIQUE');
    case 'existing_roof_with_old_plan':
      return i.roof_is_existing===true&&i.current_site_measurement!==true
        ?draft('EXISTING_ROOF_NOT_REMEASURED'):draft('MEASUREMENT_PROVENANCE_UNKNOWN');
    case 'triangle_vertex_not_located': {
      const area=intervalR(divR(mulR(R(i.base_mm),R(i.altitude_mm)),R(2e6)));
      if(!area) return invalid('NUMERIC_RANGE');
      if(!accurateI(area)) return invalid('NUMERIC_PRECISION_UNPROVEN');
      const data={conditionalAreaM2:pickI(area),conditionalAreaRequires:'PERPENDICULAR_TRUE_PLANE_ALTITUDE',
        numericBounds:{conditionalAreaM2:area}};
      if(missing(i.apex_u_mm)||missing(i.altitude_measurement_frame)||missing(i.apex_side_orientation))
        return draft('TRIANGLE_APEX_OR_MEASUREMENT_FRAME_UNKNOWN',data);
      // No authoritative frame/orientation dictionary has been approved.
      return draft('MEASUREMENT_FRAME_UNPROVEN',data);
    }
    default: return invalid('UNKNOWN_MEASUREMENT_RULE');
  }
}
