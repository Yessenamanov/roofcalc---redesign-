import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {templateDefinitions,templateInput,calculateMultiSlopePreview,validateFaceLayout} from '../poc/multi-slope-preview.mjs';
import {connectedDefaults,calculateConnectedRoofDraft} from '../prototype/connected-roof-draft.mjs';
import {boundaryFromEave,calculateRequiredCover} from '../prototype/required-cover.mjs';
import {calculateCoverLayout,rowDefaults} from '../prototype/cover-layout.mjs';
import {metalProfileDefaults} from '../prototype/metal-tile-rules.mjs';
const start=performance.now(),out='verification/stage11';await mkdir(out,{recursive:true});
const cases=[],snapshots=[],negative=[];
const near=(a,b,bound,label)=>assert.ok(Math.abs(a-b)<=bound,`${label}: ${a} != ${b}, bound ${bound}`);
const variants=[];
for(const family of ['S11','S13']){
  const defaults=templateDefinitions.find(t=>t.id===family).defaults;
  for(const dl of [-1,0,1,2])for(const dw of [-1,0,1,2])variants.push({family,params:{...defaults,L:defaults.L+dl,W:defaults.W+dw}});
}
for(const family of ['S12','S19','S20']){
  const defaults=templateDefinitions.find(t=>t.id===family).defaults;
  for(const delta of [-1,0,1])variants.push({family,params:{...defaults,L:defaults.L+delta,W:defaults.W+delta}});
}
function roof(family,params){return {...structuredClone(connectedDefaults),template:family,params:Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)]))};}
function spatialArea(model){return model.faces.reduce((sum,f)=>{const a=model.vertices[f[0]];for(let i=1;i<f.length-1;i++){const b=model.vertices[f[i]].map((v,j)=>v-a[j]),c=model.vertices[f[i+1]].map((v,j)=>v-a[j]);sum+=Math.hypot(b[1]*c[2]-b[2]*c[1],b[2]*c[0]-b[0]*c[2],b[0]*c[1]-b[1]*c[0])/2;}return sum;},0);}
for(const {family,params} of variants){
 const raw=roof(family,params),topology=calculateMultiSlopePreview(templateInput(family,params));
 assert.equal(topology.geometry.geometryStatus,'GEOMETRY_VALID');assert.ok(topology.faces.every(f=>validateFaceLayout(f).coverageProven));
 const base=calculateConnectedRoofDraft(raw),{L,W,h,a}=params;
 const analytic=family==='S11'?2*(L-a)*Math.hypot(W/2,h)+W*Math.hypot(a,h):family==='S13'?L*Math.hypot(W/2,h)+W*Math.hypot(L/2,h):spatialArea(base.geometryInput.model);
 near(base.metrics.roofAreaMm2,analytic,base.validation.numericAreaErrorBoundMm2,'Independent analytic/spatial roof area');
 const expectedVertices=family==='S13'?{A:[L/2,W/2,h]}:family==='S11'?{R0:[a,W/2,h],R1:[L-a,W/2,h]}:{};
 for(const [id,v]of Object.entries(expectedVertices))assert.deepEqual(base.geometryInput.model.vertices[id],v);
 // Faces share the same vertex IDs and opposed edge incidences, checked separately here.
 const edges=new Map();for(const face of base.geometryInput.model.faces)for(let i=0;i<face.length;i++){const x=face[i],y=face[(i+1)%face.length],key=[x,y].sort().join('/');const list=edges.get(key)??[];list.push([x,y]);edges.set(key,list);}
 for(const list of edges.values())if(list.length===2)assert.deepEqual(list[0],list[1].slice().reverse());else assert.equal(list.length,1);
 for(const material of ['PROFILED_SHEET','METAL_TILE'])for(const compound of [false,true])for(const release of ['0','50']){
   const r=structuredClone(raw);if(material==='PROFILED_SHEET')Object.assign(r,{minMm:'500',maxMm:compound?'3000':'12000',stepMm:'10'});
   const boundary=boundaryFromEave(r,release,'0'),required=calculateRequiredCover(r,boundary);
   assert.equal(required.validation.originalGeometryPreserved,true);
   for(const e of required.sharedEdges.filter(e=>e.kind==='HIP'))assert.ok(e.endpointDistanceMm<=e.numericLengthErrorBoundMm);
   const metalProfile=material==='METAL_TILE'?{...structuredClone(metalProfileDefaults),minMm:'500',maxMm:compound?'3000':'12000',orderLengthStepMm:'10',orderLengthOriginMm:'0',allowLowerTrim:'YES',allowUpperTrim:'YES'}:null;
   const input={roof:r,boundary,material,metalProfile,rows:{...rowDefaults,mode:compound?'AUTO':'WHOLE',endLapMm:'200',metalJoint:material==='METAL_TILE'?'ALIGNED_MODULE_STARTS':'UNKNOWN'}};
   const before=JSON.stringify(input),s=calculateCoverLayout(input);assert.equal(JSON.stringify(input),before);assert.deepEqual(s.calculationInput,input);
   assert.equal(s.orderExportAllowed,false);assert.equal(s.status,'DRAFT');assert.equal(s.factoryStatus,'UNVERIFIED_PROFILE');assert.equal(s.validation.coverageProven,true);assert.equal(s.validation.materialBalanceProven,true);
   near(s.metrics.roofAreaMm2,analytic,s.validation.numericAreaErrorBoundMm2,'Full layout analytical area');
   assert.equal(new Set(s.schedule.map(r=>r.id)).size,s.schedule.length);assert.equal(s.metrics.blankCount,s.schedule.length);
   assert.equal(compound?s.joints.length>0:s.joints.length===0,true);
   if(family!=='S19')assert.ok(s.schedule.some(r=>r.cuts.some(c=>c.edge==='DIAGONAL')));
   const byId=new Map(s.schedule.map(r=>[r.id,r]));for(const d of s.drawings)for(const sheet of d.sheets){const row=byId.get(sheet.id);assert.equal(row.faceId,d.faceId);assert.deepEqual(row.cut_contour,sheet.keptPolygon);assert.equal(row.lengthMm,sheet.blank.height);assert.equal(row.widthMm,sheet.blank.width);}
   const key=`${family}-L${L}-W${W}-${material}-${compound?'compound':'whole'}-eave${release}`;
   cases.push({key,family,params,material,compound,release,analyticAreaMm2:analytic,sheets:s.schedule.length,joints:s.joints.length});snapshots.push({key,snapshot:s});
 }
 for(const material of ['PROFILED_SHEET','METAL_TILE']){
   const r=structuredClone(raw);if(material==='PROFILED_SHEET')r.maxMm='100';
   const input={roof:r,boundary:boundaryFromEave(r,'0'),material,metalProfile:material==='METAL_TILE'?{...structuredClone(metalProfileDefaults),maxMm:'100',allowUpperTrim:'NO',allowLowerTrim:'NO'}:null,rows:{...rowDefaults,mode:'WHOLE'}};
   assert.throws(()=>calculateCoverLayout(input),e=>e.status==='INVALID');negative.push({family,params,material,case:'impossible whole length',pass:true});
   if(params.W===8001&&(family==='S11'&&params.L===12000||family==='S13'&&params.L===12001)){
     input.rows={...rowDefaults,mode:'AUTO',endLapMm:'200'};
     assert.throws(()=>calculateCoverLayout(input),e=>e.status==='INVALID');negative.push({family,params,material,case:'impossible compound: max shorter than end lap',pass:true});
   }
 }
}
for(const family of ['S11','S13'])for(const [field,value]of [['W',8000.5],['L',12000.25],['h',0],['W',100001]]){
 const params={...templateDefinitions.find(t=>t.id===family).defaults,[field]:value};assert.throws(()=>calculateConnectedRoofDraft(roof(family,params)));negative.push({family,field,value,pass:true});
}
for(const value of [4000.25,4000.1,NaN,Infinity]){const input=templateInput('S13');input.model.vertices.A[1]=value;assert.equal(calculateMultiSlopePreview(input).summary,null);negative.push({case:'off half-grid',value:String(value),pass:true});}
await writeFile(out+'/number-snapshots.json',JSON.stringify(snapshots)+'\n');
const report={status:'PASS',durationMs:performance.now()-start,cases,negative,sheets:snapshots.reduce((n,r)=>n+r.snapshot.schedule.length,0)};await writeFile(out+'/numbers.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,cases:cases.length,negative:negative.length,sheets:report.sheets,durationMs:report.durationMs}));
