import test from 'node:test';
import assert from 'node:assert/strict';
import {PROJECT_FIELD_IDS,PROJECT_LIMITS,makeProject,validateProjectData,validateProject,parseProjectArchive,serializeProjectArchive} from './project-data.mjs';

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
  assert.throws(()=>parseProjectArchive(JSON.stringify({...archive,projects:[{...p,schemaVersion:2}]})),{code:'UNSUPPORTED_SCHEMA'});
  for(const key of ['orderExportAllowed','VERIFIED_LAYOUT','token','payment','html','snapshot']){
    assert.throws(()=>validateProject({...p,[key]:false}));assert.throws(()=>validateProjectData({...data(),fields:{...data().fields,[key]:'true'}}));
  }
  assert.throws(()=>parseProjectArchive('{"format":"roofcalc-projects","version":1,"projects":[],"__proto__":{"x":1}}'));
  assert.throws(()=>validateProjectData({...data(),fields:Object.assign(Object.create({evil:'x'}),data().fields)}));
  let invoked=false;const accessor=data();Object.defineProperty(accessor.fields,'trap-top',{enumerable:true,get(){invoked=true;return '2';}});assert.throws(()=>validateProjectData(accessor));assert.equal(invoked,false);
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
