import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateConnectedRoofDraft as calculate,connectedDefaults,connectedTemplates,createConnectedSession,ConnectedInputError} from './connected-roof-draft.mjs';
import {calculateMultiSlopePreview} from '../poc/multi-slope-preview.mjs';
const fixtures=JSON.parse(readFileSync(new URL('../ROOF_GEOMETRY_ORACLES.json',import.meta.url))).positives;
const input=(id='S19',params={},patch={})=>({...connectedDefaults,template:id,
  params:Object.fromEntries(Object.entries({...connectedTemplates.find(t=>t.id===id).defaults,...params}).map(([k,v])=>[k,String(v)])),...patch});
const near=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(1e-6,Math.abs(b)*2e-12),`${a} != ${b}`);
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1];},0))/2;
// Independent edge equations + integration at every u event. Does not use core
// clipping/envelope helpers, surface charts, or the reported per-strip maximum.
function section(poly,x){const ys=[];for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length];if(x<Math.min(a[0],b[0])||x>Math.max(a[0],b[0]))continue;
  if(a[0]===b[0])ys.push(a[1],b[1]);else ys.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
}return ys.length?[Math.min(...ys),Math.max(...ys)]:[0,0];}
function integrate(poly,a,b){
  const lo=Math.max(a,Math.min(...poly.map(p=>p[0]))),hi=Math.min(b,Math.max(...poly.map(p=>p[0])));
  if(lo>=hi)return {area:0,max:0};
  const xs=[...new Set([lo,hi,...poly.map(p=>p[0]).filter(x=>x>lo&&x<hi)])].sort((a,b)=>a-b);
  let total=0,max=0;for(let i=0;i<xs.length;i++){
    const s=section(poly,xs[i]);max=Math.max(max,s[1]);
    if(i){const p=section(poly,xs[i-1]);total+=(xs[i]-xs[i-1])*((s[1]-s[0])+(p[1]-p[0]))/2;}
  }return {area:total,max};
}
function audit(r){
  const totals={count:0,run:0,area:0,gross:0,retained:0,lap:0,removed:0};
  for(const f of r.drawings){
    const points=r.geometryInput.model.faces[Number(f.faceId.slice(1))-1].map(id=>r.geometryInput.model.vertices[id]);
    // Fan cross products from 3D, independent of chart, area fields and POC03.
    let trueArea=0;for(let k=1;k<points.length-1;k++){
      const a=points[k].map((x,j)=>x-points[0][j]),b=points[k+1].map((x,j)=>x-points[0][j]);
      trueArea+=Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])/2;
    }
    near(trueArea,area(f.coverPolygon));let kept=0,gross=0,waste=0;
    for(const s of f.sheets){
      const ref=integrate(f.coverPolygon,s.blank.x,s.blank.x+s.blank.width);
      near(ref.max,s.requiredLengthMm);near(ref.area,s.retainedAreaMm2);
      near(area(s.keptPolygon),ref.area);near(s.removedPolygons.reduce((v,p)=>v+area(p),0)+ref.area,s.widthMm*s.lengthMm);
      near(s.overlapPolygons.reduce((v,p)=>v+area(p),0),s.lapAreaMm2);
      assert.deepEqual(s.keptPolygon,s.cut_contour);assert.ok(s.lengthMm>=s.requiredLengthMm);
      const row=r.schedule.find(x=>x.id===s.id);assert.equal(row.lengthMm,s.blank.height);
      assert.equal(s.blank.x,(s.sequence-1)*Number(r.input.workingWidthMm));
      for(const [x,y]of s.keptPolygon){assert.ok(x>=s.blank.x&&x<=s.blank.x+s.blank.width);assert.ok(y>=0&&y<=s.blank.height+1e-8);}
      kept+=ref.area;gross+=s.widthMm*s.lengthMm;waste+=s.cutAreaMm2+s.roundingAreaMm2;
      totals.run+=s.lengthMm;totals.count++;
    }
    const fm=r.faces.find(x=>x.faceId===f.faceId).metrics;
    near(fm.roofAreaMm2,trueArea);near(fm.retainedAreaMm2,kept);near(fm.grossAreaMm2,gross);near(fm.lapAreaMm2,kept-trueArea);near(gross,trueArea+fm.lapAreaMm2+waste);
    totals.area+=trueArea;totals.gross+=gross;totals.retained+=kept;totals.lap+=kept-trueArea;totals.removed+=waste;
  }
  const m=r.metrics;for(const [key,metric]of [['count','blankCount'],['run','runningLengthMm'],['area','roofAreaMm2'],['gross','grossAreaMm2'],['retained','retainedAreaMm2'],['lap','lapAreaMm2'],['removed','removedAreaMm2']])near(m[metric],totals[key]);
  assert.equal(new Set(r.schedule.map(s=>s.id)).size,r.schedule.length);
  assert.deepEqual(r.groups.flatMap(g=>g.ids).sort(),r.schedule.map(s=>s.id).sort());
  for(const g of r.groups){assert.equal(g.count,g.ids.length);for(const id of g.ids)near(r.schedule.find(s=>s.id===id).lengthMm,g.lengthMm);}
  assert.equal(r.orderExportAllowed,false);assert.equal(r.offcutReuseAllowed,false);assert.equal(r.compoundRowsAllowed,false);assert.equal(r.status,'DRAFT');
}
for(const def of connectedTemplates)test(def.id+': unmodified JSON, full gross-strip lengths, per-face and roof ledger',()=>{
  const raw=input(def.id),before=structuredClone(raw),r=calculate(raw),fixture=fixtures.find(f=>f.id===def.id);
  assert.deepEqual(r.geometryInput.model,{vertices:fixture.vertices,faces:fixture.faces});
  near(r.metrics.roofAreaMm2/1e6,fixture.expected.areaM2);audit(r);assert.deepEqual(raw,before);
  assert.equal(r.edges.filter(e=>e.faceIds.length===2).length,{S19:1,S20:3,S11:5,S12:5,S13:4}[def.id]);
  assert.ok(Object.isFrozen(r));assert.ok(Object.isFrozen(r.drawings[0].sheets[0].blank));
});
test('all families recalculate sizes; reflected asymmetric hips preserve area but change strips',()=>{
  for(const def of connectedTemplates){const original=calculate(input(def.id)),changed=calculate(input(def.id,{L:14000,W:10000,h:3700}));
    assert.notDeepEqual(original.geometryInput,changed.geometryInput);assert.notDeepEqual(original.metrics,changed.metrics);audit(changed);
  }
  const a=calculate(input('S12')),b=calculate(input('S12',{a:2400,c:2000,r:4500}));near(a.metrics.roofAreaMm2,b.metrics.roofAreaMm2);
  assert.notDeepEqual(a.schedule.map(s=>s.requiredLengthMm),b.schedule.map(s=>s.requiredLengthMm));audit(b);
});
test('edge strips, peak inside gross width, exact grid ceiling, multi-overlaps and no-lap',()=>{
  for(const patch of [{grossWidthMm:'12000'}, {grossWidthMm:'1100'}, {grossWidthMm:'3100',workingWidthMm:'100'},
    {grossWidthMm:'1150',workingWidthMm:'1'}, {grossWidthMm:'6000',workingWidthMm:'5000'}]){
    if(patch.workingWidthMm==='1'){assert.throws(()=>calculate(input('S13',{},patch)),e=>e.status==='UNSUPPORTED');continue;}
    audit(calculate(input('S13',{},patch)));
  }
  const grid=calculate(input('S19',{}, {minMm:'5001',stepMm:'10'}));assert.equal(grid.schedule[0].lengthMm,5010);assert.equal(grid.schedule.at(-1).lengthMm,5840);audit(grid);
  const peaked=calculate(input('S13',{}, {grossWidthMm:'7000',workingWidthMm:'6000'}));assert.equal(peaked.drawings[0].sheets[0].requiredLengthMm,5000);audit(peaked);
});
test('max and impossible grids diagnose exact failing leaves; MP20 gains no authority',()=>{
  for(const patch of [{maxMm:'5000'},{minMm:'4999',maxMm:'5001',stepMm:'3000'},{profile:'MP20',maxMm:'1'}]){
    const r=calculate(input('S12',{},patch));audit(r);assert.equal(r.factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');
    assert.equal(r.schedule.filter(s=>s.exceedsMax).length,r.diagnostics.length);assert.ok(r.diagnostics.every(d=>r.schedule.some(s=>s.id===d.sheetId&&s.faceId===d.faceId&&s.exceedsMax)));
  }
  assert.equal(calculate(input('S19',{}, {profile:'MP20'})).factoryStatus,'UNVERIFIED_PROFILE');
});
test('degenerate geometry, uncontained ridge, strict DTO/constraints fail closed before arithmetic',()=>{
  for(const raw of [null,[],{},false,{...input(),params:[]},{...input(),params:{L:'12000'}},
    {...input(),params:{...input().params,foo:'1'}},{...input(),geometryInput:{}},
    input('S19',{h:0}),input('S19',{r:9000}),input('S11',{a:6000}),input('S13',{W:8000.5}),
    input('S19',{}, {grossWidthMm:'100',workingWidthMm:'101'}),input('S19',{}, {minMm:'100',maxMm:'99'}),
    input('S19',{}, {profile:'TEST'}),input('S19',{}, {profile:'MP20',grossWidthMm:'1200'}),
    input('S19',{}, {maxMm:NaN}),input('S19',{}, {stepMm:'0'}),input('S19',{}, {minMm:false}),input('S19',{}, {workingWidthMm:'Infinity'}),
    input('S19',{L:'1.5'}),input('S19',{L:100001}),{...input(),template:'VALLEY'}])assert.throws(()=>calculate(raw),ConnectedInputError);
  let accessed=false;const raw=input();Object.defineProperty(raw.params,'L',{get(){accessed=true;return '12000';},enumerable:true});assert.throws(()=>calculate(raw),ConnectedInputError);assert.equal(accessed,false);
  const cycle=input();cycle.params.L=cycle;assert.throws(()=>calculate(cycle),ConnectedInputError);
});
test('shared topology defects cannot hide as disconnected valid faces',()=>{
  const base=calculate(input('S12')).geometryInput;
  for(const mutate of [x=>{x.model.vertices.R1[2]++;},x=>{x.model.faces[1].reverse();},x=>{x.model.faces.pop();x.eaves.pop();},x=>{
    x.model.vertices.COPY=[...x.model.vertices.R1];x.model.faces[1]=x.model.faces[1].map(v=>v==='R1'?'COPY':v);
  }]){
    const raw=structuredClone(base);mutate(raw);const result=calculateMultiSlopePreview(raw);
    // Missing a side is a valid three-face topological surface to POC03, so the
    // UI cannot accept arbitrary models: strict template DTO rejects it above.
    if(raw.model.faces.length===4)assert.notEqual(result.geometry?.geometryStatus,'GEOMETRY_VALID');
    assert.throws(()=>calculate({...input('S12'),geometryInput:raw}),ConnectedInputError);
  }
});
test('session removes stale snapshot on every geometry/profile update and after failure',()=>{
  const session=createConnectedSession();const first=session.calculate();assert.equal(first.kind,'CONNECTED_ROOF_DRAFT');
  for(const raw of [input('S20'),input('S19',{L:14000}),input('S19',{}, {grossWidthMm:'1200'}),input('S19',{}, {stepMm:'10'})]){
    session.update(raw);assert.equal(session.result,null);const next=session.calculate();assert.notEqual(next,first);
  }
  session.update({...input(),params:null});assert.equal(session.result,null);assert.throws(()=>session.calculate(),ConnectedInputError);assert.equal(session.result,null);
});
test('bounded deterministic parameter changes retain global accounting and numerical core area',()=>{
  for(let i=0;i<35;i++){
    const def=connectedTemplates[i%5],params={L:12000+2*i*23,W:8000+2*i*11,h:2000+i*31};
    if(Object.hasOwn(def.defaults,'r'))params.r=2500+i*17;
    if(Object.hasOwn(def.defaults,'a'))params.a=1000+i*13;
    if(Object.hasOwn(def.defaults,'c'))params.c=1500+i*7;
    audit(calculate(input(def.id,params,{grossWidthMm:String(1000+i*17),workingWidthMm:String(900+i*7),stepMm:i%2?'10':''})));
  }
});
