import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {calculateConnectedRoofDraft,connectedDefaults,connectedTemplates} from './connected-roof-draft.mjs';
import {withConnectedStandardSheets as stock,connectedStockSettings} from './connected-stock-draft.mjs';
import {isConnectedStock,connectedContourNote} from './connected-stock-ui.mjs';
import {StockInputError} from './standard-sheet-draft.mjs';
import {calculateCoverLayout,rowDefaults} from './cover-layout.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {withConnectedStandardSheets as baselineStock} from '../verification/stage18c/baseline/prototype/connected-stock-draft.mjs';
const oracle=JSON.parse(readFileSync(new URL('../verification/stage18c/design-kit/Stage18C_Main_DesignKit/oracle/HAPPY_S13_10000_8000_3000.json',import.meta.url)));
const raw=(params={},other={})=>({...connectedDefaults,template:'S13',params:{L:'10000',W:'8000',h:'3000',...params},stepMm:'10',...other});
const near=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(1e-6,Math.abs(b)*1e-12),`${a} != ${b}`);
const points=(a,b)=>{assert.equal(a.length,b.length);for(const p of a)assert.ok(b.some(q=>p.every((v,i)=>Math.abs(v-q[i])<1e-7)),JSON.stringify({a,b}));};
test('S13 all 36 dedicated sources: immutable contours, exact squares, IDs, every removal class match Main P13 oracle',()=>{
 const base=calculateConnectedRoofDraft(raw()),before=JSON.stringify(base),s=stock(base);
 assert.equal(JSON.stringify(base),before);assert.equal(s.supply.adapter,'S13_POLYGON_STOCK_18C');assert.ok(isConnectedStock(s));assert.ok(connectedContourNote(s));
 assert.equal(s.orderExportAllowed,false);assert.equal(s.offcutReuseAllowed,false);assert.equal(s.status,'DRAFT');assert.equal(s.factoryStatus,'UNVERIFIED_PROFILE');
 assert.deepEqual(s.faces.map(f=>f.count),[10,8,10,8]);assert.equal(s.metrics.blankCount,36);assert.equal(s.metrics.runningLengthMm,216000);assert.equal(s.metrics.grossAreaMm2,248400000);assert.equal(s.metrics.selectedRunningLengthMm,109560);
 const ids=[];
 for(const exp of oracle.sheets){const r=s.schedule.find(r=>r.id===exp.sheetId);assert.ok(r);assert.equal(r.sourceBlank.id,r.id+'-B6000');assert.equal(r.sourceBlank.lengthMm,6000);assert.equal(r.sourceBlank.widthMm,1150);assert.equal(r.lengthMm,exp.selectedLengthMm);assert.deepEqual(r.requiredLengthSquaredMm2,exp.requiredLengthSquaredMm2);near(r.requiredLengthMm,exp.requiredLengthMm);points(r.installedFootprint.polygon,exp.retainedLocalPolygon);
  for(const [k,v]of [['retainedAreaMm2','retainedAreaMm2'],['newCoverAreaMm2','newCoverAreaMm2'],['lapAreaMm2','sideLapAreaMm2'],['removedAreaMm2','removedAreaMm2']])near(r[k],exp[v]);
  for(const [kind,key]of [['SOURCE_LENGTH','sourceLengthOffcutAreaMm2'],['FINISH_LENGTH','finishingLengthOffcutAreaMm2'],['CONTOUR_TRIM','geometricCutAreaMm2']])near(r.offcuts.filter(o=>o.kind===kind).reduce((v,o)=>v+o.areaMm2,0),exp[key]);
  assert.ok(r.offcuts.every(o=>!o.reusable&&o.sheetId===r.id&&o.sourceBlankId===r.sourceBlank.id));assert.ok(Object.isFrozen(r.installedFootprint.polygon[0]));
  ids.push(r.id,r.sourceBlank.id,...r.offcuts.map(o=>o.id),...r.cutOperations.map(c=>c.id));
 }
 assert.equal(ids.length,new Set(ids).size);for(const k of ['coverAreaMm2','retainedAreaMm2','lapAreaMm2','removedAreaMm2','geometricCutAreaMm2','sourceLengthOffcutAreaMm2','finishingLengthOffcutAreaMm2'])near(s.metrics[k],oracle.metrics[k]);
 assert.deepEqual(s.edges,base.edges);assert.equal(s.edges.filter(e=>e.kind==='RIDGE').length,0);assert.equal(s.edges.filter(e=>e.kind==='HIP').length,4);assert.equal(s.edges.filter(e=>e.kind==='EXTERIOR').length,4);
 assert.deepEqual(Object.keys(s.geometryInput.model.vertices),['E0','E1','E2','E3','A']);assert.ok(s.drawings.every(d=>d.vertexIds.length===3));
 writeFileSync(new URL('../verification/stage18c/nominal-snapshot.json',import.meta.url),JSON.stringify(s,null,2));
});
test('S13 N13 historical geometry valid but whole stock rejects 6710; 3316/3317 exact 6000/6010 boundary',()=>{
 const b=calculateConnectedRoofDraft(raw({L:'12000'}));assert.equal(b.metrics.blankCount,38);assert.equal(Math.max(...b.schedule.map(r=>r.lengthMm)),6710);assert.equal(b.supply,undefined);
 assert.throws(()=>stock(b),e=>e instanceof StockInputError&&/S13.*F2-04.*6710.*Общая закупка отклонена/.test(e.message));
 assert.equal(Math.max(...stock(calculateConnectedRoofDraft(raw({h:'3316'}))).schedule.map(r=>r.lengthMm)),6000);
 const hi=calculateConnectedRoofDraft(raw({h:'3317'}));assert.equal(Math.max(...hi.schedule.map(r=>r.lengthMm)),6010);assert.throws(()=>stock(hi),/S13.*6010.*Общая закупка отклонена/);
 assert.throws(()=>stock(calculateConnectedRoofDraft(raw({h:'3317'},{stepMm:''}))),/Общая закупка отклонена/);
});
test('S13 9950/9951 discontinuity and narrow positive boundary details cannot disappear',()=>{
 const low=stock(calculateConnectedRoofDraft(raw({L:'9950'}))),high=stock(calculateConnectedRoofDraft(raw({L:'9951'}))),s=stock(calculateConnectedRoofDraft(raw()));
 assert.equal(low.metrics.blankCount,34);assert.equal(high.metrics.blankCount,36);
 for(const id of ['F1-10','F3-10']){const r=high.schedule.find(r=>r.id===id);assert.ok(r.newCoverAreaMm2>0&&r.newCoverAreaMm2<1);assert.equal(r.sourceBlank.lengthMm,6000);assert.equal(r.installedFootprint.polygon.length,3);}
 const tiny=s.schedule.find(r=>r.id==='F1-10');near(tiny.retainedAreaMm2,5000);near(tiny.newCoverAreaMm2,1250);
 points(s.schedule.find(r=>r.id==='F2-04').markingPoints.map(m=>m.point),[[0,4810.535313247627],[700,5830.951894845301],[1150,5174.969806675205]]);
 points(s.schedule.find(r=>r.id==='F1-05').markingPoints.map(m=>m.point),[[0,4400],[600,5000],[1150,4450]]);
});
test('S13 directed eaves, mirror pairs and LENGTH-01 match existing cover lengths at zero added boundaries',()=>{
 for(const [params,other]of [[{},{}],[{h:'3316'},{}],[{L:'9951'},{}],[{W:'9951',L:'8000'},{}],[{}, {stepMm:''}],[{},{grossWidthMm:'1150',workingWidthMm:'1150'}],[{},{grossWidthMm:'2200',workingWidthMm:'1100'}]]){
  const roof=raw(params,other),s=stock(calculateConnectedRoofDraft(roof));assert.deepEqual(s.drawings.map(d=>d.eave),[['E0','E1'],['E1','E2'],['E2','E3'],['E3','E0']]);
  const cover=calculateCoverLayout({roof,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(roof,'0','0'),rows:{...rowDefaults,mode:'WHOLE'}});assert.deepEqual(s.schedule.map(r=>r.lengthMm),cover.schedule.map(r=>r.lengthMm));
  for(const [a,b]of [['F1','F3'],['F2','F4']]){const x=s.schedule.filter(r=>r.faceId===a),y=s.schedule.filter(r=>r.faceId===b);assert.equal(x.length,y.length);x.forEach((r,i)=>{points(r.installedFootprint.polygon,y[i].installedFootprint.polygon);assert.equal(r.lengthMm,y[i].lengthMm);});}
 }
});
test('S13 rejects corrupt apex, topology, directed eave, contour, squares, IDs, nonfinite and repeated stock',()=>{
 const base=calculateConnectedRoofDraft(raw());
 for(const edit of [x=>delete x.geometryInput.model.vertices.A,x=>x.geometryInput.model.vertices.A[0]++,x=>x.edges[4].kind='RIDGE',x=>x.edges[0].id=x.edges[1].id,x=>x.drawings[2].eave.reverse(),x=>x.drawings[1].vertexIds.pop(),x=>x.drawings[0].coverPolygon[0][0]++,x=>x.schedule[3].id='F1-01',x=>x.schedule[2].origin.u++,x=>x.schedule[4].lengthMm-=10,x=>x.schedule[13].requiredLengthSquaredMm2.n='1',x=>x.schedule[0].requiredLengthMm=NaN,x=>x.drawings.pop(),x=>x.offcutReuseAllowed=true,x=>x.joints=[{}],x=>x.validation.coverageProven=false]){const b=structuredClone(base);edit(b);assert.throws(()=>stock(b));}
 assert.throws(()=>stock(stock(base)),/UNSUPPORTED/);assert.throws(()=>stock(base,{material:'METAL_TILE'}),/UNSUPPORTED/);
 for(const other of [{grossWidthMm:'2201'},{minMm:'6001'},{maxMm:'4999'},{stepMm:'0'},{stepMm:'NaN'},{minMm:'6000',maxMm:'5000'}])assert.throws(()=>stock(calculateConnectedRoofDraft(raw({},other))));
 const roof=raw(),settings={roof,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(roof,'0','0'),rows:{...rowDefaults,mode:'WHOLE'}};connectedStockSettings(settings);
 for(const edit of [x=>x.boundary.faces.F2.eaveMm='1',x=>x.boundary.faces.F1.ridgeMm='1',x=>x.rows.mode='EQUAL',x=>x.rows.endLapMm='150',x=>x.material='METAL_TILE',x=>x.rows.maxParts='NaN']){const b=structuredClone(settings);edit(b);assert.throws(()=>connectedStockSettings(b),/S13.*UNSUPPORTED/);}
 for(const t of ['S19'])assert.throws(()=>stock(calculateConnectedRoofDraft({...connectedDefaults,template:t,params:Object.fromEntries(Object.entries(connectedTemplates.find(d=>d.id===t).defaults).map(([k,v])=>[k,String(v)]))})),/UNSUPPORTED/);
});
test('S11/S12 frozen snapshots equal exact mandatory Stage18B baseline',()=>{
 for(const [template,params]of [['S11',{L:'12000',W:'8000',a:'3000',h:'3000'}],['S12',{L:'12000',W:'8000',a:'2000',c:'2400',r:'3500',h:'2800'}]]){const b=calculateConnectedRoofDraft({...connectedDefaults,template,params,stepMm:'10'});assert.deepEqual(stock(b),baselineStock(b));}
});
