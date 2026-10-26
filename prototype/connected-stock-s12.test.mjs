import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {calculateConnectedRoofDraft,connectedDefaults} from './connected-roof-draft.mjs';
import {withConnectedStandardSheets as stock,connectedStockSettings} from './connected-stock-draft.mjs';
import {isConnectedStock,connectedContourNote} from './connected-stock-ui.mjs';
import {StockInputError} from './standard-sheet-draft.mjs';
import {calculateCoverLayout,rowDefaults} from './cover-layout.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {calculateConnectedRoofDraft as baselineBase} from '../verification/stage18b/baseline-app/prototype/connected-roof-draft.mjs';
import {withConnectedStandardSheets as baselineStock} from '../verification/stage18b/baseline-app/prototype/connected-stock-draft.mjs';
const oracle=JSON.parse(readFileSync(new URL('../verification/stage18b/design/Stage18B_Main_DesignKit/oracle/S12_MAIN_ORACLE.json',import.meta.url)));
const raw=(params={},other={})=>({...connectedDefaults,template:'S12',stepMm:'10',params:{L:'12000',W:'8000',r:'3500',h:'2800',a:'2000',c:'2400',...params},...other});
const near=(a,b)=>assert.ok(Math.abs(a-b)<Math.max(1e-6,Math.abs(b)*1e-12),`${a} != ${b}`);
const points=(a,b)=>{assert.equal(a.length,b.length);for(const p of a)assert.ok(b.some(q=>p.every((v,i)=>Math.abs(v-q[i])<1e-7)));};
test('S12: all 38 immutable physical blanks match independent Main oracle by ID, polygon and every accounting class',()=>{
 const b=calculateConnectedRoofDraft(raw()),before=JSON.stringify(b),s=stock(b);assert.equal(JSON.stringify(b),before);
 assert.equal(s.supply.adapter,'S12_POLYGON_STOCK_18B');assert.equal(s.orderExportAllowed,false);assert.equal(s.offcutReuseAllowed,false);assert.equal(s.status,'DRAFT');assert.equal(s.factoryStatus,'UNVERIFIED_PROFILE');
 assert.equal(s.metrics.blankCount,38);assert.equal(s.metrics.runningLengthMm,228000);assert.equal(s.metrics.grossAreaMm2,262200000);assert.equal(s.metrics.selectedRunningLengthMm,130270);
 const ids=[];
 for(const ref of oracle.sheets){const r=s.schedule.find(r=>r.id===ref.id);assert.ok(r);assert.equal(r.sourceBlank.lengthMm,6000);assert.equal(r.sourceBlank.widthMm,1150);assert.equal(r.lengthMm,ref.selectedLengthMm);near(r.requiredLengthMm,ref.requiredLengthMm);points(r.installedFootprint.polygon,ref.localKeptPolygonMm);
  for(const [key,expected] of [['retainedAreaMm2','retainedMm2'],['newCoverAreaMm2','newCoverMm2'],['lapAreaMm2','sideLapMm2'],['removedAreaMm2','removedMm2']])near(r[key],ref[expected]);
  for(const [kind,key]of [['SOURCE_LENGTH','sourceLengthRemovedMm2'],['FINISH_LENGTH','finishRemovedMm2'],['CONTOUR_TRIM','contourRemovedMm2']])near(r.offcuts.filter(o=>o.kind===kind).reduce((v,o)=>v+o.areaMm2,0),ref[key]);
  assert.ok(r.offcuts.every(o=>o.reusable===false&&o.sheetId===r.id&&o.sourceBlankId===r.sourceBlank.id));ids.push(r.id,r.sourceBlank.id,...r.offcuts.map(o=>o.id),...r.cutOperations.map(o=>o.id));assert.ok(Object.isFrozen(r.installedFootprint.polygon[0]));
 }
 assert.equal(new Set(ids).size,ids.length);assert.equal(ids.length,266);
 for(const f of oracle.faces){const d=s.drawings.find(d=>d.faceId===f.face);assert.deepEqual(d.eave,f.eave);assert.equal(d.sheets.length,f.count);near(s.faces.find(d=>d.faceId===f.face).metrics.coverAreaMm2,f.coverMm2);}
 near(s.metrics.coverAreaMm2,oracle.totals.roofAreaMm2);near(s.metrics.retainedAreaMm2,oracle.totals.retainedMm2);near(s.metrics.lapAreaMm2,oracle.totals.sideLapMm2);near(s.metrics.removedAreaMm2,oracle.totals.removedMm2);
 writeFileSync(new URL('../verification/stage18b/nominal-snapshot.json',import.meta.url),JSON.stringify(s,null,2));
});
test('S12 true length boundary 3968 PASS / 3969 selects 6010 and refuses whole roof, including no-grid',()=>{
 const a=stock(calculateConnectedRoofDraft(raw({h:'3968'})));assert.equal(Math.max(...a.schedule.map(r=>r.lengthMm)),6000);
 const base=calculateConnectedRoofDraft(raw({h:'3969'})),r=base.schedule.find(r=>r.id==='F3-03');assert.equal(r.lengthMm,6010);near(r.requiredLengthMm,6000.246744926412);
 assert.throws(()=>stock(base),e=>e instanceof StockInputError&&/S12.*F3-03.*6010.*Общая закупка отклонена/.test(e.message));assert.equal(base.supply,undefined);
 assert.throws(()=>stock(calculateConnectedRoofDraft(raw({h:'3969'},{stepMm:''}))),/Общая закупка отклонена/);
});
test('LENGTH-01 preserved: zero boundaries use same exact chosen lengths on S12, including reflections and no grid',()=>{
 for(const [p,o]of [[{},{}],[{h:'3968'},{}],[{a:'2400',c:'2000'},{}],[{r:'4500'},{}],[{a:'1',c:'1'},{}],[{},{stepMm:''}]]){
  const roof=raw(p,o),s=stock(calculateConnectedRoofDraft(roof)),cover=calculateCoverLayout({roof,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(roof,'0','0'),rows:{...rowDefaults,mode:'WHOLE'}});
  assert.deepEqual(s.schedule.map(r=>r.lengthMm),cover.schedule.map(r=>r.lengthMm));
 }
});
test('S12 opposite apex marks and tiny terminal triangles remain physical blanks; no-lap uses 36',()=>{
 const s=stock(calculateConnectedRoofDraft(raw())),get=id=>s.schedule.find(r=>r.id===id);
 assert.deepEqual(get('F2-04').markingPoints.map(m=>m.point[0]),[0,200,1150]);assert.deepEqual(get('F4-05').markingPoints.map(m=>m.point[0]),[0,100,1150]);
 for(const id of ['F2-08','F4-08']){assert.ok(get(id).retainedAreaMm2<50000);assert.equal(get(id).sourceBlank.lengthMm,6000);assert.equal(get(id).markingPoints.length,1);}
 const n=stock(calculateConnectedRoofDraft(raw({},{grossWidthMm:'1150',workingWidthMm:'1150'})));assert.equal(n.metrics.blankCount,36);assert.equal(n.metrics.lapAreaMm2,0);
});
test('S12 reject corrupt geometry, changed contour, directions, IDs, max, reuse, joints and snapshots already processed',()=>{
 const b=calculateConnectedRoofDraft(raw());
 for(const edit of [x=>x.geometryInput.model.vertices.R1[0]++,x=>x.input.template='S11',x=>x.drawings[2].eave.reverse(),x=>x.drawings[3].coverPolygon[0][0]++,x=>x.schedule[10].id='F1-01',x=>x.schedule[2].origin.u++,x=>x.schedule[5].lengthMm-=10,x=>x.schedule[12].requiredLengthSquaredMm2.n='1',x=>x.drawings.pop(),x=>x.offcutReuseAllowed=true,x=>x.joints=[{}],x=>x.validation.coverageProven=false]){const c=structuredClone(b);edit(c);assert.throws(()=>stock(c),StockInputError);}
 assert.throws(()=>stock(stock(b)),/UNSUPPORTED/);assert.throws(()=>stock(b,{material:'METAL_TILE'}),/UNSUPPORTED/);
 for(const p of [{r:'0'},{r:'8000'},{a:'6000',c:'6000'}])assert.throws(()=>stock(calculateConnectedRoofDraft(raw(p))));
 for(const o of [{grossWidthMm:'1000',workingWidthMm:'1100'},{grossWidthMm:'2201',workingWidthMm:'1100'},{maxMm:'5299'}])assert.throws(()=>stock(calculateConnectedRoofDraft(raw({},o))));
});
test('S12 input settings reject any changed edge/end lap/compound policy, without auto-zero',()=>{
 const roof=raw(),settings={roof,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(roof,'0','0'),rows:{...rowDefaults,mode:'WHOLE'}};connectedStockSettings(settings);
 for(const edit of [s=>s.boundary.faces.F3.eaveMm='0.000001',s=>s.boundary.faces.F4.ridgeMm='1',s=>s.rows.mode='EQUAL',s=>s.rows.endLapMm='100',s=>s.material='METAL_TILE']){const x=structuredClone(settings);edit(x);assert.throws(()=>connectedStockSettings(x),/S12.*UNSUPPORTED/);}
});
test('S11 snapshot equals exact accepted baseline; S12 UI predicate requires matching template and adapter',()=>{
 const r={...connectedDefaults,template:'S11',params:{L:'12000',W:'8000',a:'3000',h:'3000'},stepMm:'10'},s=stock(calculateConnectedRoofDraft(r));assert.deepEqual(s,baselineStock(baselineBase(r)));
 const a=stock(calculateConnectedRoofDraft(raw()));assert.equal(isConnectedStock(a),true);assert.ok(connectedContourNote(a));assert.equal(isConnectedStock({...a,input:{...a.input,template:'S11'}}),false);assert.equal(connectedContourNote({...a,input:{...a.input,template:'S13'}}),null);
 assert.notEqual(s.metrics.coverAreaMm2,a.metrics.coverAreaMm2);assert.notEqual(s.metrics.lapAreaMm2,a.metrics.lapAreaMm2);
});
