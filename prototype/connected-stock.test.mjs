import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateConnectedRoofDraft,connectedDefaults,connectedTemplates} from './connected-roof-draft.mjs';
import {withConnectedStandardSheets as stock,connectedStockSettings} from './connected-stock-draft.mjs';
import {withStandardSheets,StockInputError} from './standard-sheet-draft.mjs';
import {withTrapezoidStandardSheets} from './trapezoid-stock-draft.mjs';
import {calculateTrapezoidDraft,trapezoidDefaults} from './trapezoid-draft.mjs';
const oracle=JSON.parse(readFileSync(new URL('../verification/stage18a/kit/Stage18_Main_DesignKit/data/S11_independent_geometry.json',import.meta.url)));
const raw=(template='S11',params={},other={})=>({...connectedDefaults,template,params:Object.fromEntries(Object.entries({...connectedTemplates.find(t=>t.id===template).defaults,...params}).map(([k,v])=>[k,String(v)])),stepMm:'10',...other});
const near=(a,b)=>assert.ok(Math.abs(a-b)<Math.max(1e-6,Math.abs(b)*1e-11),`${a} ≠ ${b}`);
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1];},0))/2;
const points=(a,b)=>{assert.equal(a.length,b.length);for(const p of a)assert.ok(b.some(t=>p.every((v,i)=>Math.abs(v-t[i])<1e-7)),JSON.stringify({a,b}));};

test('all 38 sources match immutable independent Main oracle, every contour/quantity/ID',()=>{
  const base=calculateConnectedRoofDraft(raw()),before=JSON.stringify(base),s=stock(base);
  assert.equal(JSON.stringify(base),before);assert.equal(s.schedule.length,38);assert.equal(s.metrics.runningLengthMm,228000);assert.equal(s.metrics.grossAreaMm2,262200000);
  assert.equal(s.metrics.selectedRunningLengthMm,131100);assert.equal(s.metrics.projectedAreaMm2,96000000);
  near(s.metrics.coverAreaMm2,123941125.49695429);near(s.metrics.retainedAreaMm2,129532491.16055444);near(s.metrics.lapAreaMm2,5591365.66360016);near(s.metrics.removedAreaMm2,132667508.83944556);
  const ids=[];for(const d of s.drawings){const ref=oracle.faces[d.faceId];assert.equal(d.sheets.length,ref.sheetCount);
    assert.deepEqual(d.eave,base.drawings.find(x=>x.faceId===d.faceId).eave);
    for(const r of s.schedule.filter(r=>r.faceId===d.faceId)){const expected=ref.sheets.find(t=>t.id===r.id);
      assert.equal(r.sourceBlank.lengthMm,6000);assert.equal(r.lengthMm,expected.selectedLengthMm);near(r.requiredLengthMm,expected.needLengthMm);
      points(r.installedFootprint.polygon,expected.keepPolygonLocal);near(r.retainedAreaMm2,expected.keepAreaMm2);near(r.lapAreaMm2,expected.lapAreaMm2);near(r.removedAreaMm2,expected.wasteAreaMm2);
      near(area(r.installedFootprint.polygon)+r.offcuts.reduce((a,o)=>a+area(o.polygon),0),6000*r.widthMm);
      ids.push(r.id,r.sourceBlank.id,...r.offcuts.map(o=>o.id),...r.cutOperations.map(o=>o.id));
      assert.ok(Object.isFrozen(r.installedFootprint.polygon[0]));assert.ok(r.offcuts.every(o=>!o.reusable));
    }
  }
  assert.equal(ids.length,new Set(ids).size);assert.deepEqual(s.geometryInput,base.geometryInput);assert.deepEqual(s.edges,base.edges);assert.deepEqual(stock(base),s);
  assert.equal(s.orderExportAllowed,false);assert.equal(s.offcutReuseAllowed,false);assert.equal(s.compoundRowsAllowed,false);
  assert.throws(()=>stock(s),StockInputError);
});
test('F2-04 apex, true length, symbolic projected coordinates and classified disjoint removals',()=>{
  const r=stock(calculateConnectedRoofDraft(raw())).schedule.find(r=>r.id==='F2-04');
  assert.equal(r.origin.u,3300);assert.equal(r.lengthMm,4250);points(r.markingPoints.map(m=>m.point),[[0,2475*Math.SQRT2],[700,3000*Math.SQRT2],[1150,2662.5*Math.SQRT2]]);
  assert.deepEqual(r.markingPoints.map(m=>m.id),['A','B','C']);
  for(const [kind,expected]of [['SOURCE_LENGTH',2012500],['FINISH_LENGTH',8463.209812822424],['CONTOUR_TRIM',367253.58447876316]])near(r.offcuts.filter(o=>o.kind===kind).reduce((s,o)=>s+o.areaMm2,0),expected);
  assert.equal(r.offcuts.filter(o=>o.kind==='CONTOUR_TRIM').length,2);
});
test('whole-roof h4492 fails selected 6020, exact boundary 6000 passes, next grid fails',()=>{
  const bad=calculateConnectedRoofDraft(raw('S11',{h:4492}));assert.equal(Math.max(...bad.schedule.map(r=>r.lengthMm)),6020);assert.throws(()=>stock(bad),/вся крыша.*6020.*Общая закупка отклонена/);
  const exact=stock(calculateConnectedRoofDraft(raw('S11',{W:9600,h:3600})));assert.equal(Math.max(...exact.schedule.map(r=>r.lengthMm)),6000);
  assert.throws(()=>stock(calculateConnectedRoofDraft(raw('S11',{W:9600,h:3601}))),/6010/);
  assert.throws(()=>stock(calculateConnectedRoofDraft(raw('S11',{}, {minMm:'6001'}))),/6010/);
  assert.throws(()=>stock(calculateConnectedRoofDraft(raw('S11',{}, {maxMm:'4999'}))),/Общая закупка отклонена/);
});
test('apex on strip boundary, last positive sliver, G=W and G=2W; >2W unsupported',()=>{
  for(const patch of [{grossWidthMm:'1000',workingWidthMm:'1000'},{grossWidthMm:'2200',workingWidthMm:'1100'}]){
    const s=stock(calculateConnectedRoofDraft(raw('S11',{},patch)));for(const r of s.schedule)assert.ok(r.retainedAreaMm2>0&&r.newCoverAreaMm2>0);
    near(s.metrics.retainedAreaMm2,s.metrics.coverAreaMm2+s.metrics.lapAreaMm2);
  }
  const s=stock(calculateConnectedRoofDraft(raw('S11',{W:7751}))),tail=s.schedule.find(r=>r.id==='F2-08');assert.ok(tail.newCoverAreaMm2>0&&tail.newCoverAreaMm2<10);assert.equal(tail.installedFootprint.polygon.length,3);
  assert.throws(()=>stock(calculateConnectedRoofDraft(raw('S11',{}, {grossWidthMm:'2201',workingWidthMm:'1100'}))),/G ≤ 2W/);
});
test('S11/S12/S13 have explicit connected stock branches; historical S13 exceeds stock, S20 has no F4',()=>{
  assert.equal(stock(calculateConnectedRoofDraft(raw('S12'))).supply.adapter,'S12_POLYGON_STOCK_18B');
  assert.throws(()=>stock(calculateConnectedRoofDraft(raw('S13'))),/6710.*Общая закупка отклонена/);
  for(const id of ['S19'])assert.throws(()=>stock(calculateConnectedRoofDraft(raw(id))),/UNSUPPORTED/);
  const tent=calculateConnectedRoofDraft(raw('S13')),three=calculateConnectedRoofDraft(raw('S20'));
  assert.equal(tent.edges.filter(e=>e.kind==='RIDGE').length,0);assert.equal(three.drawings.length,3);assert.ok(!three.schedule.some(r=>r.faceId==='F4'));
  const a=calculateConnectedRoofDraft(raw('S12')),b=calculateConnectedRoofDraft(raw('S12',{r:4500,a:2400,c:2000}));near(a.metrics.roofAreaMm2,b.metrics.roofAreaMm2);assert.notDeepEqual(a.schedule,b.schedule);
});
test('reject stale/tampered model, orientation, lengths, IDs, missing face, duplicate edge and compound input',()=>{
  const baseline=calculateConnectedRoofDraft(raw());
  const edits=[b=>b.drawings[2].eave.reverse(),b=>b.geometryInput.model.vertices.R1[0]++,b=>b.schedule[13].id='F1-01',b=>b.schedule[13].origin.u++,b=>b.schedule[13].cut_contour[0][0]++,b=>b.schedule[13].requiredLengthSquaredMm2.n='2',b=>b.schedule[13].lengthMm=4240,b=>b.drawings.pop(),b=>b.edges[1].vertexIds.reverse(),b=>b.edges[0].kind='HIP',b=>b.edges[0].id=b.edges[1].id,b=>b.compoundRowsAllowed=true,b=>b.material='METAL_TILE',b=>b.schedule[0].widthMm=1100];
  // Reversing an undirected edge is legal; it cannot change its position or semantics.
  edits.splice(8,1);
  for(const edit of edits){const b=structuredClone(baseline);edit(b);assert.throws(()=>stock(b),StockInputError);}
  assert.throws(()=>stock(baseline,{material:'METAL_TILE'}),/UNSUPPORTED/);
});
test('UI settings explicitly reject shifted cover, end-lap and non-profiled material',()=>{
  const settings={material:'PROFILED_SHEET',metalProfile:null,boundary:{faces:Object.fromEntries(['F1','F2','F3','F4'].map(id=>[id,{eaveMm:'0',ridgeMm:'0'}]))},rows:{mode:'AUTO',endLapMm:'',metalJoint:'UNKNOWN',maxParts:'8'}};
  connectedStockSettings(settings);
  for(const edit of [s=>s.boundary.faces.F3.eaveMm='1',s=>s.boundary.faces.F1.ridgeMm='1',s=>s.rows.endLapMm='150',s=>s.material='METAL_TILE']){const s=structuredClone(settings);edit(s);assert.throws(()=>connectedStockSettings(s),/UNSUPPORTED/);}
  for(const value of ['',' ','0x0','1e-1000','0.0000000000000000000000001','-0','NaN']){const s=structuredClone(settings);s.boundary.faces.F1.eaveMm=value;assert.throws(()=>connectedStockSettings(s),/UNSUPPORTED/);}
  for(const value of ['','garbage','0','1.5','9']){const s=structuredClone(settings);s.rows.maxParts=value;assert.throws(()=>connectedStockSettings(s),/UNSUPPORTED/);}
});
test('no-grid integrity rejects even sub-nanometre edits to selected length',()=>{
  const base=calculateConnectedRoofDraft(raw('S11',{}, {stepMm:''}));stock(base);
  const bad=structuredClone(base);bad.schedule.find(r=>r.id==='F2-04').lengthMm-=1e-9;assert.throws(()=>stock(bad),/выбор длины без сетки/);
});
test('S19 and T17 protected numeric regressions remain 22/132m/151.8 and 6/36m/41.4',()=>{
  const s19=withStandardSheets(calculateConnectedRoofDraft(raw('S19')));assert.deepEqual([s19.metrics.blankCount,s19.metrics.runningLengthMm,s19.metrics.grossAreaMm2],[22,132000,151800000]);
  const t17=withTrapezoidStandardSheets(calculateTrapezoidDraft({...trapezoidDefaults,bottomMm:'6000',topMm:'4500',offsetMm:'500',heightMm:'4000',grossWidthMm:'1150',workingWidthMm:'1100'}));
  assert.deepEqual([t17.metrics.blankCount,t17.metrics.runningLengthMm,t17.metrics.grossAreaMm2],[6,36000,41400000]);assert.deepEqual(t17.schedule.at(-1).installedFootprint.polygon,[[0,0],[500,0],[0,2000]]);
});
