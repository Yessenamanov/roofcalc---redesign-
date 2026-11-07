import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateConnectedRoofDraft as roof,connectedDefaults} from './connected-roof-draft.mjs';
import {withConnectedStandardSheets as stock,connectedStockSettings} from './connected-stock-draft.mjs';
import {isConnectedStock,connectedContourNote} from './connected-stock-ui.mjs';
import {tryPlanSourceAllocation as coCut} from './source-allocation-draft.mjs';
import {calculateCoverLayout,rowDefaults} from './cover-layout.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {withConnectedStandardSheets as accepted} from '../verification/stage18e/baseline/prototype/connected-stock-draft.mjs';
import {tryPlanSourceAllocation as acceptedCoCut} from '../verification/stage18e/baseline/prototype/source-allocation-draft.mjs';
const oracle=JSON.parse(readFileSync(new URL('../verification/stage18e/design/oracle/S20_12000_8000_3000_MAIN_INDEPENDENT.json',import.meta.url)));
export const s20Raw=(params={},other={})=>({...connectedDefaults,template:'S20',params:{L:'12000',W:'8000',r:'4000',h:'3000',c:'3000',...params},stepMm:'10',...other});
const near=(a,b)=>assert.ok(Math.abs(a-b)<2e-5,`${a} != ${b}`);
const points=(a,b)=>{assert.equal(a.length,b.length);for(const p of a)assert.ok(b.some(q=>p.every((v,i)=>Math.abs(v-q[i])<1e-7)));};

test('S20 all 30 separate sources match independent Main per-source polygons, selected lengths, areas and physical IDs',()=>{
 const base=roof(s20Raw()),before=JSON.stringify(base),s=stock(base);assert.equal(JSON.stringify(base),before);
 assert.ok(isConnectedStock(s));assert.match(connectedContourNote(s),/0 мм/);assert.equal(s.supply.adapter,'S20_POLYGON_STOCK_18E');assert.equal(s.status,'DRAFT');assert.equal(s.factoryStatus,'UNVERIFIED_PROFILE');assert.equal(s.offcutReuseAllowed,false);assert.equal(s.orderExportAllowed,false);assert.deepEqual(s.faces.map(f=>f.count),[11,8,11]);assert.equal(s.metrics.blankCount,30);assert.equal(s.metrics.runningLengthMm,180000);assert.equal(s.metrics.grossAreaMm2,207000000);assert.equal(s.metrics.selectedRunningLengthMm,120550);
 const ids=[];
 for(const e of oracle.sources){const r=s.schedule.find(r=>r.id===e.sheetId);assert.ok(r);assert.equal(r.sourceBlank.id,e.sourceBlankId);assert.equal(r.lengthMm,e.selectedLengthMm);points(r.installedFootprint.polygon,e.keptPolygonLocalMm);assert.equal(r.sourceBlank.lengthMm,6000);assert.equal(r.widthMm,1150);
  for(const [a,b]of [['retainedAreaMm2','retainedAreaMm2'],['removedAreaMm2','removedAreaMm2'],['lapAreaMm2','sideLapAreaMm2'],['newCoverAreaMm2','newCoverAreaMm2']])near(r[a],e[b]);near(r.retainedAreaMm2+r.removedAreaMm2,6900000);
  for(const kind of ['SOURCE_LENGTH','FINISH_LENGTH','CONTOUR_TRIM'])near(r.offcuts.filter(o=>o.kind===kind).reduce((v,o)=>v+o.areaMm2,0),e.removedPolygons.filter(o=>o.kind===kind).reduce((v,o)=>v+o.areaMm2,0));
  for(const o of r.offcuts){assert.equal(o.sheetId,r.id);assert.equal(o.sourceBlankId,r.sourceBlank.id);assert.equal(o.reusable,false);assert.ok(o.areaMm2>0);}
  for(const op of r.cutOperations){assert.equal(op.sheetId,r.id);assert.equal(op.sourceBlankId,r.sourceBlank.id);assert.equal(op.status,'UNVERIFIED');}
  ids.push(r.id,r.sourceBlank.id,...r.offcuts.map(o=>o.id),...r.cutOperations.map(o=>o.id));assert.ok(Object.isFrozen(r.installedFootprint.polygon[0]));
 }
 assert.equal(ids.length,new Set(ids).size);near(s.metrics.retainedAreaMm2,oracle.metrics.retainedAreaMm2);near(s.metrics.coverAreaMm2,oracle.metrics.roofCoverAreaMm2);near(s.metrics.removedAreaMm2,oracle.metrics.removedAreaMm2);assert.equal(coCut(s).status,'UNAVAILABLE');
 assert.deepEqual(s.edges,base.edges);assert.equal(s.edges.length,8);for(const [kind,count]of [['EXTERIOR',5],['HIP',2],['RIDGE',1]])assert.equal(s.edges.filter(e=>e.kind===kind).length,count);assert.ok(!s.edges.some(e=>e.vertexIds.slice().sort().join()==='E0,E3'));assert.ok(!s.schedule.some(r=>r.faceId==='F4'));
});

test('S20 exact independent height and hip-run boundaries refuse whole roof, never a partial source ledger',()=>{
 for(const [p,count,max]of [[{},30,5000],[{h:'4472'},30,6000],[{c:'5196'},30,6000]]){const s=stock(roof(s20Raw(p)));assert.equal(s.metrics.blankCount,count);assert.equal(Math.max(...s.schedule.map(r=>r.lengthMm)),max);}
 for(const p of [{h:'4473'},{c:'5200'}]){const b=roof(s20Raw(p));assert.equal(b.status,'DRAFT');assert.equal(Math.max(...b.schedule.map(r=>r.lengthMm)),6010);assert.throws(()=>stock(b),/S20.*6010.*Общая закупка отклонена.*частичного итога нет/);assert.equal(b.supply,undefined);}
 assert.throws(()=>stock(roof(s20Raw({},{maxMm:'4999'}))),/Общая закупка отклонена/);
});

test('corrective #4: S20 finishing cuts exist only when the selected length exceeds the requirement',()=>{
 const s=stock(roof(s20Raw({},{stepMm:''})));
 for(const id of ['F1-11','F3-01']){
  const r=s.schedule.find(r=>r.id===id);
  assert.equal(r.lengthMm,r.requiredCover.lengthMm);
  assert.ok(!r.offcuts.some(o=>o.kind==='FINISH_LENGTH'),id);
  assert.ok(!r.cutOperations.some(o=>o.kind==='FINISH_LENGTH'),id);
 }
 const r=stock(roof(s20Raw())).schedule.find(r=>r.id==='F2-01');
 assert.ok(r.lengthMm>r.requiredCover.lengthMm);
 near(r.offcuts.find(o=>o.kind==='FINISH_LENGTH').areaMm2,r.widthMm*(r.lengthMm-r.requiredCover.lengthMm));
 assert.equal(r.cutOperations.filter(o=>o.kind==='FINISH_LENGTH').length,1);
});

const mutations={
 'missing F2':b=>b.drawings.splice(1,1), 'fake F4':b=>b.drawings.push({...b.drawings[0],faceId:'F4'}),
 'extra gable eave':b=>b.geometryInput.eaves.push(['E3','E0']), 'missing ridge':b=>b.edges.splice(b.edges.findIndex(e=>e.kind==='RIDGE'),1),
 'wrong hip':b=>b.edges.find(e=>e.kind==='HIP').kind='RIDGE','fake edge':b=>b.edges.push({...b.edges[0],id:'FAKE'}),
 'changed XYZ':b=>b.geometryInput.model.vertices.R0[0]++, 'reversed eave':b=>b.drawings[2].eave.reverse(),
 'invalid scale':b=>b.drawings[2].vScaleSquared.n='1','mirrored F3 contour':b=>b.drawings[2].coverPolygon.reverse(),
 'wrong true width':b=>b.drawings[0].cover.width++,'wrong true height':b=>b.drawings[0].cover.height++,
 'center cut undercoverage':b=>b.schedule[3].lengthMm-=10,'duplicate sheet':b=>b.schedule[0].id=b.schedule[1].id,
 'missing sheet':b=>b.schedule.pop(),'missing drawing sheet':b=>b.drawings[0].sheets.pop(),
 'changed origin':b=>b.schedule[0].origin.u++,'shifted contour':b=>b.schedule[0].cut_contour[0][0]++,
 'flipped retained':b=>b.drawings[1].sheets[3].keptPolygon.reverse(),
 'NaN':b=>b.schedule[0].lengthMm=NaN,'Infinity':b=>b.schedule[0].requiredLengthMm=Infinity,
 'end lap':b=>b.joints=[{}],'co-cut':b=>b.coCutEnabled=true,'source allocation':b=>b.sourceAllocation={},
 'diagonal reuse':b=>b.offcutReuseAllowed=true,'order enabled':b=>b.orderExportAllowed=true,
 'false coverage':b=>b.validation.coverageProven=false,'false geometry':b=>b.geometryInput.model.faces[1]=['E1','E2','R0'],
};
for(const [name,edit]of Object.entries(mutations))test('S20 rejects corrupt input: '+name,()=>{const b=structuredClone(roof(s20Raw()));edit(b);assert.throws(()=>stock(b));});

test('S20 nonzero offsets, joints, material and incorrect three-face boundary settings rejected',()=>{
 const input=s20Raw(),settings={roof:input,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(input,'0','0'),rows:{...rowDefaults,mode:'WHOLE'}};connectedStockSettings(settings);
 for(const edit of [s=>s.boundary.faces.F1.eaveMm='1',s=>s.boundary.faces.F3.ridgeMm='1',s=>s.boundary.faces.F4={eaveMm:'0',ridgeMm:'0'},s=>delete s.boundary.faces.F2,s=>s.rows.mode='EQUAL',s=>s.rows.endLapMm='150',s=>s.material='METAL_TILE',s=>s.rows.maxParts='NaN']){const b=structuredClone(settings);edit(b);assert.throws(()=>connectedStockSettings(b),/S20.*UNSUPPORTED/);}
 assert.throws(()=>stock(roof(input),{material:'METAL_TILE'}),/UNSUPPORTED/);assert.throws(()=>stock(stock(roof(input))),/UNSUPPORTED/);
});

test('S20 true strips and LENGTH-01 match existing cover layout for asymmetric and very narrow boundary cases',()=>{
 for(const input of [s20Raw(),s20Raw({r:'3500',c:'2500'}),s20Raw({L:'12151'}),s20Raw({},{workingWidthMm:'1150'}),s20Raw({},{grossWidthMm:'1200'}),s20Raw({},{stepMm:''})]){
  const s=stock(roof(input)),cover=calculateCoverLayout({roof:input,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(input,'0','0'),rows:{...rowDefaults,mode:'WHOLE'}});assert.deepEqual(s.schedule.map(r=>r.lengthMm),cover.schedule.map(r=>r.lengthMm));assert.equal(coCut(s).status,'UNAVAILABLE');
 }
 const thin=stock(roof(s20Raw({L:'12151'})));const r=thin.schedule.find(r=>r.id==='F1-12');assert.ok(r.newCoverAreaMm2>0&&r.newCoverAreaMm2<10);assert.equal(r.sourceBlank.lengthMm,6000);assert.ok(thin.schedule.some(r=>r.id==='F3-12'));
});

test('accepted S11/S12/P13 snapshots and P13 20-source comparison remain deeply equal',()=>{
 for(const [template,params]of [['S11',{L:'12000',W:'8000',a:'3000',h:'3000'}],['S12',{L:'12000',W:'8000',a:'2000',c:'2400',r:'3500',h:'2800'}],['S13',{L:'10000',W:'8000',h:'3000'}]]){
  const b=roof({...connectedDefaults,template,params,stepMm:'10'}),s=stock(b);assert.deepEqual(s,accepted(b));assert.deepEqual(coCut(s),acceptedCoCut(s));
 }
 assert.throws(()=>stock(roof({...connectedDefaults,template:'S13',params:{L:'12000',W:'8000',h:'3000'},stepMm:'10'})),/6710.*Общая закупка отклонена/);
});
