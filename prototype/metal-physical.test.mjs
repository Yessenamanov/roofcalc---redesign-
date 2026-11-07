import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateCoverLayout,rowDefaults} from './cover-layout.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {buildMetalPhysical} from './metal-physical-draft.mjs';
import {freezeSnapshot} from '../poc/physical-sheet-validator.mjs';
const cases=JSON.parse(readFileSync(new URL('../verification/stage19b/design/Stage19B_Main_DesignKit/oracle/metal_cases_19b.json',import.meta.url)));
export const fixture=(c=cases[0],changes={})=>calculateCoverLayout({roof:c.roof,material:'METAL_TILE',metalProfile:c.metalProfile,rows:{...rowDefaults,mode:'WHOLE'},boundary:boundaryFromEave(c.roof,'0','0'),...changes});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-4,`${a} != ${b}`);
for(const c of cases)test(c.family+' '+c.key+' exact DesignKit capture regression',()=>{const s=fixture(c);assert.equal(s.schedule.length,c.rows.length);for(const k of Object.keys(c.metrics))near(s.metrics[k],c.metrics[k]);for(const r of c.rows){const actual=s.schedule.find(q=>q.id===r.id);assert.ok(actual);assert.deepEqual(actual.cut_contour,r.polygon);assert.deepEqual(actual.moduleLinesMm,r.moduleLinesMm);near(actual.lengthMm,r.lengthMm);}assert.equal(s.orderExportAllowed,false);if(c.family==='S20'&&c.key==='M1'){const before=JSON.stringify(s),p=buildMetalPhysical(s);assert.equal(JSON.stringify(s),before);assert.equal(p.rows.length,30);const r=p.rows.find(q=>q.sheetID==='F2-04');near(r.lengthMm,4242.640687119286);assert.deepEqual(r.marks.map(m=>m.x),[0,700,1190]);near(r.marks[0].y,3500.17856687341);for(const q of p.rows)near(q.grossAreaMm2,q.retainedAreaMm2+q.removedAreaMm2);assert.ok(Object.isFrozen(r.keptPolygon[0]));}else assert.throws(()=>buildMetalPhysical(s),e=>e.code.startsWith('UNSUPPORTED_'));});
const mutations={
 'missing vertex':s=>s.schedule[0].cut_contour.pop(),
 'reversed vertices':s=>s.schedule[0].cut_contour.reverse(),
 'NaN':s=>s.schedule[0].lengthMm=NaN,
 'Infinity':s=>s.drawings[0].sheets[0].blank.width=Infinity,
 'duplicate ID':s=>s.schedule[0].id=s.schedule[1].id,
 'missing sheet':s=>s.schedule.pop(),
 'wrong local origin':s=>s.schedule[0].origin.u++,
 'wrong width':s=>s.schedule[0].widthMm=1100,
 'shifted same-area polygon':s=>{for(const p of s.schedule[0].cut_contour)p[0]++;},
 'removed missing':s=>s.drawings[1].sheets[0].removedPolygons=[],
 'removed overlap':s=>s.drawings[1].sheets[0].removedPolygons.push(s.drawings[1].sheets[0].removedPolygons[0]),
 'reversed removed region':s=>s.drawings[1].sheets[0].removedPolygons[0].reverse(),
 'shifted overlap same area':s=>{for(const q of s.drawings[0].sheets[1].overlapPolygons[0])q[0]+=5000;},
 'missing face':s=>s.drawings.pop(),
 'false factory approval':s=>s.factoryStatus='VERIFIED_PROFILE',
 'order permission':s=>s.orderExportAllowed=true,
 'reuse permission':s=>s.offcutReuseAllowed=true,
 'supply switch':s=>s.supply={mode:'STANDARD_6000'},
 'forged SKU':s=>s.materialProfile.sku='FACTORY',
 'changed module':s=>s.materialProfile.modulePitchMm=400,
 'changed phase':s=>s.materialProfile.modulePhaseMm=0,
 'stale phase input':s=>s.calculationInput.metalProfile.modulePhaseMm='0',
 'bad length':s=>s.schedule[0].lengthMm++,
};
for(const [label,mutate]of Object.entries(mutations))test('fail closed: '+label,()=>{const s=structuredClone(fixture());mutate(s);assert.throws(()=>buildMetalPhysical(freezeSnapshot(s)));});
test('stale result and mutable input reject',()=>{const s=fixture();assert.throws(()=>buildMetalPhysical(s,{currentSnapshot:fixture()}),/Устаревший/);assert.throws(()=>buildMetalPhysical(structuredClone(s)),/неизменяемый/);});
test('unsupported offset and compound rows preserve valid legacy result',()=>{const c=cases[0];const s=fixture(c,{boundary:boundaryFromEave(c.roof,'10','0')});assert.equal(s.status,'DRAFT');assert.throws(()=>buildMetalPhysical(s),/свесов/);const cp=fixture(c,{metalProfile:{...c.metalProfile,maxMm:'3000'},rows:{...rowDefaults,endLapMm:'200',maxParts:'8'}});assert.ok(cp.joints.length>0);assert.equal(cp.status,'DRAFT');assert.throws(()=>buildMetalPhysical(cp),/стыков/);});
test('incompatible length lattice rejects core input; input trim YES is never factory approval',()=>{const c=cases[0];assert.throws(()=>fixture(c,{metalProfile:{...c.metalProfile,orderLengthStepMm:'10',orderLengthOriginMm:'0',maxMm:'4999'}}));const s=fixture(c,{metalProfile:{...c.metalProfile,allowUpperTrim:'YES'}});assert.equal(buildMetalPhysical(s).manufacturedLength,'NOT_VERIFIED');});
test('configured length grid preserves base calculation and only declines enhanced card',()=>{const c=cases[0],s=fixture(c,{metalProfile:{...c.metalProfile,orderLengthStepMm:'10',orderLengthOriginMm:'0'}});assert.equal(s.status,'DRAFT');assert.equal(s.schedule.find(r=>r.id==='F2-04').lengthMm,4250);assert.throws(()=>buildMetalPhysical(s),e=>e.code==='UNSUPPORTED_PHYSICAL_SCOPE');});
test('positive one-mm new edge retained; 6000 is never assumed a metal maximum',()=>{const c=cases[0],roof={...c.roof,params:{...c.roof.params,L:'12191'}},s=fixture(c,{roof,boundary:boundaryFromEave(roof,'0','0')}),p=buildMetalPhysical(s),edge=p.rows.find(r=>r.sheetID==='F1-12');assert.ok(edge.newCoverAreaMm2>0);near(edge.newCoverAreaMm2,5000/(2*3000));assert.match(edge.edgeRisk,/Крепление/);const tall={...c.roof,params:{...c.roof.params,h:'7000'}},large=fixture(c,{roof:tall,boundary:boundaryFromEave(tall,'0','0')});assert.ok(buildMetalPhysical(large).rows.some(r=>r.lengthMm>6000));});

const catalogS20=[
  ['GL_CLASSIC',1183,1100,[11,8,11]],['GL_MODERN',1183,1100,[11,8,11]],
  ['GL_KAMEA',1180,1085,[11,8,11]],['GL_KVINTA_PLUS',1210,1150,[11,7,11]],
  ['GL_QUADRO_PROFI',1159,1080,[12,8,12]],['COUNTRY',1200,1120,[11,8,11]],
];
function catalogFixture(g,w,overrides={}){
  const c=cases[0],roof={...c.roof,grossWidthMm:String(g),workingWidthMm:String(w)};
  return fixture({...c,roof,metalProfile:{...c.metalProfile,grossWidthMm:String(g),workingWidthMm:String(w),modulePhaseMm:'',...overrides}});
}
for(const [id,g,w,counts]of catalogS20)test(id+' expands the same S20 snapshot without module phase',()=>{
  const s=catalogFixture(g,w),physical=buildMetalPhysical(s);
  assert.equal(s.materialProfile.modulePhaseMm,null);
  assert.deepEqual(s.faces.map(f=>f.count),counts);
  assert.deepEqual(physical.rows.map(r=>r.sheetID),s.schedule.map(r=>r.id));
  for(const row of physical.rows){
    const source=s.schedule.find(r=>r.id===row.sheetID);
    assert.equal(row.lengthMm,source.lengthMm);
    assert.equal(row.widthMm,g);
    assert.deepEqual(row.moduleLinesMm,[]);
    assert.deepEqual(row.keptPolygon,source.cut_contour.map(([x,y])=>[x-source.origin.u,y-source.origin.v]));
    near(row.grossAreaMm2,row.retainedAreaMm2+row.removedAreaMm2);
    near(row.retainedAreaMm2,row.newCoverAreaMm2+row.sideLapAreaMm2);
  }
  assert.equal(physical.orderExportAllowed,false);
  assert.equal(physical.offcutReuseAllowed,false);
  assert.equal(physical.kerf,'UNKNOWN');
});
test('other phases, widths and added factory conditions preserve the base calculation',()=>{
  for(const [g,w,rules]of [[1184,1100,{}],[1183,1100,{modulePhaseMm:'0'}],[1183,1100,{modulePhaseMm:'50'}],
    [1183,1100,{maxMm:'7000'}],[1183,1100,{minMm:'100'}],[1183,1100,{allowUpperTrim:'YES'}],
    [1183,1100,{installationDirection:'RIGHT_TO_LEFT'}],[1183,1100,{orderLengthStepMm:'10',orderLengthOriginMm:'0'}]]){
    const s=catalogFixture(g,w,rules);
    assert.equal(s.status,'DRAFT');
    assert.throws(()=>buildMetalPhysical(s),e=>e.code.startsWith('UNSUPPORTED_'));
  }
  for(const [g,w]of [[1000,1100],[0,1100]])assert.throws(()=>catalogFixture(g,w),{status:'INVALID'});
  assert.throws(()=>buildMetalPhysical(catalogFixture(1183,1100),{supplyMode:'STANDARD_6000'}),{code:'UNSUPPORTED_PHYSICAL_SCOPE'});
});
test('catalog calculation rejects a displaced same-area lap, missing print ID or false running length',()=>{
  for(const mutate of [
    s=>{for(const q of s.drawings[0].sheets[1].overlapPolygons[0])q[0]+=100;},
    s=>s.groups[0].ids.pop(),
    s=>s.metrics.runningLengthMm++,
    s=>{s.schedule[0].moduleLinesMm=[0];s.drawings[0].sheets[0].moduleLinesMm=[0];},
  ]){
    const s=structuredClone(catalogFixture(1183,1100));mutate(s);
    assert.throws(()=>buildMetalPhysical(freezeSnapshot(s)),{code:'CORRUPT_PHYSICAL_SNAPSHOT'});
  }
});
