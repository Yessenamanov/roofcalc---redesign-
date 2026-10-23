import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateMetalTileDraft as calculate} from './metal-tile-draft.mjs';
import {metalProfileDefaults} from './metal-tile-rules.mjs';
import {calculateConnectedRoofDraft,connectedDefaults,connectedTemplates} from './connected-roof-draft.mjs';

const fixtures=JSON.parse(readFileSync(new URL('../ROOF_GEOMETRY_ORACLES.json',import.meta.url))).positives;
const input=(id='S19',params={},profile={})=>{
  const p={...structuredClone(metalProfileDefaults),...profile};
  return {roof:{...structuredClone(connectedDefaults),template:id,
    params:Object.fromEntries(Object.entries({...connectedTemplates.find(x=>x.id===id).defaults,...params}).map(([k,v])=>[k,String(v)])),
    grossWidthMm:p.grossWidthMm,workingWidthMm:p.workingWidthMm},profile:p};
};
const small=(run=700,rise=240,profile={})=>input('S19',{L:2400,W:run*2,r:run,h:rise},profile);
const grid={orderLengthStepMm:'10',orderLengthOriginMm:'0'};
const forbidden={...grid,forbiddenIntervals:[{fromMm:'720',toMm:'800',includeFrom:true,includeTo:true}]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(1e-5,Math.abs(b)*2e-13),`${a} != ${b}`);

function balance(r){
  assert.equal(r.kind,'CONNECTED_ROOF_DRAFT');assert.equal(r.material,'METAL_TILE');assert.equal(r.status,'DRAFT');
  assert.equal(r.orderExportAllowed,false);assert.equal(r.offcutReuseAllowed,false);assert.equal(r.compoundRowsAllowed,false);
  let count=0;for(const drawing of r.drawings)for(const sheet of drawing.sheets){
    const row=r.schedule.find(x=>x.id===sheet.id);assert.ok(row);count++;
    for(const field of ['lengthMm','requiredLengthMm','cut_contour','cuts','moduleLinesMm','lengthRulesPassed'])assert.deepEqual(row[field],sheet[field]);
    assert.equal(sheet.blank.height,sheet.lengthMm);assert.equal(sheet.blank.width,sheet.widthMm);
    assert.ok(sheet.lengthMm>=sheet.requiredLengthMm);
    near(sheet.widthMm*sheet.lengthMm,sheet.retainedAreaMm2+sheet.cutAreaMm2+sheet.roundingAreaMm2);
    near(sheet.roundingAreaMm2,sheet.widthMm*(sheet.lengthMm-sheet.requiredLengthMm));
    if(r.materialProfile.modulePitchMm!==null&&r.materialProfile.modulePhaseMm!==null)
      for(const y of sheet.moduleLinesMm){assert.ok(y>=0&&y<=sheet.lengthMm);assert.equal((y-r.materialProfile.modulePhaseMm)%r.materialProfile.modulePitchMm,0);}
    else assert.deepEqual(sheet.moduleLinesMm,[]);
  }
  assert.equal(count,r.schedule.length);assert.equal(new Set(r.schedule.map(x=>x.id)).size,count);
  near(r.metrics.grossAreaMm2,r.metrics.roofAreaMm2+r.metrics.lapAreaMm2+r.metrics.geometricCutAreaMm2+r.metrics.roundingAreaMm2);
  assert.deepEqual(r.groups.flatMap(x=>x.ids).sort(),r.schedule.map(x=>x.id).sort());
}

for(const t of connectedTemplates)test(t.id+': source geometry retained, real blanks, phases, diagonal cuts and one schedule',()=>{
  const raw=input(t.id),before=structuredClone(raw),r=calculate(raw),source=fixtures.find(x=>x.id===t.id),base=calculateConnectedRoofDraft(raw.roof);
  assert.deepEqual(r.geometryInput.model,{vertices:source.vertices,faces:source.faces});
  assert.deepEqual(r.geometryInput,base.geometryInput);near(r.metrics.roofAreaMm2/1e6,source.expected.areaM2);
  assert.deepEqual(r.schedule.map(x=>x.requiredLengthSquaredMm2),base.schedule.map(x=>x.requiredLengthSquaredMm2));
  assert.deepEqual(r.schedule.map(x=>x.lengthMm),base.schedule.map(x=>x.lengthMm));
  if(t.id!=='S19')assert.ok(r.schedule.some(x=>x.cuts.some(c=>c.edge==='DIAGONAL')));
  assert.equal(r.factoryStatus,'UNVERIFIED_PROFILE');assert.ok(Object.isFrozen(r.drawings[0].sheets[0].moduleLinesMm));
  assert.deepEqual(raw,before);balance(r);
});

test('all five roofs recalculate edited dimensions and independent stock lattice',()=>{
  for(const t of connectedTemplates){
    const original=calculate(input(t.id)),r=calculate(input(t.id,{L:14000,W:10000,h:3500},{orderLengthStepMm:'10',orderLengthOriginMm:'3'}));
    assert.notDeepEqual(r.geometryInput,original.geometryInput);assert.notDeepEqual(r.metrics,original.metrics);
    for(const row of r.schedule)assert.equal((row.lengthMm-3)%10,0);
    balance(r);
  }
});

test('720/740/800/810 boundaries select810, pitch350 is independent from order step10',()=>{
  for(const [span,rise,required] of [[576,432,720],[700,240,740],[640,480,800],[648,486,810]]){
    const r=calculate(small(span,rise,forbidden));for(const row of r.schedule){
      assert.equal(row.requiredLengthMm,required);assert.equal(row.lengthMm,810);assert.equal(row.lengthRulesPassed,true);
      assert.deepEqual(row.moduleLinesMm,[50,400,750]);
    }balance(r);
  }
  const independent=calculate(small(700,240,grid));assert.ok(independent.schedule.every(x=>x.lengthMm===740&&x.lengthRulesPassed));
  const origin=calculate(small(700,240,{orderLengthStepMm:'10',orderLengthOriginMm:'3'}));assert.ok(origin.schedule.every(x=>x.lengthMm===743));
});

test('explicit preserved end phase changes lengths; incompatibility/max preserve diagnosed geometric draft',()=>{
  const aligned=calculate(small(700,240,{...grid,upperEndPhaseMm:'0'}));
  assert.ok(aligned.schedule.every(x=>x.lengthMm===750&&x.lengthRulesPassed));balance(aligned);
  for(const patch of [{...grid,orderLengthOriginMm:'3',upperEndPhaseMm:'0'},
    {lowerEndPhaseMm:'0',allowLowerTrim:'NO'},{...forbidden,maxMm:'800'}]){
    const r=calculate(small(700,240,patch));assert.equal(r.factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');
    assert.ok(r.schedule.every(x=>!x.lengthRulesPassed&&x.lengthMm===740));
    assert.equal(r.diagnostics.filter(x=>x.code==='EXPLICIT_LENGTH_RULES_FAILED').length,r.schedule.length);balance(r);
  }
  const trim=calculate(small(700,240,{...grid,upperEndPhaseMm:'0',allowUpperTrim:'YES'}));
  assert.ok(trim.schedule.every(x=>x.lengthMm===740&&x.lengthRulesPassed));
});

test('unknown constraints remain unknown; missing origin never silently means zero',()=>{
  const r=calculate(small(700,240,{orderLengthStepMm:'13'}));
  assert.equal(r.materialProfile.orderLengthOriginMm,null);assert.ok(r.schedule.every(x=>x.lengthMm===740));
  assert.equal(r.factoryStatus,'UNVERIFIED_PROFILE');
  const unphased=calculate(small(700,240,{modulePhaseMm:''}));assert.ok(unphased.schedule.every(x=>x.moduleLinesMm.length===0));
  assert.equal(unphased.materialProfile.modulePhaseMm,null);balance(unphased);
});

test('explicit prohibition of upper trimming rejects geometric diagonal cuts',()=>{
  const r=calculate(input('S12',{}, {allowUpperTrim:'NO'}));
  assert.equal(r.factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');
  assert.ok(r.schedule.filter(x=>x.cuts.some(c=>c.edge==='DIAGONAL')).every(x=>!x.lengthRulesPassed));balance(r);
});

test('installation direction changes sequence only under explicit fixed left-datum model',()=>{
  const left=calculate(input('S12',{}, {installationDirection:'LEFT_TO_RIGHT'}));
  const right=calculate(input('S12',{}, {installationDirection:'RIGHT_TO_LEFT'}));
  for(const drawing of right.drawings){
    const counterpart=left.drawings.find(x=>x.faceId===drawing.faceId);
    assert.deepEqual(drawing.coverPolygon,counterpart.coverPolygon);
    for(const sheet of drawing.sheets){
      const first=counterpart.sheets.find(x=>x.id===sheet.id);
      assert.deepEqual(sheet.blank,first.blank);assert.deepEqual(sheet.cut_contour,first.cut_contour);
      assert.equal(sheet.installationSequence,drawing.sheets.length+1-first.sequence);
    }
    const rows=right.schedule.filter(x=>x.faceId===drawing.faceId);assert.deepEqual(rows.map(x=>x.installationSequence),rows.map((_,i)=>i+1));
  }balance(right);
});

test('DTO rejects extra authority, old-material rules, mismatched widths, accessors and invalid geometry',()=>{
  const raw=input();
  for(const bad of [null,{},[],{...raw,orderExportAllowed:true},{...raw,profile:{...raw.profile,manufacturer:'APPROVED'}},
    {...raw,roof:{...raw.roof,stepMm:'10'}},{...raw,roof:{...raw.roof,maxMm:'10000'}},
    {...raw,roof:{...raw.roof,grossWidthMm:'1200'}},input('S19',{h:0})])assert.throws(()=>calculate(bad));
  let accessed=false;const getter=input();Object.defineProperty(getter.profile,'modulePitchMm',{get(){accessed=true;return '350';},enumerable:true});
  assert.throws(()=>calculate(getter));assert.equal(accessed,false);
});

test('global module-line budget rejects a dense whole-roof rendering before building an excessive SVG',()=>{
  const raw=input('S19',{}, {grossWidthMm:'30',workingWidthMm:'30',modulePitchMm:'3',modulePhaseMm:'0'});
  assert.throws(()=>calculate(raw),error=>error.status==='UNSUPPORTED'&&error.field==='modulePitchMm'&&error.message.includes('20 000'));
});
