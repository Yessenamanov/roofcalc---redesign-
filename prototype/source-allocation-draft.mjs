// Stage18D: fixed P13 existence witness, never an active purchasing ledger.
import {calculateConnectedRoofDraft,connectedDefaults} from './connected-roof-draft.mjs';
import {withConnectedStandardSheets} from './connected-stock-draft.mjs';
import {freezeSnapshot} from '../poc/physical-sheet-validator.mjs';

const EPS=1e-5; // numerical area comparison in mm², NOT a production tolerance
const require=(ok,why)=>{if(!ok)throw new Error('COCUT_UNAVAILABLE: '+why);};
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=EPS;
const rect=(a,b)=>[[0,a],[1150,a],[1150,b],[0,b]];
const shift=(p,y)=>p.map(([x,v])=>[x,v+y]);
const signed=p=>p.reduce((a,v,i)=>{const q=p[(i+1)%p.length];return a+v[0]*q[1]-q[0]*v[1];},0)/2;
const area=p=>Math.abs(signed(p));
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
// All regions are convex: inherited Stage18C half-plane trims, kept parts, tail.
function intersection(a,b){
  let p=a;const sign=Math.sign(signed(b));
  for(let j=0;j<b.length&&p.length;j++){
    const out=[],v=b[j],w=b[(j+1)%b.length];
    for(let i=0;i<p.length;i++){
      const x=p[i],y=p[(i+1)%p.length],dx=sign*cross(v,w,x),dy=sign*cross(v,w,y);
      if(dx>=0)out.push(x);
      if((dx>=0)!==(dy>=0)){const t=dx/(dx-dy);out.push(x.map((n,k)=>n+t*(y[k]-n)));}
    }p=out;
  }return p;
}
function polygon(p,start=0,end=6000){
  require(Array.isArray(p)&&p.length>=3&&p.length<=16,'invalid polygon');
  require(p.every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]>=0&&v[0]<=1150&&v[1]>=start&&v[1]<=end),'polygon outside full-width slot');
  const sign=Math.sign(signed(p));require(sign&&area(p)>0,'empty polygon');
  require(p.every((v,i)=>sign*cross(v,p[(i+1)%p.length],p[(i+2)%p.length])>=-1e-7),'non-convex or damaged polygon');
  return area(p);
}
// Order is the supplied Main witness, not a general optimizer or a count override.
const witness=[
  ['F1-05','F1-10'],['F1-04','F1-09'],['F1-03','F1-08'],['F1-06','F1-01'],['F1-07','F1-02'],
  ['F2-03','F2-08'],['F2-06','F2-01'],['F2-02','F2-07'],['F2-04'],['F2-05'],
  ['F3-05','F3-10'],['F3-04','F3-09'],['F3-03','F3-08'],['F3-06','F3-01'],['F3-07','F3-02'],
  ['F4-03','F4-08'],['F4-06','F4-01'],['F4-02','F4-07'],['F4-04'],['F4-05']
];
const raw={...connectedDefaults,template:'S13',params:{L:'10000',W:'8000',h:'3000'},stepMm:'10'};
// Strict complete identity: reject stale/corrupt redundant drawings, IDs, ledgers,
// topology and safety flags too. No second geometry algorithm and no persisted state.
function canonical(x){
  if(x===null||typeof x==='boolean'||typeof x==='string')return JSON.stringify(x);
  if(typeof x==='number'){require(Number.isFinite(x),'nonfinite data');return JSON.stringify(x);}
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  require(x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x)),'invalid data');
  return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
}
let fixedIdentity;
function validateBase(base){
  require(base?.input?.template==='S13'&&base?.material==='PROFILED_SHEET','only fixed P13 profiled sheet supported');
  fixedIdentity??=canonical(withConnectedStandardSheets(calculateConnectedRoofDraft(raw)));
  require(canonical(base)===fixedIdentity,'requires unchanged P13 10000×8000×3000, CUSTOM 1150/1100, step 10, no added offsets or joints');
}
function build(base){
  const byId=new Map(base.schedule.map(r=>[r.id,r]));
  const sources=witness.map((ids,i)=>{
    const plannedSourceId='P13-SRC-'+String(i+1).padStart(2,'0');let at=0;
    const pieces=ids.map((sheetId,j)=>{
      const r=byId.get(sheetId),sourceStartMm=at;at+=r.lengthMm;
      return {sheetId,baseSourceBlankId:r.sourceBlank.id,faceId:r.faceId,selectedLengthMm:r.lengthMm,
        sourceStartMm,sourceEndMm:at,localToSource:{xOffsetMm:0,yOffsetMm:sourceStartMm,rotateDeg:0,mirrorX:false,mirrorY:false},
        retainedPolygon:shift(r.installedFootprint.polygon,sourceStartMm),
        slotRemovedRegions:r.offcuts.filter(o=>o.kind!=='SOURCE_LENGTH').map((o,k)=>({regionId:plannedSourceId+'-SLOT'+(j+1)+'-R'+String(k+1).padStart(2,'0'),polygon:shift(o.polygon,sourceStartMm),areaMm2:o.areaMm2,reusable:false})),
        newCutEndStatus:j?'UNVERIFIED_NEW_EAVE_EDGE':'SOURCE_END_ASSUMPTION_UNVERIFIED'};
    });
    const retainedAreaMm2=pieces.reduce((v,p)=>v+area(p.retainedPolygon),0);
    return {plannedSourceId,faceId:pieces[0].faceId,nominalSourceLengthMm:6000,grossWidthMm:1150,pieces,
      cutLengthSumMm:at,fullWidthTailLengthMm:6000-at,fullWidthTailPolygon:rect(at,6000),
      tailRegionId:plannedSourceId+'-TAIL',nominalGrossAreaMm2:6900000,retainedAreaMm2,
      removedAreaMm2:6900000-retainedAreaMm2,factoryVerified:false};
  });
  const retainedAreaMm2=sources.reduce((v,s)=>v+s.retainedAreaMm2,0);
  return {schema:'P13_SOURCE_ALLOCATION_TEST_ONLY_V1',status:'MATH_ONLY_UNVERIFIED_OPERATIONS',
    fixture:'P13_10000_8000_3000_G1150_W1100_STEP10',coCutEnabled:false,offcutReuseAllowed:false,
    orderExportAllowed:false,factoryVerified:false,kerfMm:null,edgePermission:'UNKNOWN',materialSku:'UNVERIFIED',
    sameFaceOnly:true,newEndLapsOnRoof:false,reuseOfDiagonalOffcuts:false,sources,
    summary:{installedSheetCount:base.schedule.length,dedicatedSourceBlankCount:base.metrics.blankCount,
      dedicatedRunningLengthMm:base.metrics.runningLengthMm,dedicatedGrossAreaMm2:base.metrics.grossAreaMm2,
      plannedSourceBlankCount:sources.length,plannedRunningLengthMm:sources.length*6000,
      plannedGrossAreaMm2:sources.length*6900000,retainedAreaMm2,removedAreaMm2:sources.length*6900000-retainedAreaMm2,
      roofCoverAreaMm2:base.metrics.coverAreaMm2,lapAreaMm2:base.metrics.lapAreaMm2,
      pairedSources:sources.filter(s=>s.pieces.length===2).length,singleSources:sources.filter(s=>s.pieces.length===1).length,
      selectedLengthSumMm:sources.reduce((v,s)=>v+s.cutLengthSumMm,0),
      unallocatedFullWidthEquivalentLengthMm:sources.reduce((v,s)=>v+s.fullWidthTailLengthMm,0),
      minPairedTailMm:Math.min(...sources.filter(s=>s.pieces.length===2).map(s=>s.fullWidthTailLengthMm)),
      fixedSequentialLowerBound:base.schedule.filter(r=>r.lengthMm>3000).length}};
}

export function validateSourceAllocation(base,candidate){
  validateBase(base);require(candidate?.sources?.length===20,'whole candidate requires 20 sources');
  const sheets=new Map(base.schedule.map(r=>[r.id,r])),seen=new Set(),sourceIds=new Set(),regionIds=new Set();let kept=0,removed=0;
  for(const src of candidate.sources){
    require(!sourceIds.has(src.plannedSourceId),'duplicate source ID');sourceIds.add(src.plannedSourceId);
    require(src.nominalSourceLengthMm===6000&&src.grossWidthMm===1150,'gross width/length changed');
    require(src.pieces.length>=1&&src.pieces.length<=2,'invalid source piece count');
    let at=0;const regions=[];
    for(const p of src.pieces){
      const r=sheets.get(p.sheetId);require(r&&!seen.has(p.sheetId),'unknown or duplicate sheet');seen.add(p.sheetId);
      require(r.faceId===src.faceId&&p.faceId===r.faceId,'cross-face piece');
      require(p.selectedLengthMm===r.lengthMm&&p.sourceStartMm===at&&p.sourceEndMm===at+r.lengthMm,'stale length or overlapping slots');
      require(canonical(p.localToSource)===canonical({xOffsetMm:0,yOffsetMm:at,rotateDeg:0,mirrorX:false,mirrorY:false}),'orientation changed');
      require(canonical(p.retainedPolygon)===canonical(shift(r.installedFootprint.polygon,at)),'retained shape changed');
      kept+=polygon(p.retainedPolygon,at,at+r.lengthMm);regions.push(p.retainedPolygon);
      for(const o of p.slotRemovedRegions){
        require(!regionIds.has(o.regionId),'duplicate region ID');regionIds.add(o.regionId);
        const a=polygon(o.polygon,at,at+r.lengthMm);require(near(a,o.areaMm2)&&o.reusable===false,'invalid removal region');removed+=a;regions.push(o.polygon);
      }at+=r.lengthMm;
    }
    require(at<=6000&&at===src.cutLengthSumMm&&6000-at===src.fullWidthTailLengthMm,'source overflow or stale tail');
    require(!regionIds.has(src.tailRegionId),'duplicate tail ID');regionIds.add(src.tailRegionId);
    const tail=polygon(src.fullWidthTailPolygon,at,6000);removed+=tail;regions.push(src.fullWidthTailPolygon);
    for(let i=0;i<regions.length;i++)for(let j=i+1;j<regions.length;j++)require(area(intersection(regions[i],regions[j]))<=EPS,'source regions overlap');
    require(near(regions.reduce((v,p)=>v+area(p),0),6900000),'source has hole or wrong balance');
  }
  require(seen.size===36&&sourceIds.size===20,'incomplete allocation');
  require(near(kept,base.metrics.retainedAreaMm2)&&near(kept+removed,138000000),'whole-roof balance changed');
  // Also reject false approvals, unknown/extra metadata and tampered summaries.
  require(canonical(candidate)===canonical(build(base)),'witness or authority metadata changed');
  return true;
}

export function tryPlanSourceAllocation(base){
  try{validateBase(base);const candidate=build(base);validateSourceAllocation(base,candidate);return freezeSnapshot({status:'AVAILABLE_TEST_ONLY',candidate});}
  catch(error){return Object.freeze({status:'UNAVAILABLE',reason:error.message,candidate:null});}
}
