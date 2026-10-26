import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateCoverLayout,rowDefaults} from './cover-layout.mjs';
import {calculateConnectedRoofDraft,connectedDefaults,connectedTemplates} from './connected-roof-draft.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {metalProfileDefaults} from './metal-tile-rules.mjs';

const input=(h=520,extra={})=>{
  const roof={...structuredClone(connectedDefaults),template:'S19',params:{L:'12000',W:'3300',r:'1650',h:String(h)},stepMm:'10',...extra};
  return {roof,boundary:structuredClone(boundaryFromEave(roof,'0','0')),material:'PROFILED_SHEET',metalProfile:null,rows:{...rowDefaults,mode:'WHOLE'}};
};
const lengths=r=>r.schedule.map(s=>s.lengthMm);
const expectLength=(raw,length)=>{
  const result=calculateCoverLayout(raw);
  assert.ok(result.schedule.every(s=>s.lengthMm===length),JSON.stringify(lengths(result)));
  return result;
};
const refusal=raw=>assert.throws(()=>calculateCoverLayout(raw),e=>e.status==='INVALID'&&/нет полного покрытия/.test(e.message));

test('LENGTH-01: exact 1730 boundary and both neighbouring geometries, including no-step max',()=>{
  for(const [h,expected]of [[519,1730],[520,1730],[521,1740]])expectLength(input(h),expected);
  const result=expectLength(input(520,{maxMm:'1730'}),1730);
  assert.deepEqual([result.metrics.blankCount,result.metrics.runningLengthMm,result.metrics.grossAreaMm2],[22,38060,43769000]);
  expectLength(input(520,{stepMm:'',maxMm:'1730'}),1730);
  refusal(input(521,{maxMm:'1730'}));
  refusal(input(521,{stepMm:'',maxMm:'1730'}));
});

test('LENGTH-01: zero-boundary whole rows retain exact base length decisions across every template',()=>{
  for(const def of connectedTemplates)for(const stepMm of ['','10']){
    const raw=input();raw.roof={...raw.roof,template:def.id,params:Object.fromEntries(Object.entries(def.defaults).map(([k,v])=>[k,String(v)])),stepMm};
    raw.boundary=boundaryFromEave(raw.roof,'0','0');
    const base=calculateConnectedRoofDraft(raw.roof),result=calculateCoverLayout(raw);
    assert.deepEqual(result.schedule.map(s=>[s.id,s.lengthMm]),base.schedule.map(s=>[s.id,s.lengthMm]),def.id+' step '+stepMm);
  }
  for(const [r,h]of [[2800,4500],[3000,4000],[1650,519],[1650,520],[1650,521]]){
    const raw=input(h);raw.roof.params.r=String(r);raw.roof.params.W=String(2*r);raw.boundary=boundaryFromEave(raw.roof,'0');
    assert.deepEqual(lengths(calculateCoverLayout(raw)),lengths(calculateConnectedRoofDraft(raw.roof)));
  }
});

test('LENGTH-01: genuinely changed fractional cover below/on/above a step and max',()=>{
  for(const [ridge,expected]of [['0.125001',1730],['0.125',1730],['0.124999',1740]]){
    const raw=input();raw.boundary={faces:{F1:{eaveMm:'0.125',ridgeMm:ridge},F2:{eaveMm:'0.125',ridgeMm:ridge}}};
    expectLength(raw,expected);
    raw.roof.maxMm='1730';if(expected===1740)refusal(raw);else expectLength(raw,1730);
  }
  const raw=input();raw.boundary.faces.F1={eaveMm:'0.125',ridgeMm:'0.125'};raw.boundary.faces.F2={eaveMm:'10.25',ridgeMm:'0.25'};
  const result=calculateCoverLayout(raw);
  assert.ok(result.schedule.filter(s=>s.faceId==='F1').every(s=>s.lengthMm===1730));
  assert.ok(result.schedule.filter(s=>s.faceId==='F2').every(s=>s.lengthMm===1740));
});

test('LENGTH-01: a real sub-ULP extension cannot be rounded away at step or max',()=>{
  for(const delta of ['1e-6','1e-12','1e-14']){
    const raw=input();raw.boundary=boundaryFromEave(raw.roof,delta);
    expectLength(raw,1740);
    raw.roof.maxMm='1730';refusal(raw);
    raw.roof.stepMm='';refusal(raw);
  }
  const raw=input();for(const f of Object.values(raw.boundary.faces))f.ridgeMm='1e-14';
  expectLength(raw,1730);
});

test('LENGTH-01: new nonzero cover is used instead of a previously selected base length',()=>{
  const raw=input(520,{maxMm:'1730'});raw.boundary=boundaryFromEave(raw.roof,'0.25','0');refusal(raw);
  raw.roof.maxMm='1740';expectLength(raw,1740);
  raw.boundary=boundaryFromEave(raw.roof,'0','10');expectLength(raw,1720);
});

test('LENGTH-01: compound demand, end-lap, min/max/grid and module rules remain distinct',()=>{
  const raw=input(520,{maxMm:'1000',stepMm:'5'});raw.rows={...rowDefaults,endLapMm:'100',maxParts:'2'};
  const r=expectLength(raw,915);
  assert.equal(r.metrics.jointCount,22);assert.ok(r.joints.every(j=>j.endLapMm===100));
  assert.ok(r.schedule.every(s=>s.parts===2&&s.requiredLengthMm===915));
  raw.roof.minMm='920';expectLength(raw,920);
  raw.roof.minMm='';raw.roof.stepMm='10';raw.boundary=boundaryFromEave(raw.roof,'0.25');expectLength(raw,920);
  raw.rows.endLapMm='';refusal(raw);
});

test('LENGTH-01: metal caller preserves the exact requirement before applying its own lattice',()=>{
  for(const [h,expected]of [[519,1730],[520,1730],[521,1740]]){
    const raw=input(h,{stepMm:''});raw.material='METAL_TILE';raw.metalProfile={...metalProfileDefaults,orderLengthStepMm:'10',orderLengthOriginMm:'0'};
    expectLength(raw,expected);
    raw.metalProfile.maxMm='1730';if(h===521)refusal(raw);else expectLength(raw,1730);
  }
  const raw=input(520,{stepMm:''});raw.material='METAL_TILE';raw.metalProfile={...metalProfileDefaults,maxMm:'1730',orderLengthStepMm:'',orderLengthOriginMm:''};
  expectLength(raw,1730);
  for(const delta of ['1e-14','1e-100']){raw.boundary=boundaryFromEave(raw.roof,delta);refusal(raw);}
});

test('LENGTH-01: a sub-ULP length surplus cannot bypass forbidden metal upper trim',()=>{
  const raw=input(520,{stepMm:''});raw.material='METAL_TILE';raw.metalProfile={...metalProfileDefaults,orderLengthStepMm:'10',orderLengthOriginMm:'0',allowUpperTrim:'NO'};
  expectLength(raw,1730);
  for(const face of Object.values(raw.boundary.faces))face.ridgeMm='1e-14';refusal(raw);
  raw.metalProfile.orderLengthStepMm='';raw.metalProfile.orderLengthOriginMm='';expectLength(raw,1730);
});

test('LENGTH-01: sloped fractional bands use their own changed eave origin',()=>{
  const raw=input();raw.roof={...raw.roof,template:'S11',params:{L:'12000',W:'8000',h:'3000',a:'3000'}};
  raw.boundary=boundaryFromEave(raw.roof,'6');const r=calculateCoverLayout(raw);
  const first=r.schedule.filter(s=>s.faceId==='F1');
  assert.deepEqual(first.map(s=>s.lengthMm),[1920,3750,5010,5010,5010,5010,5010,5010,5010,3520,1680]);
  assert.equal(first[9].requiredLengthMm,3512); // (12000 - (9900 - 3.6))*5000/3000 + 6.
  // At the full-height bands H=5000, an actual extra 10+δ must select 5020.
  raw.boundary=structuredClone(boundaryFromEave(raw.roof,'10'));
  raw.boundary.faces.F1.eaveMm='10.00000000000001';
  assert.equal(calculateCoverLayout(raw).schedule.find(s=>s.id==='F1-04').lengthMm,5020);
});

test('LENGTH-01: an irrational changed requirement retains metal forbidden-interval decisions',()=>{
  const raw=input(3000,{stepMm:''});raw.roof.params={L:'12000',W:'9000',r:'4000',h:'3000'};
  raw.boundary={faces:{F1:{eaveMm:'0.25',ridgeMm:'0'},F2:{eaveMm:'0.25',ridgeMm:'0'}}};
  raw.material='METAL_TILE';raw.metalProfile={...metalProfileDefaults,orderLengthStepMm:'10',orderLengthOriginMm:'0',forbiddenIntervals:[{fromMm:'5830',toMm:'5840',includeFrom:true,includeTo:true}]};
  let r=calculateCoverLayout(raw);
  assert.ok(r.schedule.filter(s=>s.faceId==='F1').every(s=>s.lengthMm===5010));
  assert.ok(r.schedule.filter(s=>s.faceId==='F2').every(s=>s.lengthMm===5850));
  raw.metalProfile.orderLengthStepMm='';raw.metalProfile.orderLengthOriginMm='';
  raw.metalProfile.forbiddenIntervals=[{fromMm:'5831',toMm:'5832',includeFrom:true,includeTo:false}];r=calculateCoverLayout(raw);
  assert.ok(r.schedule.filter(s=>s.faceId==='F2').every(s=>s.lengthMm===5832));
});

test('LENGTH-01: refuse when numeric strip count cannot represent the exact changed cover',()=>{
  const raw=input();raw.roof={...raw.roof,template:'S11',params:{L:'1150',W:'8000',h:'3000',a:'200'}};
  raw.boundary=boundaryFromEave(raw.roof,'1e-14');
  assert.throws(()=>calculateCoverLayout(raw),e=>e.code==='NUMERIC_LENGTH_UNPROVEN'&&e.status==='UNSUPPORTED');
});
