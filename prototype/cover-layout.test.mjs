import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateCoverLayout,rowDefaults,polygonArea} from './cover-layout.mjs';
import {connectedDefaults,connectedTemplates} from './connected-roof-draft.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {metalProfileDefaults} from './metal-tile-rules.mjs';
const input=(id='S19',overrides={})=>{
  const def=connectedTemplates.find(t=>t.id===id),roof={...structuredClone(connectedDefaults),template:id,params:Object.fromEntries(Object.entries(def.defaults).map(([k,v])=>[k,String(v)])),...overrides};
  return {roof,boundary:boundaryFromEave(roof,'0','0'),material:'PROFILED_SHEET',metalProfile:null,rows:structuredClone(rowDefaults)};
};
const balance=r=>{const bound=r.validation.numericAreaErrorBoundMm2;for(const m of [r.metrics,...r.faces.map(f=>f.metrics)])assert.ok(Math.abs(m.grossAreaMm2-m.coverAreaMm2-m.sideLapAreaMm2-m.endLapAreaMm2-m.geometricCutAreaMm2-m.roundingAreaMm2)<=bound);};
test('corrective #3: explicit trim prohibition covers diagonal cuts even with endpoints at the extrema',()=>{
  const raw=input('S20',{params:{L:'1100',W:'800',r:'400',h:'300',c:'300'}});
  raw.material='METAL_TILE';raw.rows.mode='WHOLE';
  raw.metalProfile={...metalProfileDefaults,allowUpperTrim:'NO'};
  assert.throws(()=>calculateCoverLayout(raw),/верхняя или диагональная подрезка/);
  raw.metalProfile.allowUpperTrim='YES';
  const allowed=calculateCoverLayout(raw);
  assert.deepEqual(allowed.schedule.map(r=>r.id),['F1-01','F2-01','F3-01']);
  assert.equal(allowed.schedule.find(r=>r.id==='F2-01').cuts.filter(c=>c.edge==='DIAGONAL').length,2);
  balance(allowed);
  const rectangular=input();
  rectangular.material='METAL_TILE';rectangular.metalProfile={...metalProfileDefaults,allowUpperTrim:'NO'};
  assert.deepEqual([...new Set(calculateCoverLayout(rectangular).schedule.flatMap(r=>r.cuts.map(c=>c.edge)))],['RIGHT']);
});
test('corrective #5: exact pitch boundary agrees in AUTO and WHOLE and supports split rows when required',()=>{
  const raw=input();
  raw.material='METAL_TILE';raw.metalProfile={...metalProfileDefaults};
  raw.boundary=boundaryFromEave(raw.roof,'0.034','0.034');
  raw.rows={...rowDefaults,mode:'WHOLE',endLapMm:'100',maxParts:'2',metalJoint:'ALIGNED_MODULE_STARTS'};
  const whole=calculateCoverLayout(raw);assert.equal(whole.schedule.length,22);
  raw.rows.mode='AUTO';
  const auto=calculateCoverLayout(raw);
  assert.deepEqual(auto.schedule,whole.schedule);
  assert.deepEqual(auto.metrics,whole.metrics);
  raw.metalProfile.maxMm='3400';
  const split=calculateCoverLayout(raw);
  assert.equal(split.joints.length,22);
  for(const j of split.joints)assert.equal(j.endLapMm,100);
  const upper=split.schedule.find(r=>r.id==='F1-01.2');
  assert.equal(upper.origin.v,2449.966); // floor((5000 - 100) / 2 / 350) * 350 from the required eave.
  balance(split);
});
test('corrective #6: impossible compound rows do not consume the search budget',()=>{
  const raw=input('S19',{grossWidthMm:'250',workingWidthMm:'240'});
  raw.roof.params.L='30000';
  raw.rows.mode='WHOLE';const whole=calculateCoverLayout(raw);
  assert.equal(whole.schedule.length,250);
  raw.rows.mode='AUTO';
  for(const [endLapMm,maxParts]of [['','8'],['0','8'],['100','1']]){
    Object.assign(raw.rows,{endLapMm,maxParts});
    const auto=calculateCoverLayout(raw);
    assert.deepEqual(auto.schedule,whole.schedule);
    assert.equal(auto.optimization.checkedCandidates,250);
  }
  Object.assign(raw.rows,{endLapMm:'100',maxParts:'8'});
  assert.throws(()=>calculateCoverLayout(raw),/Лимит 4096 кандидатов/);
});
for(const id of ['S19','S20','S11','S12','S13'])test(id+' whole and compound cover all faces; material partition',()=>{
  const raw=input(id),a=calculateCoverLayout(raw);balance(a);assert.equal(a.faces.length,id==='S19'?2:id==='S20'?3:4);
  Object.assign(raw.roof,{minMm:'500',maxMm:'3000',stepMm:'10'});raw.rows.endLapMm='200';const b=calculateCoverLayout(raw);balance(b);
  assert.ok(b.joints.length);assert.ok(b.schedule.every(s=>s.lengthMm>=500&&s.lengthMm<=3000&&s.lengthMm%10===0));
  assert.equal(new Set(b.schedule.map(s=>s.id)).size,b.schedule.length);assert.equal(b.groups.reduce((s,g)=>s+g.count,0),b.schedule.length);
  for(const row of b.optimization.rows){const accepted=row.candidates.filter(c=>c.accepted).sort((a,b)=>a.grossAreaMm2-b.grossAreaMm2||a.parts-b.parts||a.policy.localeCompare(b.policy));assert.equal(accepted[0].policy,row.selected.policy);assert.equal(accepted[0].parts,row.selected.parts);}
  assert.ok(Object.isFrozen(b.drawings[0].sheets[0].keptPolygon[0]));assert.equal(b.orderExportAllowed,false);
});
test('long rectangular independent lower bounds and min/max/grid',()=>{
  const raw=input('S19',{minMm:'500',maxMm:'3000',stepMm:'10'});raw.rows.endLapMm='200';const r=calculateCoverLayout(raw);
  for(const face of r.faces){const rs=r.schedule.filter(s=>s.faceId===face.faceId),parts=face.faceId==='F1'?2:3,total=face.faceId==='F1'?5200:6240;assert.equal(rs.length,11*parts);assert.equal(rs.reduce((s,x)=>s+x.lengthMm,0),11*total);}
});
test('eave changes nominal area, raw measured geometry stays identical',()=>{
  const raw=input('S11'),a=calculateCoverLayout(raw);raw.boundary=boundaryFromEave(raw.roof,'100','20');const b=calculateCoverLayout(raw);
  assert.deepEqual(a.geometryInput,b.geometryInput);assert.equal(a.metrics.roofAreaMm2,b.metrics.roofAreaMm2);assert.notEqual(a.metrics.coverAreaMm2,b.metrics.coverAreaMm2);assert.notEqual(a.metrics.grossAreaMm2,b.metrics.grossAreaMm2);balance(b);
});
test('no impossible whole sheet or missing/end lap swallowed as a valid solution',()=>{
  const raw=input('S19',{maxMm:'3000'});raw.rows.mode='WHOLE';assert.throws(()=>calculateCoverLayout(raw),/нет полного покрытия/);
  raw.rows.mode='AUTO';assert.throws(()=>calculateCoverLayout(raw),/положительный торцевой нахлёст/);raw.rows.endLapMm='3000';assert.throws(()=>calculateCoverLayout(raw),/положительного полезного участка/);
});
test('wide side overlaps and seam intersections counted once',()=>{
  const raw=input('S11',{grossWidthMm:'2500',workingWidthMm:'1000',maxMm:'3000',stepMm:'10'});raw.rows.endLapMm='200';const r=calculateCoverLayout(raw);balance(r);
  for(const d of r.drawings){const sum=d.sheets.reduce((s,x)=>s+polygonArea(x.keptPolygon),0);assert.ok(Math.abs(sum-polygonArea(d.coverPolygon)-r.faces.find(f=>f.faceId===d.faceId).metrics.lapAreaMm2)<r.validation.numericAreaErrorBoundMm2);}
});
test('metal compound geometric simulation preserves global module anchor',()=>{
  const raw=input();raw.material='METAL_TILE';raw.metalProfile={...structuredClone(metalProfileDefaults),maxMm:'3000',orderLengthStepMm:'10',orderLengthOriginMm:'0'};raw.rows.endLapMm='200';const r=calculateCoverLayout(raw);balance(r);assert.ok(r.joints.length);assert.ok(r.diagnostics.some(d=>d.code==='METAL_JOINT_GEOMETRY_ONLY'));
  for(const d of r.drawings){const anchor=Math.min(...d.coverPolygon.map(p=>p[1]));for(const s of d.sheets)for(const y of s.moduleLinesMm)assert.ok(Math.abs(((y-anchor-50)%350+350)%350)<1e-8);}
});
test('metal impossible grid and upper end phase cannot pass by splitting',()=>{
  const raw=input();raw.material='METAL_TILE';raw.metalProfile={...structuredClone(metalProfileDefaults),maxMm:'3000',orderLengthStepMm:'10',orderLengthOriginMm:'3',upperEndPhaseMm:'0',allowUpperTrim:'NO'};raw.rows.endLapMm='200';assert.throws(()=>calculateCoverLayout(raw),/нет полного покрытия/);
});
test('accepted right-to-left installation order survives the cover extension',()=>{
  const raw=input();raw.material='METAL_TILE';raw.metalProfile={...structuredClone(metalProfileDefaults),installationDirection:'RIGHT_TO_LEFT'};const r=calculateCoverLayout(raw);
  assert.equal(r.drawings[0].installationDirection,'RIGHT_TO_LEFT');assert.equal(r.schedule[0].id,'F1-11');assert.equal(r.schedule[0].installationSequence,1);
});
test('module line resource cap is enforced across the whole roof',()=>{
  const raw=input();raw.material='METAL_TILE';raw.metalProfile={...structuredClone(metalProfileDefaults),modulePitchMm:'3',modulePhaseMm:'0'};raw.rows.mode='WHOLE';
  assert.throws(()=>calculateCoverLayout(raw),e=>e.status==='UNSUPPORTED'&&/20 000/.test(e.message));
});
test('S12 moved eave removed polygons do not contain retained sheet metal',()=>{
  const raw=input('S12');raw.boundary=boundaryFromEave(raw.roof,'100');const r=calculateCoverLayout(raw),sheet=r.drawings.find(d=>d.faceId==='F4').sheets.find(s=>s.id==='F4-02');
  assert.ok(Math.abs(sheet.removedPolygons.reduce((a,p)=>a+polygonArea(p),0)-(sheet.widthMm*sheet.lengthMm-sheet.retainedAreaMm2))<r.validation.numericAreaErrorBoundMm2);
});
test('strict DTOs and resource limits reject damaged inputs',()=>{
  const raw=input();for(const mutate of [x=>x.rows.maxParts='9',x=>x.rows.endLapMm='-1',x=>x.rows.extra=true,x=>x.material='TILE',x=>x.roof=null]){const b=structuredClone(raw);mutate(b);assert.throws(()=>calculateCoverLayout(b));}
});
