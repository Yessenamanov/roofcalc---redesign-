import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateConnectedRoofDraft as roof,connectedDefaults} from './connected-roof-draft.mjs';
import {withConnectedStandardSheets as stock} from './connected-stock-draft.mjs';
import {withConnectedStandardSheets as acceptedStock} from '../verification/stage18d/baseline/prototype/connected-stock-draft.mjs';
import {tryPlanSourceAllocation as plan,validateSourceAllocation as validate} from './source-allocation-draft.mjs';
import {createPreviewServer} from './serve-preview.mjs';
const raw=(params={},other={})=>({...connectedDefaults,template:'S13',params:{L:'10000',W:'8000',h:'3000',...params},stepMm:'10',...other});
const base=stock(roof(raw())),candidate=plan(base).candidate;
const kit=JSON.parse(readFileSync(new URL('../verification/stage18d/design/Stage18D_Main_CoCut_DesignKit/oracle/PLANNED_20_SOURCES_P13.json',import.meta.url)));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);

test('existing read-only preview serves both new source-allocation modules without broadening access',async()=>{
  const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{const origin='http://127.0.0.1:'+server.address().port;
    for(const name of ['source-allocation-draft','source-allocation-ui']){const res=await fetch(origin+'/prototype/'+name+'.mjs');assert.equal(res.status,200);assert.equal(await res.text(),readFileSync(new URL('./'+name+'.mjs',import.meta.url),'utf8'));}
    assert.equal((await fetch(origin+'/prototype/source-allocation.test.mjs')).status,404);
    assert.equal((await fetch(origin+'/prototype/source-allocation-draft.mjs',{method:'POST'})).status,405);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('fixed P13: 36 physical sheets unchanged, 20 new sources exactly match Main witness and balances',()=>{
  assert.equal(plan(base).status,'AVAILABLE_TEST_ONLY');assert.ok(validate(base,candidate));
  assert.deepEqual(base,acceptedStock(roof(raw())));assert.equal(base.metrics.blankCount,36);assert.equal(base.metrics.runningLengthMm,216000);assert.equal(base.metrics.grossAreaMm2,248400000);
  assert.ok(Object.isFrozen(candidate.sources[0].pieces[0].retainedPolygon[0]));
  assert.deepEqual(candidate.sources.map(s=>[s.plannedSourceId,s.pieces.map(p=>p.sheetId)]),kit.sources.map(s=>[s.plannedSourceId,s.pieces.map(p=>p.sheetId)]));
  for(const [i,src] of candidate.sources.entries()){
    const ref=kit.sources[i];near(src.retainedAreaMm2,ref.retainedAreaMm2);near(src.removedAreaMm2,ref.unallocatedAreaMm2);
    assert.equal(src.cutLengthSumMm,ref.cutLengthSumMm);assert.equal(src.fullWidthTailLengthMm,ref.unusedFullWidthEquivalentLengthMm);
    for(const [j,p]of src.pieces.entries()){const e=ref.pieces[j];assert.equal(p.sourceStartMm,e.sourceStartMm);assert.equal(p.sourceEndMm,e.sourceEndMm);assert.deepEqual(p.localToSource,e.localToSource);}
  }
  const m=candidate.summary;assert.equal(m.plannedSourceBlankCount,20);assert.equal(m.installedSheetCount,36);assert.equal(m.pairedSources,16);assert.equal(m.singleSources,4);assert.equal(m.plannedRunningLengthMm,120000);assert.equal(m.plannedGrossAreaMm2,138000000);near(m.retainedAreaMm2,kit.summary.retainedAreaMm2);near(m.removedAreaMm2,kit.summary.plannedRemovedAreaMm2);assert.equal(m.selectedLengthSumMm,109560);assert.equal(m.unallocatedFullWidthEquivalentLengthMm,10440);assert.equal(m.minPairedTailMm,350);assert.equal(m.fixedSequentialLowerBound,20);
  assert.equal(candidate.kerfMm,null);for(const k of ['coCutEnabled','factoryVerified','offcutReuseAllowed','orderExportAllowed','newEndLapsOnRoof','reuseOfDiagonalOffcuts'])assert.equal(candidate[k],false);
  for(const id of ['F1-10','F3-10','F2-08','F4-08'])assert.ok(candidate.sources.some(s=>s.pieces.some(p=>p.sheetId===id)));
});

const corruptions={
  'duplicate sheet':c=>c.sources[0].pieces[1].sheetId='F1-05',
  'missing sheet':c=>c.sources[0].pieces.pop(),
  'duplicate source':c=>c.sources[1].plannedSourceId=c.sources[0].plannedSourceId,
  'unknown source namespace':c=>c.sources[0].plannedSourceId='F1-05-B6000',
  'source missing':c=>c.sources.pop(),
  'unknown sheet':c=>c.sources[0].pieces[1].sheetId='F9-99',
  'cross-face':c=>c.sources[0].pieces[1].faceId='F3',
  'stale length':c=>c.sources[0].pieces[0].selectedLengthMm+=10,
  'overrun':c=>c.sources[0].pieces[1].sourceEndMm=6001,
  'overlapping slots':c=>c.sources[0].pieces[1].sourceStartMm=4900,
  'wrong G/work width':c=>c.sources[0].grossWidthMm=1100,
  'wrong stock length':c=>c.sources[0].nominalSourceLengthMm=6100,
  'mirror X':c=>c.sources[0].pieces[1].localToSource.mirrorX=true,
  'mirror Y':c=>c.sources[0].pieces[1].localToSource.mirrorY=true,
  'rotation':c=>c.sources[0].pieces[1].localToSource.rotateDeg=180,
  'profile shift':c=>c.sources[0].pieces[1].localToSource.xOffsetMm=50,
  'altered kept polygon':c=>c.sources[0].pieces[0].retainedPolygon[0][0]+=1,
  'fake kept rectangle':c=>c.sources[0].pieces[0].retainedPolygon=[[0,0],[1150,0],[1150,5000],[0,5000]],
  'hole in removal':c=>c.sources[0].pieces[0].slotRemovedRegions.pop(),
  'overlap removal':c=>c.sources[0].pieces[0].slotRemovedRegions.push(structuredClone(c.sources[0].pieces[0].slotRemovedRegions[0])),
  'fake area':c=>c.sources[0].pieces[0].slotRemovedRegions[0].areaMm2++,
  'tail overlap':c=>c.sources[0].fullWidthTailPolygon[0][1]--,
  'wrong tail':c=>c.sources[0].fullWidthTailLengthMm++,
  'NaN':c=>c.sources[0].pieces[0].retainedPolygon[0][0]=NaN,
  'Infinity':c=>c.summary.removedAreaMm2=Infinity,
  'kerf 400 overruns tight 350 pair':c=>c.kerfMm=400,
  'assumed zero kerf':c=>c.kerfMm=0,
  'new eave forbidden':c=>c.edgePermission='FORBIDDEN',
  'fabricated factory approval':c=>c.factoryVerified=true,
  'diagonal offcut reuse':c=>c.reuseOfDiagonalOffcuts=true,
  'reusable removal':c=>c.sources[0].pieces[0].slotRemovedRegions[0].reusable=true,
  'new end lap':c=>c.newEndLapsOnRoof=true,
  'order enabled':c=>c.orderExportAllowed=true,
  'active cocut':c=>c.coCutEnabled=true,
  'false summary 19':c=>c.summary.plannedSourceBlankCount=19,
  'fake lower bound':c=>c.summary.fixedSequentialLowerBound=19,
  'unsupported schema':c=>c.schema='V2',
};
for(const [name,edit]of Object.entries(corruptions))test('reject whole candidate: '+name,()=>{const c=structuredClone(candidate);edit(c);assert.throws(()=>validate(base,c));assert.equal(base.metrics.blankCount,36);assert.ok(validate(base,candidate));});

test('reject damaged/stale base snapshots, including redundant drawings and original physical IDs',()=>{
  for(const edit of [s=>s.schedule.pop(),s=>s.schedule[0].id=s.schedule[1].id,s=>s.schedule[0].sourceBlank.id=s.schedule[1].sourceBlank.id,s=>s.schedule[0].lengthMm++,s=>s.schedule[0].installedFootprint.polygon[0][0]++,s=>s.drawings[0].sheets[0].lengthMm++,s=>s.metrics.blankCount=20,s=>s.input.params.L='9951',s=>s.input.workingWidthMm='1150',s=>s.offcutReuseAllowed=true,s=>s.orderExportAllowed=true,s=>s.material='METAL_TILE',s=>s.edges[4].kind='RIDGE',s=>s.joints=[{}],s=>s.survey={},s=>s.schedule[0].widthMm=NaN]){
    const s=structuredClone(base);edit(s);assert.equal(plan(s).status,'UNAVAILABLE');assert.throws(()=>validate(s,candidate));
  }
});

test('fixed witness never generalized; accepted S11/S12/S13 baseline stock deep-equal and independent',()=>{
  for(const input of [raw({L:'9950'}),raw({L:'9951'}),raw({h:'3316'}),raw({L:'10001'}),raw({},{stepMm:'',}),raw({},{grossWidthMm:'1151'}),raw({},{profile:'MP20'}),{...connectedDefaults,template:'S11',params:{L:'12000',W:'8000',a:'3000',h:'3000'},stepMm:'10'},{...connectedDefaults,template:'S12',params:{L:'12000',W:'8000',a:'2000',c:'2400',r:'3500',h:'2800'},stepMm:'10'}]){
    const s=stock(roof(input)),before=JSON.stringify(s);assert.equal(plan(s).status,'UNAVAILABLE');assert.equal(JSON.stringify(s),before);assert.deepEqual(s,acceptedStock(roof(input)));
  }
  for(const p of [{L:'12000'},{h:'3317'}])assert.throws(()=>stock(roof(raw(p))),/Общая закупка отклонена/);
  for(const x of [null,{},[],{input:{template:'S20'}},base.input])assert.equal(plan(x).candidate,null);
});
