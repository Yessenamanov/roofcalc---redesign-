import test from 'node:test';
import assert from 'node:assert/strict';
import {PROJECT_FIELD_IDS,PROJECT_LIMITS,makeProject,validateProjectData,validateProject,validateSurvey,parseProjectArchive,serializeProjectArchive} from './project-data.mjs';

const data=()=>({fields:{shape:'CONNECTED',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19','connected-L':'12000','metal-forbidden':'[720,800)\nwrong interval'},cover:{expanded:true,values:{F1:{eaveMm:'',ridgeMm:'bad'},F4:{eaveMm:'-3.2',ridgeMm:'0'}}},sheetState:{shape:'CONNECTED',mode:'CUSTOM'}});
const project=()=>makeProject({id:'source-object',name:'Объект <script> без исполнения',data:data(),now:'2026-10-24T00:00:00.000Z'});
test('archive round trip preserves original raw drafts, Unicode, individual boundaries and schema metadata',()=>{
  const p=project(),serialized=serializeProjectArchive([p]);assert.deepEqual(parseProjectArchive(serialized),[p]);
  const future=data();future.fields.family='FUTURE_FAMILY';future.fields.material='UNSUPPORTED';future.fields['connected-L']='';assert.deepEqual(validateProjectData(future),future);
});
test('schema helpers copy inputs and contain exactly editable IDs',()=>{
  const source=data(),validated=validateProjectData(source);source.cover.values.F1.eaveMm='changed';assert.equal(validated.cover.values.F1.eaveMm,'');
  assert.ok(PROJECT_FIELD_IDS.includes('metal-forbidden'));assert.ok(PROJECT_FIELD_IDS.includes('connected-c'));assert.ok(!PROJECT_FIELD_IDS.includes('cover-F1-eaveMm'));
});
test('metal preset is raw user choice, including unknown or contradictory saved values',()=>{
  const choices=['GL_CLASSIC','GL_MODERN','GL_KAMEA','GL_KVINTA_PLUS','GL_QUADRO_PROFI','COUNTRY','CUSTOM','UNKNOWN_FAMILY'];
  const rows=choices.map(id=>{
    const raw=data();
    Object.assign(raw.fields,{material:'METAL_TILE',family:'S20','metal-preset':id,'metal-grossWidthMm':'001180','metal-modulePhaseMm':''});
    return makeProject({id,name:id,data:raw});
  });
  assert.deepEqual(parseProjectArchive(serializeProjectArchive(rows)),rows);
  assert.ok(rows.every(row=>row.schemaVersion===1));
  assert.ok(!Object.hasOwn(validateProject(project()).data.fields,'metal-preset'));
});
test('blank and whitespace object names round trip as unfinished user drafts',()=>{
  for(const name of ['', '   ']){const p={...project(),name};assert.deepEqual(parseProjectArchive(serializeProjectArchive([p])),[p]);}
});
test('one archive carries the maximum legal library including near-limit escaped records',()=>{
  const encoder=new TextEncoder(),raw=data();raw.fields.width='\u0000'.repeat(PROJECT_LIMITS.valueBytes);raw.fields.slope1='';
  const seed=makeProject({id:'p-000',name:'"\\'.repeat(100),data:raw,now:'2026-10-24T00:00:00.000Z'});
  // Size is measured as JSON, so escaping is included in each record's 128 KiB bound.
  const room=PROJECT_LIMITS.projectBytes-encoder.encode(JSON.stringify(seed)).byteLength-32;
  seed.data.fields.slope1='"'.repeat(Math.floor(room/2));
  const bytes=encoder.encode(JSON.stringify(validateProject(seed))).byteLength;
  assert.ok(bytes>=PROJECT_LIMITS.projectBytes-34);assert.ok(bytes<=PROJECT_LIMITS.projectBytes);
  const projects=Array.from({length:PROJECT_LIMITS.projects},(_,i)=>({...seed,id:'p-'+String(i).padStart(3,'0')}));
  const source=serializeProjectArchive(projects);assert.ok(encoder.encode(source).byteLength<PROJECT_LIMITS.archiveBytes);
  const restored=parseProjectArchive(source);assert.equal(restored.length,200);assert.equal(restored[199].id,'p-199');
  assert.equal(restored[199].data.fields.width,seed.data.fields.width);assert.equal(restored[199].data.fields.slope1,seed.data.fields.slope1);
});
test('import rejects unknown versions and forbidden approval/runtime/credential fields',()=>{
  const p=project(),archive={format:'roofcalc-projects',version:1,projects:[p]};
  assert.throws(()=>parseProjectArchive(JSON.stringify({...archive,version:2})),{code:'UNSUPPORTED_ARCHIVE'});
  assert.throws(()=>parseProjectArchive(JSON.stringify({...archive,projects:[{...p,schemaVersion:99}]})),{code:'UNSUPPORTED_SCHEMA'});
  for(const key of ['orderExportAllowed','VERIFIED_LAYOUT','token','payment','html','snapshot']){
    assert.throws(()=>validateProject({...p,[key]:false}));assert.throws(()=>validateProjectData({...data(),fields:{...data().fields,[key]:'true'}}));
  }
  assert.throws(()=>parseProjectArchive('{"format":"roofcalc-projects","version":1,"projects":[],"__proto__":{"x":1}}'));
  assert.throws(()=>validateProjectData({...data(),fields:Object.assign(Object.create({evil:'x'}),data().fields)}));
  let invoked=false;const accessor=data();Object.defineProperty(accessor.fields,'trap-top',{enumerable:true,get(){invoked=true;return '2';}});assert.throws(()=>validateProjectData(accessor));assert.equal(invoked,false);
});
export function surveyFixture(){
  const datum=()=>({start:'UNKNOWN',end:'UNKNOWN',includedEaveMm:'',includedRidgeMm:''});
  const face=()=>({datumMode:'COMMON',commonDatum:datum(),observations:{left:{lengthMm:'',datum:datum()},right:{lengthMm:'',datum:datum()},interior:{lengthMm:'',positionMm:'',datum:datum()}}});
  return {version:1,mode:'SURVEY',trimAllowanceMm:'',trimEnd:'UNKNOWN',trimConfirmed:false,faces:{F1:face(),F2:face()}};
}
test('v1 remains v1 without manufactured observations; mixed archive preserves all metadata and raw survey',()=>{
  const old=project();assert.equal(old.schemaVersion,1);assert.equal(Object.hasOwn(old.data,'survey'),false);
  const survey=surveyFixture();survey.faces.F1.observations.left.lengthMm='5000,125';survey.faces.F1.observations.right.lengthMm='not yet measured';survey.faces.F1.observations.interior={lengthMm:'5300',positionMm:'4242.25',datum:{start:'COVER_EDGE',end:'COVER_EDGE',includedEaveMm:'70',includedRidgeMm:'50'}};
  survey.faces.F2.commonDatum={start:'EAVE_LINE',end:'RIDGE_AXIS',includedEaveMm:'',includedRidgeMm:''};
  const current=makeProject({id:'survey-object',name:'Новый обмер',data:{...data(),survey},now:old.createdAt});
  assert.equal(current.schemaVersion,2);assert.deepEqual(current.data.survey,survey);assert.deepEqual(parseProjectArchive(serializeProjectArchive([old,current])),[old,current]);
  survey.faces.F1.observations.left.lengthMm='mutated';assert.equal(current.data.survey.faces.F1.observations.left.lengthMm,'5000,125');
  assert.throws(()=>validateProject({...current,schemaVersion:1}),{code:'UNSUPPORTED_SCHEMA'});
  assert.throws(()=>validateProject({...old,schemaVersion:2}),{code:'UNSUPPORTED_SCHEMA'});
});
test('survey DTO rejects unknown versions, extra execution fields, missing observations and malicious accessors',()=>{
  assert.throws(()=>validateSurvey({...surveyFixture(),version:3}),{code:'UNSUPPORTED_SURVEY'});
  for(const change of [s=>s.snapshot={},s=>s.faces.F1.observations.left.orderExportAllowed=true,s=>delete s.faces.F2.observations.right,s=>s.faces.F1.commonDatum.start='OTHER',s=>s.faces.F1.observations.interior.positionMm=123]){
    const s=surveyFixture();change(s);assert.throws(()=>validateSurvey(s));
  }
  let invoked=false;const s=surveyFixture();Object.defineProperty(s.faces.F1.observations.left,'lengthMm',{enumerable:true,get(){invoked=true;return '1';}});assert.throws(()=>validateSurvey(s));assert.equal(invoked,false);
});
test('import rejects damaged JSON, duplicate IDs, non-strings, malformed metadata and unknown nested fields',()=>{
  assert.throws(()=>parseProjectArchive('{not json'),{code:'INVALID_JSON'});assert.throws(()=>serializeProjectArchive([project(),project()]));
  assert.throws(()=>validateProjectData({...data(),fields:{...data().fields,width:5}}));assert.throws(()=>validateProject({...project(),revision:0}));
  assert.throws(()=>validateProject({...project(),createdAt:'yesterday'}));assert.throws(()=>validateProject({...project(),name:'\u0000bad'}));
  assert.throws(()=>validateProjectData({...data(),cover:{expanded:true,values:{F5:{eaveMm:'0',ridgeMm:'0'}}}}));
  assert.throws(()=>validateProjectData({...data(),sheetState:{shape:'CONNECTED',mode:'CUSTOM',orderExportAllowed:true}}));
});
test('size limits count UTF-8 bytes before JSON parsing and prevent oversized field/project/archive input',()=>{
  assert.throws(()=>parseProjectArchive(' '.repeat(PROJECT_LIMITS.archiveBytes+1)),{code:'TOO_LARGE'});
  assert.throws(()=>validateProjectData({...data(),fields:{...data().fields,width:'я'.repeat(PROJECT_LIMITS.valueBytes/2+1)}}));
  const huge=data();for(const id of PROJECT_FIELD_IDS)huge.fields[id]='x'.repeat(PROJECT_LIMITS.valueBytes);assert.throws(()=>validateProjectData(huge),{code:'TOO_LARGE'});
  assert.throws(()=>serializeProjectArchive(Array.from({length:201},(_,i)=>({...project(),id:'p'+i}))),{code:'TOO_LARGE'});
});
