import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stockLengthMessage,stockSnapshotLengthFailure,stockEdgeWarnings,sheetNoun} from './standard-sheet-ui.mjs';
import {calculateRectangularDraft,draftDefaults} from './rectangular-draft.mjs';
import {calculateCoverLayout} from './cover-layout.mjs';
import {connectedDefaults} from './connected-roof-draft.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {calculateSurveyDraft,emptySurvey,confirmSurveyTrim} from './survey-draft.mjs';
import {withStandardSheets} from './standard-sheet-draft.mjs';

test('sheet count copy agrees in purchase, face and print labels, including teen exceptions',()=>{
 for(const [count,noun,source]of [[1,'лист','исходный лист'],[2,'листа','исходных листа'],[4,'листа','исходных листа'],[11,'листов','исходных листов'],[22,'листа','исходных листа'],[0,'листов','исходных листов'],[12,'листов','исходных листов'],[14,'листов','исходных листов'],[21,'лист','исходный лист'],[101,'лист','исходный лист'],[111,'листов','исходных листов'],[112,'листов','исходных листов']]){
  assert.equal(sheetNoun(count),noun,String(count));assert.equal(sheetNoun(count,true),source,String(count));
 }
 assert.notEqual(sheetNoun(11),'лист');assert.notEqual(sheetNoun(22),'листов');assert.notEqual(sheetNoun(4,true),'исходных листов');
});
test('S19 full stock snapshot remains byte-equivalent to accepted Stage15',async()=>{
 const old=JSON.parse(await readFile(new URL('../verification/stage15/s19-grid10-expected.json',import.meta.url),'utf8')).snapshot;
 const s=withStandardSheets(calculateCoverLayout(old.calculationInput));
 assert.deepEqual(s,old);assert.equal(JSON.stringify(s),JSON.stringify(old));
});
test('fixed stock limit and stricter explicit maximum are distinguished without changing lengths',()=>{
 for(const [slope,min,max,step,selected]of [['5980','','','10',5980],['5980','6015','','10',6020],['5830.952','','5800','10',5840],['5830.952','','5800,0','10',5840],['5000','6100','6200','10',6100]]){
  const s=calculateRectangularDraft({...draftDefaults,slope1Mm:slope,minMm:min,maxMm:max,stepMm:step});assert.equal(s.schedule[0].lengthMm,selected);
  const message=stockSnapshotLengthFailure(s);if(selected>6000)assert.match(message,/6000 мм: превышение/);else if(max)assert.match(message,/максимум 5.?800 мм: превышение на 40 мм/);else assert.equal(message,null);
 }
});
test('survey 5960 + explicit 35 + grid10 selects 6000; 5980 selects 6020 and is rejected',()=>{
 for(const [cover,selected]of [['5960',6000],['5980',6020]]){
  const raw={...draftDefaults,stepMm:'10'},survey=emptySurvey();survey.mode='SURVEY';survey.trimAllowanceMm='35';survey.trimEnd='UPPER';
  for(const face of Object.values(survey.faces)){face.commonDatum.start='EAVE_LINE';face.commonDatum.end='RIDGE_AXIS';face.observations.left.lengthMm=cover;face.observations.right.lengthMm=cover;}
  const s=calculateSurveyDraft(raw,confirmSurveyTrim(raw,survey));assert.equal(s.schedule[0].lengthMm,selected);
  if(selected===6000){assert.equal(stockSnapshotLengthFailure(s),null);assert.equal(withStandardSheets(s).schedule[0].cutTarget.lengthMm,6000);}else{assert.match(stockSnapshotLengthFailure(s),/превышение на 20 мм/);assert.throws(()=>withStandardSheets(s));}
 }
});
test('connected rejected whole row exposes existing choice as error evidence; legacy message stays unchanged',()=>{
 const roof={...connectedDefaults,params:{L:'12000',W:'9000',r:'4000',h:'3000'},stepMm:'10',maxMm:'5800'};
 assert.throws(()=>calculateCoverLayout({roof,boundary:boundaryFromEave(roof,'0','0'),material:'PROFILED_SHEET',metalProfile:null,rows:{mode:'WHOLE',endLapMm:'',maxParts:'8',metalJoint:'UNKNOWN'}}),e=>{
  assert.match(e.message,/среди проверенных кандидатов/);assert.equal(e.lengthFailure.selectedLengthMm,5840);assert.equal(e.lengthFailure.maxLengthMm,5800);assert.match(stockLengthMessage(e.lengthFailure),/40 мм/);return true;
 });
});
test('survey explicit maximum exposes exact chosen length without reducing allowance',()=>{
 const raw={...draftDefaults,stepMm:'10',maxMm:'5990,0'},survey=emptySurvey();survey.mode='SURVEY';survey.trimAllowanceMm='35';survey.trimEnd='UPPER';
 for(const face of Object.values(survey.faces)){face.commonDatum.start='EAVE_LINE';face.commonDatum.end='RIDGE_AXIS';face.observations.left.lengthMm='5960';face.observations.right.lengthMm='5960';}
 assert.throws(()=>calculateSurveyDraft(raw,confirmSurveyTrim(raw,survey)),e=>{assert.equal(e.lengthFailure.selectedLengthMm,6000);assert.match(stockLengthMessage(e.lengthFailure),/превышение на 10 мм/);return true;});
});
test('edge coverage risk follows existing screen precision, preserving exact counts and physical data',()=>{
 for(const [width,perFace,warnings]of [['1150',1,0],['1150.000001',2,2],['2250',2,0],['2250.000001',3,2],['2251',3,0],['12000',11,0]]){
  const base=calculateRectangularDraft({...draftDefaults,widthMm:width}),s=withStandardSheets(base),before=JSON.stringify(s),risk=stockEdgeWarnings(s);
  assert.equal(s.schedule.filter(r=>r.faceId==='F1').length,perFace,width);assert.equal(risk.length,warnings,width);
  assert.equal(JSON.stringify(s),before);assert.equal(s.orderExportAllowed,false);
  for(const d of risk){assert.equal(d.sheetId,s.schedule.find(r=>r.id===d.sheetId).id);assert.match(d.message,/50,000001 мм/);assert.match(d.message,/0,000001 мм/);assert.match(d.message,/крепления и монтажа.*не подтверждена/);}
  assert.deepEqual(stockEdgeWarnings(base),[],'CUT_TO_SIZE stays untouched');
 }
});
test('edge warning is about loss in 0.1mm display, not a factory width or floating-point epsilon',()=>{
 for(const [width,expected]of [['1150.001',2],['1150.049999',2],['1150.1',0]]){
  const s=withStandardSheets(calculateRectangularDraft({...draftDefaults,widthMm:width}));assert.equal(stockEdgeWarnings(s).length,expected,width);
 }
});
