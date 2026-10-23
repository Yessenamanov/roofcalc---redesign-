// TEST_ONLY physical contract. No order authority, catalog, IO or generator import.
import {analyzeRoof} from './geometry.mjs';

export const freezeSnapshot=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freezeSnapshot);Object.freeze(x);}return x;};
export function snapshotKey(x){
  if(Array.isArray(x))return '['+x.map(snapshotKey).join(',')+']';
  if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+snapshotKey(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
// Bounded plain JSON DTOs only; reject sparse arrays, cycles, accessors and NaN
// before serialisation or arithmetic. No implicit coercion of confirmations.
export function isPhysicalDTO(x,depth=0,budget={n:60000},seen=new Set()){
  if(--budget.n<0||depth>18)return false;
  if(x===null||typeof x==='boolean')return true;
  if(typeof x==='string')return x.length<=24000;
  if(typeof x==='number')return Number.isFinite(x);
  if(typeof x!=='object'||seen.has(x))return false;
  if(!Array.isArray(x)&&![Object.prototype,null].includes(Object.getPrototypeOf(x)))return false;
  const keys=Reflect.ownKeys(x);if(keys.some(k=>typeof k!=='string'))return false;
  if(Array.isArray(x)&&(x.length>4096||keys.length!==x.length+1))return false;
  if(!Array.isArray(x)&&keys.length>100)return false;
  seen.add(x);
  for(const k of keys){if(Array.isArray(x)&&k==='length')continue;const d=Object.getOwnPropertyDescriptor(x,k);if(!d||!('value'in d)||!isPhysicalDTO(d.value,depth+1,budget,seen))return false;}
  seen.delete(x);return true;
}
const dtoTree=isPhysicalDTO;
const trustedSynthetic=new WeakSet();
const ev=(value,state='TEST_ONLY',source='TEST_ONLY_PHYSICAL_A_V1')=>({value,state,source,revision:'1',conditions:'RESEARCH_ONLY'});
export function syntheticProfile(overrides={}){
  if(!dtoTree(overrides))throw new TypeError('Profile overrides must be bounded JSON');
  const p={id:'TEST_ONLY_PHYSICAL_A_V1',
    manufacturer:ev('FICTION'),market:ev('SYNTHETIC'),family:ev('PHYSICAL_A'),variant:ev('A_V1'),sku:ev(null),line:ev('FICTIONAL_LINE_A'),revision:ev('1'),conditions:ev('RESEARCH_ONLY_RECTANGULAR'),
    fullWidth:ev(1150),advance:ev(1100),coverageSemantics:ev('EXPLICIT_OVERLAP_RECTANGLES'),
    edges:ev({left:'OVER_CAPILLARY',right:'UNDER_CAPILLARY',bottom:'FACTORY_START',top:'FACTORY_END'}),capillary:ev('RIGHT'),direction:ev('LEFT_TO_RIGHT'),
    lengths:ev({allow:[5000,5840],min:5000,max:5840,step:10,phase:0,forbidden:[]}),
    factoryEnds:ev({bottom:'PRESERVE',top:'TRIM_ALLOWED'}),rightTrim:ev(true),topTrim:ev(true),diagonalTrim:ev(false),criticalEdge:ev('LEFT'),
    sideLap:ev(50),endLap:ev({allowed:false}),supports:ev('NO_END_JOINTS'),seal:ev('NONE_IN_SYNTHETIC_MODEL'),phase:ev('NONE_IN_SYNTHETIC_MODEL'),
    edgePair:ev(['RIGHT','LEFT']),firstLast:ev('FIRST_FULL_LEFT_LAST_RIGHT_TRIM'),offcutReuse:ev(false),...structuredClone(overrides)};
  trustedSynthetic.add(p);return freezeSnapshot(p);
}
export function realProfile(){
  const p=structuredClone(syntheticProfile());p.id='MP20R_INCOMPLETE_CANON';
  for(const k of Object.keys(p))if(k!=='id')p[k]=ev(null,'UNKNOWN','PROJECT_CONTEXT_v2.16_sections_22_40');
  const generic=v=>ev(v,'PUBLISHED_GENERIC','PROJECT_CONTEXT_v2.16_sections_22_40');
  Object.assign(p,{manufacturer:generic('Металл Профиль'),market:generic('KZ'),family:generic('МП-20×1100-R'),variant:generic('ПЭ-01-6018 / 0,45 мм'),sku:generic('409793'),fullWidth:generic(1150),advance:generic(1100),publishedRange:generic({min:500,max:12000,step:10}),publishedEndLap:generic(200)});
  return freezeSnapshot(p);
}

// Proven coordinate ring Z[√34]. Coordinates and area coefficients are exact
// decimal BigInts; radicals never become floats in predicates. Display alone
// may use Number. x is an integer mm; y = a + b√34 mm. No metric epsilon.
const R=(a=0n,b=0n)=>({a:String(a),b:String(b)}),Z=R();
const scalar=x=>x&&typeof x==='object'&&Object.keys(x).sort().join(',')==='a,b'&&['a','b'].every(k=>typeof x[k]==='string'&&/^-?\d{1,16}$/.test(x[k]));
const add=(x,y)=>R(BigInt(x.a)+BigInt(y.a),BigInt(x.b)+BigInt(y.b));
const neg=x=>R(-BigInt(x.a),-BigInt(x.b));
const sub=(x,y)=>add(x,neg(y));
const mul=(x,y)=>R(BigInt(x.a)*BigInt(y.a)+34n*BigInt(x.b)*BigInt(y.b),BigInt(x.a)*BigInt(y.b)+BigInt(x.b)*BigInt(y.a));
function sign(x){const a=BigInt(x.a),b=BigInt(x.b);if(!a)return b<0n?-1:b>0n?1:0;if(!b)return a<0n?-1:1;if((a>0n)===(b>0n))return a>0n?1:-1;const d=a*a-34n*b*b;return d===0n?0:(a>0n?1:-1)*(d>0n?1:-1);}
const cmp=(x,y)=>sign(sub(x,y)),eq=(x,y)=>cmp(x,y)===0;
const min=(a,b)=>cmp(a,b)<0?a:b,max=(a,b)=>cmp(a,b)>0?a:b;
const int=n=>Number.isSafeInteger(n)&&Math.abs(n)<=1000000;
const rect=r=>r&&Object.keys(r).sort().join(',')==='x0,x1,y0,y1'&&int(r.x0)&&int(r.x1)&&r.x0<r.x1&&scalar(r.y0)&&scalar(r.y1)&&cmp(r.y0,r.y1)<0;
const sameRect=(a,b)=>rect(a)&&rect(b)&&a.x0===b.x0&&a.x1===b.x1&&eq(a.y0,b.y0)&&eq(a.y1,b.y1);
const area=r=>mul(R(r.x1-r.x0),sub(r.y1,r.y0));
function intersection(a,b){const r={x0:Math.max(a.x0,b.x0),x1:Math.min(a.x1,b.x1),y0:max(a.y0,b.y0),y1:min(a.y1,b.y1)};return r.x0<r.x1&&cmp(r.y0,r.y1)<0?r:null;}
function integerRoot(n){let l=0n,h=n+1n;while(l+1n<h){const m=(l+h)/2n;if(m*m<=n)l=m;else h=m;}return l;}
function exactHeight(square){const n=BigInt(square),a=integerRoot(n);if(a*a===n)return R(a);if(n%34n===0n){const b=integerRoot(n/34n);if(b*b*34n===n)return R(0,b);}return null;}
const sum=xs=>xs.reduce(add,Z);

// Independent rectangle union oracle: partition by all x events, union vertical
// intervals in each slab. No clipping algorithm and no generator calculations.
function unionProof(regions,cover){
  const xs=[...new Set([cover.x0,cover.x1,...regions.flatMap(r=>[Math.max(cover.x0,r.x0),Math.min(cover.x1,r.x1)])])].filter(x=>x>=cover.x0&&x<=cover.x1).sort((a,b)=>a-b);
  let covered=Z;const gaps=[];
  for(let i=1;i<xs.length;i++){
    const lo=xs[i-1],hi=xs[i];if(lo===hi)continue;
    const ys=regions.filter(r=>r.x0<=lo&&r.x1>=hi).map(r=>[max(r.y0,cover.y0),min(r.y1,cover.y1)]).filter(([a,b])=>cmp(a,b)<0).sort((a,b)=>cmp(a[0],b[0]));
    let cursor=cover.y0;
    for(const [a,b]of ys){if(cmp(a,cursor)>0)gaps.push({x0:lo,x1:hi,y0:cursor,y1:a});if(cmp(b,cursor)>0){covered=add(covered,mul(R(hi-lo),sub(b,max(a,cursor))));cursor=b;}}
    if(cmp(cursor,cover.y1)<0)gaps.push({x0:lo,x1:hi,y0:cursor,y1:cover.y1});
  }
  return {covered,gaps};
}

export function validatePhysicalCandidate(candidate,currentInput,currentRules){
  const diagnostics=[],gaps=[];let invalid=false,draft=false,unverified=false,coverageProven=false,cutsProven=false,jointsProven=false,metrics=null;
  function issue(code,path='',state='INVALID'){diagnostics.push({code,path,state});if(state==='INVALID')invalid=true;else if(state==='DRAFT')draft=true;else unverified=true;}
  const finish=()=>freezeSnapshot(structuredClone({status:invalid?'INVALID':draft?'DRAFT':unverified?'UNVERIFIED_PROFILE':'DRAFT',simulationStatus:!invalid&&!draft&&!unverified&&coverageProven&&cutsProven&&jointsProven?'SIMULATED_CANDIDATE_VALID':'NOT_PROVEN',orderExportAllowed:false,coverageProven:!draft&&coverageProven,cutsProven:!invalid&&!draft&&!unverified&&cutsProven,jointsProven:!invalid&&!draft&&!unverified&&jointsProven,metrics,gaps,diagnostics,proof:'EXACT_Z_SQRT34_RECTANGLE_UNION_AND_PAIR_INTERSECTIONS'}));
  const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  if(!record(candidate)||!record(currentInput)||!record(currentRules)||!dtoTree(candidate)||!dtoTree(currentInput)||!dtoTree(currentRules)){issue('INVALID_DTO');return finish();}
  const c=candidate,input=currentInput,p=currentRules;
  if(c.inputKey!==snapshotKey(input)||c.ruleKey!==snapshotKey(p))issue('STALE_RESULT_SNAPSHOT');
  const trusted=trustedSynthetic.has(p)&&p.id==='TEST_ONLY_PHYSICAL_A_V1'&&p.manufacturer?.value==='FICTION'&&p.sku?.value===null&&p.market?.value==='SYNTHETIC';
  if(!trusted){issue('SYNTHETIC_AUTHORITY_REQUIRED','profile','UNVERIFIED_PROFILE');return finish();}
  for(const name of ['manufacturer','market','family','variant','sku','line','revision','conditions','fullWidth','advance','coverageSemantics','edges','capillary','direction','lengths','factoryEnds','rightTrim','topTrim','diagonalTrim','criticalEdge','sideLap','endLap','supports','seal','phase','edgePair','firstLast','offcutReuse'])if(!Object.hasOwn(p,name))issue('RULE_UNKNOWN',name,'UNVERIFIED_PROFILE');
  for(const [name,field]of Object.entries(p))if(name!=='id'){
    if(!field||!['CONFIRMED_EXACT','PUBLISHED_GENERIC','TEST_ONLY','UNKNOWN','CONFLICT'].includes(field.state)){issue('INVALID_RULE_STATE',name);continue;}
    if(field.state==='CONFLICT'){issue('RULE_CONFLICT',name);continue;}
    if(field.state!=='TEST_ONLY'||!field.source||!field.revision||field.conditions!=='RESEARCH_ONLY')issue('RULE_UNKNOWN',name,'UNVERIFIED_PROFILE');
    if(typeof p.revision?.value==='string'&&field.revision!==p.revision.value)issue('RULE_REVISION_CONFLICT',name);
  }
  if(p.conditions?.value!=='RESEARCH_ONLY_RECTANGULAR'||p.coverageSemantics?.value!=='EXPLICIT_OVERLAP_RECTANGLES'||p.criticalEdge?.value!=='LEFT'||p.firstLast?.value!=='FIRST_FULL_LEFT_LAST_RIGHT_TRIM'||p.factoryEnds?.value?.bottom!=='PRESERVE'||p.factoryEnds?.value?.top!=='TRIM_ALLOWED'||p.offcutReuse?.value!==false||p.phase?.value!=='NONE_IN_SYNTHETIC_MODEL'||p.seal?.value!=='NONE_IN_SYNTHETIC_MODEL'||p.supports?.value!=='NO_END_JOINTS'||p.endLap?.value?.allowed!==false)issue('MOUNTING_CONDITIONS_UNSUPPORTED','profile','UNVERIFIED_PROFILE');
  if(p.direction?.state==='TEST_ONLY'&&p.direction.value!=='LEFT_TO_RIGHT')issue('INSTALL_DIRECTION_FORBIDDEN','profile');
  if(p.capillary?.state==='TEST_ONLY'&&p.capillary.value!=='RIGHT')issue('CAPILLARY_SIDE_FORBIDDEN','profile');
  const known=k=>p[k]?.state==='TEST_ONLY';
  // The supported physical role pair is part of the proof domain, not a
  // user-supplied equality relation. Two matching UNDER edges never mate.
  if(known('edges')&&snapshotKey(p.edges.value)!==snapshotKey({left:'OVER_CAPILLARY',right:'UNDER_CAPILLARY',bottom:'FACTORY_START',top:'FACTORY_END'}))issue('EDGE_PAIR_FORBIDDEN','profile.edges');
  if(!input.boundaries||!['eave','ridge','left','right','abutment'].every(k=>input.boundaries[k]?.state==='TEST_ONLY'&&input.boundaries[k]?.value===0&&input.boundaries[k]?.source==='TEST_ONLY_PHYSICAL_A_V1')||input.coverAssumption!=='TEST_ONLY_EQUAL_MATHEMATICAL_SURFACE')issue('BOUNDARY_UNKNOWN','requiredCover','DRAFT');
  const m=input.model;
  if(!m||!Array.isArray(m.faces)||m.faces.length!==2||!Array.isArray(input.eaves)||input.eaves.length!==2||!m.vertices||Object.values(m.vertices).some(v=>!Array.isArray(v)||v.length!==3||!v.every(int))){issue('RECTANGLE_DOMAIN_REQUIRED','model','DRAFT');return finish();}
  const geometry=analyzeRoof(m,{evidence:{classification:'TEST_ONLY_EXACT'}});
  if(geometry.geometryStatus!=='GEOMETRY_VALID'){issue('TOPOLOGY_INVALID','model');return finish();}
  const covers=[];
  for(let fi=0;fi<2;fi++){
    const ids=m.faces[fi],edge=input.eaves[fi];
    if(ids.length!==4){issue('DIAGONAL_CUT_UNPROVEN','model.faces.'+fi,'UNVERIFIED_PROFILE');continue;}
    if(!Array.isArray(edge)||edge.length!==2||edge[0]===edge[1]||!edge.every(id=>ids.includes(id))){issue('EAVE_INVALID');continue;}
    const a=m.vertices[edge[0]],b=m.vertices[edge[1]],axis=a[0]!==b[0]?0:1,other=1-axis;
    const eaveOccurrences=m.faces.reduce((n,f)=>n+f.filter((id,i)=>(id===edge[0]&&f[(i+1)%f.length]===edge[1])||(id===edge[1]&&f[(i+1)%f.length]===edge[0])).length,0);
    if(a[2]!==b[2]||a[other]!==b[other]||a[axis]===b[axis]||eaveOccurrences!==1){issue('EAVE_INVALID');continue;}
    const top=ids.filter(id=>!edge.includes(id)).map(id=>m.vertices[id]);
    const width=Math.abs(b[axis]-a[axis]);
    if(top.length!==2||top[0][other]!==top[1][other]||top[0][2]!==top[1][2]||top[0][other]===a[other]||top[0][2]<=a[2]||![a[axis],b[axis]].every(u=>top.some(v=>v[axis]===u))){issue('DIAGONAL_CUT_UNPROVEN','model.faces.'+fi,'UNVERIFIED_PROFILE');continue;}
    const run=BigInt(top[0][other]-a[other]),rise=BigInt(top[0][2]-a[2]),height=exactHeight(run*run+rise*rise);
    if(!height||width>1000000){issue('NUMERIC_DOMAIN_UNPROVEN','model','DRAFT');continue;}
    covers.push({faceId:'F'+(fi+1),rect:{x0:0,x1:width,y0:Z,y1:height},assumption:input.coverAssumption,boundaries:structuredClone(input.boundaries)});
  }
  if(covers.length!==2)return finish();
  if(!Array.isArray(c.requiredCover)||snapshotKey(c.requiredCover)!==snapshotKey(covers))issue('REQUIRED_COVER_MISMATCH');
  if(!['blanks','placements','cuts','footprints','joints'].every(k=>Array.isArray(c[k])&&c[k].length<=256)){issue('INVALID_CANDIDATE_SCHEMA');return finish();}
  if(c.blanks.length>256){issue('RESOURCE_LIMIT');return finish();}
  const ids=new Set(),derived=[],gross=[],running=[],removed=[];
  let cutErrors=0,jointErrors=0;
  for(const blank of c.blanks){
    const id=blank?.id,path='blank.'+id,cover=covers.find(f=>f.faceId===blank?.faceId);
    if(typeof id!=='string'||!/^F[12]-\d{2,3}$/.test(id)||ids.has(id)||!cover||!int(blank.widthMm)||!int(blank.lengthMm)||blank.widthMm<=0||blank.lengthMm<=0){issue('INVALID_BLANK',path);continue;}ids.add(id);
    if(blank.profileId!==p.id||blank.ruleRevision!==p.revision?.value)issue('BLANK_PROFILE_MISMATCH',path);
    if(blank.source!=='FACTORY')issue('OFFCUT_REUSE_OFF',path);
    if(blank.widthMm!==p.fullWidth?.value)issue('BLANK_WIDTH_MISMATCH',path);
    if(blank.face!=='UP'||blank.profileDirection!=='BOTTOM_TO_TOP'||blank.lockOrientation!=='RIGHT_UNDER_LEFT_OVER')issue('SHEET_ORIENTATION_INVALID',path);
    if(known('edges')&&snapshotKey(blank.edges)!==snapshotKey(p.edges.value))issue('EDGE_PAIR_FORBIDDEN',path);
    const l=p.lengths?.value;
    if(known('lengths')){
      if(!l||!Array.isArray(l.allow)||l.allow.some(n=>!int(n)||n<=0)||!int(l.min)||!int(l.max)||l.min>l.max||!int(l.step)||l.step<=0||!int(l.phase)||!Array.isArray(l.forbidden)||l.forbidden.some(v=>!Array.isArray(v)||v.length!==2||!v.every(int)||v[0]>v[1]))issue('INVALID_LENGTH_RULE','lengths');
      else{
        if(!l.allow.includes(blank.lengthMm)||blank.lengthMm<l.min||blank.lengthMm>l.max)issue('LENGTH_NOT_ALLOWED',path);
        if((blank.lengthMm-l.phase)%l.step!==0)issue('LENGTH_PHASE_FORBIDDEN',path);
        if(l.forbidden.some(([a,b])=>blank.lengthMm>=a&&blank.lengthMm<=b))issue('LENGTH_FORBIDDEN',path);
      }
    }
    gross.push(R(BigInt(blank.widthMm)*BigInt(blank.lengthMm)));running.push(R(blank.lengthMm));
    const ps=c.placements.filter(x=>x?.blankId===id),cs=c.cuts.filter(x=>x?.blankId===id),fs=c.footprints.filter(x=>x?.blankId===id);
    if(ps.length!==1||cs.length!==1||fs.length!==1){issue('SHEET_IDENTITY_MISMATCH',path);continue;}
    const place=ps[0],cut=cs[0],foot=fs[0],k=cut.kept;
    if(place.faceId!==blank.faceId||foot.faceId!==blank.faceId||!place.origin||!int(place.origin.u)||!scalar(place.origin.v)||snapshotKey(place.widthDirection)!=='[1,0]'||snapshotKey(place.lengthDirection)!=='[0,1]'){issue('PLACEMENT_INVALID',path);continue;}
    if(!Number.isSafeInteger(place.sequence)||place.sequence<1)issue('INSTALL_SEQUENCE_INVALID',path);
    if(!rect(k)||!Array.isArray(cut.removed)||!cut.removed.every(rect)||!Array.isArray(cut.operations)||!cut.operations.every(o=>o&&typeof o==='object'&&['RIGHT','TOP'].includes(o.edge))){issue('CUT_CONTOUR_INVALID',path);cutErrors++;continue;}
    if(k.x0!==0||!eq(k.y0,Z)){issue('CRITICAL_EDGE_CUT',path);cutErrors++;}
    const original={x0:0,x1:blank.widthMm,y0:Z,y1:R(blank.lengthMm)};
    if(k.x0<0||k.x1>blank.widthMm||cmp(k.y0,Z)<0||cmp(k.y1,original.y1)>0){issue('BLANK_UNDERCOVERAGE',path);cutErrors++;continue;}
    const expectedOperations=[],expectedRemoved=[];
    if(k.x1<blank.widthMm){expectedOperations.push({edge:'RIGHT',rule:'rightTrim',at:k.x1});expectedRemoved.push({x0:k.x1,x1:blank.widthMm,y0:Z,y1:original.y1});if(known('rightTrim')&&p.rightTrim.value!==true){issue('CUT_FORBIDDEN',path);cutErrors++;}}
    if(cmp(k.y1,original.y1)<0){expectedOperations.push({edge:'TOP',rule:'topTrim',at:k.y1});expectedRemoved.push({x0:0,x1:k.x1,y0:k.y1,y1:original.y1});if(known('topTrim')&&p.topTrim.value!==true){issue('CUT_FORBIDDEN',path);cutErrors++;}}
    if(snapshotKey(cut.operations)!==snapshotKey(expectedOperations)||snapshotKey(cut.removed)!==snapshotKey(expectedRemoved)){issue('CUT_ACCOUNTING_MISMATCH',path);cutErrors++;}
    const actual={x0:place.origin.u+k.x0,x1:place.origin.u+k.x1,y0:add(place.origin.v,k.y0),y1:add(place.origin.v,k.y1)};
    if(!sameRect(actual,foot.rect))issue('FOOTPRINT_MISMATCH',path);
    if(actual.x0<cover.rect.x0||actual.x1>cover.rect.x1||cmp(actual.y0,cover.rect.y0)<0||cmp(actual.y1,cover.rect.y1)>0)issue('OUTSIDE_REQUIRED_COVER',path);
    removed.push(sub(area(original),area(k)));derived.push({id,faceId:blank.faceId,rect:actual,place,blank,cut,foot});
  }
  for(const name of ['placements','cuts','footprints'])if(c[name].length!==c.blanks.length||c[name].some(x=>!ids.has(x?.blankId)))issue('SHEET_IDENTITY_MISMATCH',name);
  let coverArea=Z,lapArea=Z;const expectedJoints=[];
  for(const cover of covers){
    const sheets=derived.filter(s=>s.faceId===cover.faceId).sort((a,b)=>a.rect.x0-b.rect.x0);
    const proof=unionProof(sheets.map(s=>s.rect),cover.rect);gaps.push(...proof.gaps.map(r=>({faceId:cover.faceId,rect:r,areaMm2:area(r)})));coverArea=add(coverArea,area(cover.rect));
    if(proof.gaps.length)issue('COVERAGE_GAP',cover.faceId);
    let previous=null;
    for(let i=0;i<sheets.length;i++){
      const s=sheets[i],r=s.rect;
      if(s.place.sequence!==i+1){issue('INSTALL_SEQUENCE_INVALID',s.id);jointErrors++;}
      if(!previous&&r.x0!==0){issue('FIRST_LAST_POSITION_INVALID',s.id);jointErrors++;}
      if(i===sheets.length-1&&r.x1!==cover.rect.x1){issue('FIRST_LAST_POSITION_INVALID',s.id);jointErrors++;}
      if(s.cut.operations.some(o=>o.edge==='RIGHT')&&i!==sheets.length-1){issue('CRITICAL_EDGE_CUT',s.id);cutErrors++;}
      const overlap=previous?intersection(previous.rect,r):null;
      const contributed={...r,x0:overlap?overlap.x1:r.x0};
      if(snapshotKey(s.foot.overlap)!==snapshotKey(overlap?[overlap]:[])||snapshotKey(s.foot.newCover)!==snapshotKey(rect(contributed)?[contributed]:[]))issue('COVERAGE_REGION_MISMATCH',s.id);
      if(previous){
        if(!overlap||known('sideLap')&&overlap.x1-overlap.x0!==p.sideLap.value||!eq(previous.rect.y0,r.y0)||!eq(previous.rect.y1,r.y1)||known('advance')&&r.x0-previous.rect.x0!==p.advance.value){issue('SIDE_OVERLAP_MISMATCH',s.id);jointErrors++;}
        if(known('edgePair')&&snapshotKey(p.edgePair.value)!=='["RIGHT","LEFT"]'){issue('EDGE_PAIR_FORBIDDEN',s.id);jointErrors++;}
        if(overlap)expectedJoints.push({id:previous.id+'>'+s.id,type:'SIDE',sheets:[previous.id,s.id],edges:['RIGHT','LEFT'],rect:overlap,direction:'LEFT_TO_RIGHT',support:'NO_END_JOINTS',seal:'NONE_IN_SYNTHETIC_MODEL',phase:'NONE_IN_SYNTHETIC_MODEL',rule:'sideLap',evidence:'TEST_ONLY'});
      }
      // All pairs, including non-neighbours: prevent hidden triple coverage.
      for(let j=0;j<i;j++){const inter=intersection(sheets[j].rect,r);if(inter){lapArea=add(lapArea,area(inter));if(j!==i-1){issue('NON_NEIGHBOUR_OVERLAP',s.id);jointErrors++;}}}
      previous=s;
    }
  }
  for(const joint of c.joints)if(joint?.type==='END'){issue('END_SUPPORT_UNCONFIRMED',joint.id);issue('END_JOINTS_UNSUPPORTED',joint.id,'UNVERIFIED_PROFILE');jointErrors++;}
  if(snapshotKey(c.joints)!==snapshotKey(expectedJoints)){issue('JOINT_GEOMETRY_MISMATCH');jointErrors++;}
  coverageProven=gaps.length===0&&derived.length===c.blanks.length&&derived.length>0;
  cutsProven=cutErrors===0&&!unverified&&coverageProven;
  jointsProven=jointErrors===0&&!unverified&&coverageProven;
  const retained=sum(derived.map(s=>area(s.rect))),removedArea=sum(removed),grossArea=sum(gross);
  metrics={blankCount:c.blanks.length,runningLengthMm:sum(running),grossAreaMm2:grossArea,coverAreaMm2:coverArea,retainedAreaMm2:retained,removedAreaMm2:removedArea,lapAreaMm2:lapArea};
  if(!eq(add(retained,removedArea),grossArea)||coverageProven&&!eq(sub(retained,lapArea),coverArea))issue('METAL_CONSERVATION_MISMATCH');
  if(snapshotKey(c.claimedMetrics)!==snapshotKey(metrics))issue('METRIC_MISMATCH');
  // INVALID never promotes a coverage/cut/joint claim to a valid simulation.
  return finish();
}

export function validateCompoundRow(raw){
  const diagnostics=[];const reject=()=>freezeSnapshot({accepted:false,orderExportAllowed:false,coverMm:null,diagnostics:['INVALID_COMPOUND_ROW']});
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!dtoTree(raw)||!Array.isArray(raw.lengthsMm)||raw.lengthsMm.length<2||raw.lengthsMm.length>16||!raw.lengthsMm.every(x=>int(x)&&x>0)||!int(raw.lapMm)||raw.lapMm<=0||raw.lengthsMm.some(x=>raw.lapMm>=x)||!int(raw.claimedCoverMm))return reject();
  const coverMm=raw.lengthsMm.reduce((a,b)=>a+b,0)-(raw.lengthsMm.length-1)*raw.lapMm;
  if(coverMm!==raw.claimedCoverMm)diagnostics.push('END_LAP_ACCOUNTING_MISMATCH');
  if(raw.support!=='CONFIRMED_EXACT')diagnostics.push('END_SUPPORT_UNCONFIRMED');
  diagnostics.push('ARITHMETIC_ONLY_END_ROWS_NOT_AUTHORIZED');
  return freezeSnapshot({accepted:false,orderExportAllowed:false,coverMm,diagnostics});
}
