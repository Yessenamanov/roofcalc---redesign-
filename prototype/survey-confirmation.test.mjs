import test from 'node:test';
import assert from 'node:assert/strict';
import {emptySurvey,calculateSurveyDraft,confirmSurveyTrim} from './survey-draft.mjs';
import {draftDefaults} from './rectangular-draft.mjs';
import {makeProject,serializeProjectArchive,parseProjectArchive,validateSurvey} from './project-data.mjs';

function fixture(profile='CUSTOM'){
  const raw={...draftDefaults,profile},survey=emptySurvey();survey.mode='SURVEY';survey.trimAllowanceMm='35';survey.trimEnd='UPPER';
  for(const f of Object.values(survey.faces)){f.commonDatum.start='EAVE_LINE';f.commonDatum.end='RIDGE_AXIS';f.observations.left.lengthMm='5200';f.observations.right.lengthMm='5200';}
  return {raw,survey};
}

test('Main P1: an unbound CUSTOM trim approval must not authorize MP20',()=>{
  const survey=emptySurvey();survey.mode='SURVEY';survey.trimAllowanceMm='35';survey.trimEnd='UPPER';survey.trimConfirmed=true;
  for(const face of Object.values(survey.faces)){
    face.commonDatum.start='EAVE_LINE';face.commonDatum.end='RIDGE_AXIS';
    face.observations.left.lengthMm='5200';face.observations.right.lengthMm='5200';
  }
  assert.throws(()=>calculateSurveyDraft({...draftDefaults,profile:'MP20'},survey),/подтверд|профил/i);
});

for(const from of ['CUSTOM','MP20'])test(from+' confirmation is not transferable; reconfirmation succeeds',()=>{
  const {raw,survey}=fixture(from),confirmed=confirmSurveyTrim(raw,survey),before=JSON.stringify(confirmed);
  const accepted=calculateSurveyDraft(raw,confirmed);assert.equal(accepted.faces[0].lengthMm,5235);assert.equal(accepted.orderExportAllowed,false);
  const changed={...raw,profile:from==='CUSTOM'?'MP20':'CUSTOM'};
  assert.throws(()=>calculateSurveyDraft(changed,confirmed),/Повторно проверьте/);
  assert.equal(calculateSurveyDraft(changed,confirmSurveyTrim(changed,confirmed)).faces[0].lengthMm,5235);
  assert.equal(JSON.stringify(confirmed),before);
});
test('all applicable custom parameters, material, trim end and allowance invalidate old assertion',()=>{
  const {raw,survey}=fixture(),confirmed=confirmSurveyTrim(raw,survey);
  for(const [key,value]of Object.entries({grossWidthMm:'1200',workingWidthMm:'1050',minMm:'500',maxMm:'8000',stepMm:'10'})){
    const changed={...raw,[key]:value};assert.throws(()=>calculateSurveyDraft(changed,confirmed),/Повторно проверьте/,key);
    assert.equal(calculateSurveyDraft(changed,confirmSurveyTrim(changed,confirmed)).orderExportAllowed,false);
  }
  assert.throws(()=>calculateSurveyDraft(raw,confirmed,{material:'METAL_TILE'}),/только для профлиста/);
  assert.throws(()=>calculateSurveyDraft(raw,{...confirmed,trimAllowanceMm:'36'}),/Повторно проверьте/);
  assert.throws(()=>calculateSurveyDraft(raw,{...confirmed,trimEnd:'LOWER'}),/Нижняя подрезка/);
  assert.throws(()=>calculateSurveyDraft(raw,{...confirmed,trimConfirmed:false}),/подтвердите/);
});
test('v1/v2 project JSON preserves raw data and CAS metadata; stale binding remains rejected',()=>{
  const {raw,survey}=fixture(),confirmed=confirmSurveyTrim(raw,survey);
  const data={fields:{shape:'RECTANGLE',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19'},cover:{expanded:false,values:{}},sheetState:null};
  const old=makeProject({id:'v1',name:'старый',data}),unbound=makeProject({id:'unbound',name:'обмер',data:{...data,survey:{...survey,trimConfirmed:true}}}),bound=makeProject({id:'bound',name:'привязанный',data:{...data,survey:confirmed}});
  const restored=parseProjectArchive(serializeProjectArchive([old,unbound,bound]));assert.deepEqual(restored,[old,unbound,bound]);
  assert.throws(()=>calculateSurveyDraft(raw,restored[1].data.survey),/Повторно проверьте/);
  assert.throws(()=>calculateSurveyDraft({...raw,profile:'MP20'},restored[2].data.survey),/Повторно проверьте/);
  assert.equal(calculateSurveyDraft(raw,restored[2].data.survey).orderExportAllowed,false);
  assert.deepEqual(validateSurvey(confirmed),confirmed);
  assert.throws(()=>validateSurvey({...confirmed,trimProfileKey:{profile:'CUSTOM'}}));
});
