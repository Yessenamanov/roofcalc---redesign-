import test from 'node:test';
import assert from 'node:assert/strict';
import {withStandardSheets} from './standard-sheet-draft.mjs';
import {calculateRectangularDraft,draftDefaults} from './rectangular-draft.mjs';
import {calculateCoverLayout} from './cover-layout.mjs';
import {connectedDefaults} from './connected-roof-draft.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {calculateSurveyDraft,emptySurvey,confirmSurveyTrim} from './survey-draft.mjs';
import {makeProject,parseProjectArchive,serializeProjectArchive} from './project-data.mjs';

const rect=extra=>calculateRectangularDraft({...draftDefaults,...extra});
const connected=(extra={},rows={})=>{const roof={...structuredClone(connectedDefaults),stepMm:'10',...extra};return calculateCoverLayout({roof,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(roof,'0','0'),rows:{mode:'WHOLE',endLapMm:'200',maxParts:'4',metalJoint:'UNKNOWN',...rows}});};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} != ${b}`);
function independentLedger(s){
  let gross=0,kept=0,length=0,width=0;
  for(const r of s.schedule){
    assert.equal(r.sourceBlank.lengthMm,6000);gross+=6000*r.widthMm;kept+=r.installedFootprint.lengthMm*r.installedFootprint.widthMm;
    assert.equal(r.cutOperations.length,r.offcuts.length);
    for(const o of r.offcuts){assert.equal(o.reuseAllowed,false);assert.equal(o.usableDimensionsGuaranteed,false);assert.equal(o.sourceBlankID,r.sourceBlank.id);const op=r.cutOperations.find(c=>c.id===o.cutOperationID);assert.ok(op);assert.equal(op.offcutID,o.id);assert.equal(op.kerfMm,null);if(o.kind==='WIDTH')width+=o.lengthMm*o.widthMm;else length+=o.lengthMm*o.widthMm;}
  }
  near(gross,kept+length+width);near(gross,s.metrics.grossAreaMm2);near(kept,s.metrics.retainedAreaMm2);near(length+width,s.metrics.removedAreaMm2);near(s.metrics.runningLengthMm,6000*s.schedule.length);
}
test('S19 sqrt geometry: stock is 22x6000; grid cut is 5840; 160 mm and finishing trim stay separate',()=>{
  const base=connected(),bytes=JSON.stringify(base),s=withStandardSheets(base);assert.equal(JSON.stringify(base),bytes);assert.ok(Object.isFrozen(s.schedule[0].offcuts));assert.equal(s.orderExportAllowed,false);assert.equal(s.factoryStatus,'UNVERIFIED_PROFILE');
  assert.equal(s.schedule.length,22);assert.equal(s.metrics.runningLengthMm,132000);assert.equal(s.metrics.grossAreaMm2,151800000);
  for(const r of s.schedule.filter(r=>r.faceId==='F2')){near(r.requiredCover.lengthMm,Math.sqrt(34000000));assert.equal(r.cutTarget.lengthMm,5840);assert.equal(r.offcuts.find(o=>o.kind==='SOURCE_LENGTH').lengthMm,160);near(r.offcuts.find(o=>o.kind==='FINISH_LENGTH').lengthMm,5840-Math.sqrt(34000000));}
  for(const r of s.schedule.filter(r=>r.sequence===11)){assert.equal(r.installedFootprint.widthMm,1000);assert.equal(r.requiredCover.additionalCoverageWidthMm,950);assert.equal(r.offcuts.find(o=>o.kind==='WIDTH').widthMm,150);}
  independentLedger(s);assert.deepEqual(s.schedule.map(r=>r.id),base.schedule.map(r=>r.id));for(const d of s.drawings)for(const r of d.sheets)assert.strictEqual(r.sourceBlank,s.schedule.find(s=>s.id===r.id).sourceBlank);
});
test('decimal threshold and grid: no epsilon shortens stock, no offcut reuse reduces purchase count',()=>{
  for(const extra of [{slope1Mm:'6000.000001'},{slope1Mm:'5999.999999',stepMm:'7'},{slope1Mm:'5000',minMm:'6000.000001'},{slope1Mm:'6000',eaveMm:'0.000001'}])assert.throws(()=>withStandardSheets(rect(extra)),/6000 мм не подходит/);
  const s=withStandardSheets(rect({slope1Mm:'6000',slope2Mm:'6000',widthMm:'1150'}));assert.equal(s.schedule.length,2);assert.equal(s.offcuts.length,0);independentLedger(s);
  const narrow=withStandardSheets(rect({widthMm:'1150.000001',slope1Mm:'1',slope2Mm:'1'}));assert.equal(narrow.schedule.length,4);assert.ok(narrow.schedule[1].requiredCover.additionalCoverageWidthMm<.000002);assert.equal(narrow.schedule[1].installationStatus,'UNVERIFIED_PROFILE');assert.equal(narrow.metrics.runningLengthMm,24000);independentLedger(narrow);
});
test('independent exact decimal arithmetic oracle across min/grid and width cuts',()=>{
  const U=1000000n,toQ=s=>{const [a,b='']=s.split('.');return BigInt(a)*U+BigInt(b.padEnd(6,'0'));},ceil=(a,b)=>(a+b-1n)/b;
  for(const width of ['1150','2250.000001','12000'])for(const step of ['','0.001','10','37']){
    const raw={...draftDefaults,widthMm:width,slope1Mm:'5000.123456',slope2Mm:'5830.952',stepMm:step,minMm:'5100'},s=withStandardSheets(calculateRectangularDraft(raw)),E=toQ(width),G=1150n*U,W=1100n*U,N=E<=G?1n:1n+ceil(E-G,W);
    assert.equal(s.schedule.length,Number(2n*N));near(s.metrics.grossAreaMm2,Number(2n*N*G*6000n*U)/1e12);
    for(const r of s.schedule){let L=toQ(r.faceId==='F1'?raw.slope1Mm:raw.slope2Mm);L=L<toQ(raw.minMm)?toQ(raw.minMm):L;if(step)L=ceil(L,toQ(step))*toQ(step);near(r.cutTarget.lengthMm,Number(L)/1e6);near(r.offcuts.find(o=>o.kind==='SOURCE_LENGTH').lengthMm,Number(6000n*U-L)/1e6);}independentLedger(s);
  }
});
test('unsupported material/shape/joints and failed original rules reject without partial snapshot',()=>{
  assert.throws(()=>withStandardSheets(rect(),{material:'METAL_TILE'}),/только для профлиста/);
  assert.throws(()=>withStandardSheets(connected({template:'S20',params:{L:'12000',W:'8000',r:'4000',h:'3000',c:'3000'}})),/два прямоугольных/);
  assert.throws(()=>withStandardSheets(connected({maxMm:'3000'},{mode:'AUTO'})),/цельные листы/);
  assert.throws(()=>withStandardSheets(rect({maxMm:'5100'})),/нарушений/);
  assert.throws(()=>withStandardSheets(withStandardSheets(rect())),/Повторная/);
});
test('survey allowance and source stock stay distinct; project v1/v2 JSON roundtrip preserves inputs',()=>{
  let survey=emptySurvey();survey.mode='SURVEY';survey.trimAllowanceMm='35';survey.trimEnd='UPPER';for(const face of Object.values(survey.faces)){face.commonDatum.start='EAVE_LINE';face.commonDatum.end='RIDGE_AXIS';face.observations.left.lengthMm='5000';face.observations.right.lengthMm='5201';}
  const raw={...draftDefaults,stepMm:'10'};survey=confirmSurveyTrim(raw,survey);const base=calculateSurveyDraft(raw,survey),s=withStandardSheets(base);assert.equal(s.schedule[0].requiredCover.lengthMm,5201);assert.equal(s.schedule[0].cutTarget.lengthMm,5240);assert.equal(s.schedule[0].offcuts[0].lengthMm,760);assert.equal(s.schedule[0].offcuts[1].lengthMm,39);independentLedger(s);
  for(const hasSurvey of [false,true]){const data={fields:{shape:'RECTANGLE',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19','supply-mode':'STANDARD_6000'},cover:{expanded:false,values:{}},sheetState:null,...(hasSurvey?{survey}:{})};const project=makeProject({id:'stock-test',name:'Stock test',data});assert.deepEqual(parseProjectArchive(serializeProjectArchive([project]))[0],project);}
});
