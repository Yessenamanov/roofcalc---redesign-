import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {RAW_LIMITS,RawBackupError,encodeRawValue,encodeRawEntry,serializeRawBackup,parseRawBackup,verifyRawReadback} from './project-raw-backup.mjs';
import {makeProject,parseProjectArchive,validateProject} from './project-data.mjs';

const source=()=>({dbName:'synthetic-raw-test',dbVersion:1,stores:[{name:'projects',keyPath:'id',autoIncrement:false,indexes:[]},{name:'meta',keyPath:'key',autoIncrement:false,indexes:[]}]});
const times=()=>({requestedAt:'2026-10-28T00:00:00.000Z',startedAt:'2026-10-28T00:00:00.001Z',completedAt:'2026-10-28T00:00:00.002Z'});
const snapshot=(projects=[],meta=[])=>({source:source(),times:times(),projects,meta});
const rejectCode=code=>e=>e instanceof RawBackupError&&e.code===code;
const rejects=(run,code)=>assert.rejects(run,rejectCode(code));
const throws=(run,code)=>assert.throws(run,rejectCode(code));
const canonical=value=>encodeRawValue(value,{maxDepth:44,maxNodes:RAW_LIMITS.fileNodes,maxBytes:RAW_LIMITS.fileBytes});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const project=()=>makeProject({id:'SYNTHETIC_1',name:'Тестовый объект',now:'2026-10-28T00:00:00.000Z',data:{fields:{shape:'CONNECTED',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19','supply-mode':'STANDARD_6000',width:'001.23'},cover:{expanded:false,values:{}},sheetState:null}});

// This comparator does not use the production codec or JSON.stringify.
function allFields(a,b){
  if(a===null||typeof a!=='object'){assert.ok(Object.is(a,b));return;}
  assert.equal(Array.isArray(a),Array.isArray(b));assert.equal(Object.getPrototypeOf(b),Object.getPrototypeOf(a));
  const ak=Reflect.ownKeys(a).sort(),bk=Reflect.ownKeys(b).sort();assert.deepEqual(ak,bk);
  for(const k of ak)allFields(Object.getOwnPropertyDescriptor(a,k).value,Object.getOwnPropertyDescriptor(b,k).value);
}

test('admitted primitives, unknown fields, UTF-16 and dangerous names survive independently compared round-trip',async()=>{
  const fields=JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":"inert"},"prototype":false}');
  fields.extra=[null,true,false,0,1.25,Number.MAX_VALUE,Number.MIN_VALUE,'', '\u0000\n"\\', 'е\u0301', '\ud800', '\udfff', '😀'];
  fields.missingNotNull={nullValue:null};fields.revision='broken';
  const before=structuredClone(fields),input=snapshot([{key:3,value:fields},{key:'3',value:{revision:0}},{key:[3,'x'],value:{schemaVersion:99}}],[{key:'lastId',value:{key:'lastId',value:'3'}}]);
  const result=await serializeRawBackup(input),parsed=await parseRawBackup(result.bytes);
  allFields(input.projects,parsed.snapshot.projects);allFields(input.meta,parsed.snapshot.meta);allFields(fields,before);
  assert.equal({}.polluted,undefined);assert.equal(Object.getPrototypeOf(parsed.snapshot.projects[0].value),Object.prototype);
  assert.equal(parsed.snapshot.projects[0].value.missingNotNull.absent,undefined);assert.ok(!Object.hasOwn(parsed.snapshot.projects[0].value.missingNotNull,'absent'));
  assert.equal(result.sha256,digest(result.bytes));assert.equal(result.envelope.manifest.entries.projects[1].diagnostics.id.present,false);
  const receipt=await verifyRawReadback(result.bytes,result);assert.equal(receipt.status,'RAW_BACKUP_VERIFIED_AT_SNAPSHOT');assert.equal(receipt.sourceIdentityStatus,'STOP_SOURCE_IDENTITY');
  assert.throws(()=>parseProjectArchive(result.text));
});

test('clean active receipt resolves the stored row; corrupt revision remains raw and fails current validator',async()=>{
  const good=project(),bad={...structuredClone(good),id:'SYNTHETIC_2',revision:0};
  assert.throws(()=>validateProject(bad));
  const input=snapshot([{key:good.id,value:good},{key:bad.id,value:bad}]);
  const result=await serializeRawBackup(input,{draft:{state:'CLEAN_MATCH',key:good.id,revision:1,localStamp:3}});
  assert.equal(result.envelope.draft.sha256,digest(encodeRawValue(good)));assert.equal(result.envelope.snapshot.projects[1].value.revision,0);
  await parseRawBackup(result.bytes);
  await rejects(()=>serializeRawBackup(input,{draft:{state:'CLEAN_MATCH',key:good.id,revision:2,localStamp:3}}),'STOP_CAS');
});

test('unknown future fields and absent revision are preserved without runtime normalization',async()=>{
  const future=project();future.data.fields['future-field']='UNSUPPORTED';delete future.revision;
  const result=await serializeRawBackup(snapshot([{key:future.id,value:future}]));
  assert.equal(result.envelope.manifest.entries.projects[0].diagnostics.revision.present,false);
  allFields(result.envelope.snapshot.projects[0].value,future);assert.throws(()=>validateProject(future));
});

test('silent JSON losses are rejected instead of conversion',()=>{
  for(const value of [undefined,NaN,Infinity,-Infinity,-0,1n,new Date(),new Map(),new Set(),new Uint8Array(2),new ArrayBuffer(2),/x/,new Number(2),Object.create(null)])throws(()=>encodeRawValue({field:value}),'STOP_TYPE');
  if(globalThis.Blob)throws(()=>encodeRawValue(new Blob(['x'])),'STOP_TYPE');
  for(const key of [null,false,{},new Date(),new Uint8Array(1),Infinity,-0])throws(()=>encodeRawEntry({key,value:0}),'STOP_TYPE');
});

test('getters and toJSON are never called; hidden, symbol and array extra properties are refused',()=>{
  let invoked=0;const getter={};Object.defineProperty(getter,'x',{enumerable:true,get(){invoked++;return 1;}});
  throws(()=>encodeRawValue(getter),'STOP_STRUCTURE');assert.equal(invoked,0);
  const toJSON={toJSON(){invoked++;return 'fake';}};throws(()=>encodeRawValue(toJSON),'STOP_TYPE');assert.equal(invoked,0);
  Object.defineProperty(Object.prototype,'toJSON',{configurable:true,value(){invoked++;return 'fake';}});
  try{assert.equal(encodeRawValue({x:1}),'{"x":1}');assert.equal(invoked,0);}finally{delete Object.prototype.toJSON;}
  for(const value of [Object.defineProperty({},'x',{value:1}),{[Symbol('x')]:1},Object.assign([1],{extra:2}),Array(2)])throws(()=>encodeRawValue(value),'STOP_STRUCTURE');
  const alias={x:1};throws(()=>encodeRawValue([alias,alias]),'STOP_STRUCTURE');const cycle={};cycle.self=cycle;throws(()=>encodeRawValue(cycle),'STOP_STRUCTURE');
});

test('string and container limits accept boundary and reject boundary plus one',()=>{
  assert.equal(JSON.parse(encodeRawValue('x'.repeat(RAW_LIMITS.stringUnits))).length,RAW_LIMITS.stringUnits);
  throws(()=>encodeRawValue('x'.repeat(RAW_LIMITS.stringUnits+1)),'STOP_LIMIT');
  const boundary=Array(RAW_LIMITS.container).fill(null);assert.equal(JSON.parse(encodeRawValue(boundary)).length,RAW_LIMITS.container);
  throws(()=>encodeRawValue([...boundary,null]),'STOP_LIMIT');
  const obj=Object.fromEntries(Array.from({length:RAW_LIMITS.container},(_,i)=>['f'+i,0]));encodeRawValue(obj);
  obj.extra=0;throws(()=>encodeRawValue(obj),'STOP_LIMIT');
  throws(()=>encodeRawValue({['x'.repeat(RAW_LIMITS.stringUnits+1)]:0}),'STOP_LIMIT');
});

test('depth, entry node and serialized byte limits distinguish boundary from plus one',()=>{
  let deep=null;for(let i=0;i<RAW_LIMITS.depth;i++)deep=[deep];encodeRawValue(deep);throws(()=>encodeRawValue([deep]),'STOP_LIMIT');
  const nodes={key:'K',value:[Array(9998).fill(null),Array(9997).fill(null)]};encodeRawEntry(nodes);nodes.value[1].push(null);throws(()=>encodeRawEntry(nodes),'STOP_LIMIT');
  const parts=['x'.repeat(RAW_LIMITS.stringUnits),'x'.repeat(RAW_LIMITS.stringUnits),'x'.repeat(RAW_LIMITS.stringUnits),''];
  const overhead=Buffer.byteLength('{"key":"K","value":["","","",""]}');
  parts[3]='x'.repeat(RAW_LIMITS.entryBytes-overhead-3*RAW_LIMITS.stringUnits);
  assert.equal(Buffer.byteLength(encodeRawEntry({key:'K',value:parts})),RAW_LIMITS.entryBytes);
  parts[3]+='x';throws(()=>encodeRawEntry({key:'K',value:parts}),'STOP_LIMIT');
  const budget={nodes:RAW_LIMITS.fileNodes-3,bytes:0};encodeRawEntry({key:'K',value:null},{budget});assert.equal(budget.nodes,RAW_LIMITS.fileNodes);throws(()=>encodeRawEntry({key:'L',value:null},{budget}),'STOP_LIMIT');
});

test('projects and meta counts, typed key order and uniqueness are enforced',async()=>{
  const rows=n=>Array.from({length:n},(_,i)=>({key:i,value:null}));
  await serializeRawBackup(snapshot(rows(200),rows(201)));
  await rejects(()=>serializeRawBackup(snapshot(rows(201))),'STOP_LIMIT');
  await rejects(()=>serializeRawBackup(snapshot([],rows(202))),'STOP_LIMIT');
  await rejects(()=>serializeRawBackup(snapshot([{key:'x',value:1},{key:'x',value:2}])),'STOP_STRUCTURE');
  await rejects(()=>serializeRawBackup(snapshot([{key:'x',value:1},{key:3,value:2}])),'STOP_STRUCTURE');
  await rejects(()=>serializeRawBackup(snapshot([{key:[1,'b'],value:1},{key:[1,'a'],value:2}])),'STOP_STRUCTURE');
});

test('file cap and lexical scanning reject oversized, deep and overlong input before parsing',async()=>{
  await rejects(()=>parseRawBackup(new Uint8Array(RAW_LIMITS.fileBytes+1)),'STOP_LIMIT');
  await rejects(()=>parseRawBackup('['.repeat(45)+'0'+']'.repeat(45)),'STOP_LIMIT');
  await rejects(()=>parseRawBackup('"'+'a'.repeat(RAW_LIMITS.stringUnits+1)+'"'),'STOP_LIMIT');
  await rejects(()=>parseRawBackup('"'+'\\u0061'.repeat(RAW_LIMITS.stringUnits+1)+'"'),'STOP_LIMIT');
});

test('duplicate keys, ambiguous numeric spelling, malformed and noncanonical JSON refuse silent collapse',async()=>{
  const file=await serializeRawBackup(snapshot());
  for(const text of [file.text.replace('"version":1','"version":1,"version":1'),file.text.replace('"version":1','"version":1.0'),file.text+' ',file.text.slice(0,-1),'{',file.text.replace('"version":1','"version":99')])await assert.rejects(()=>parseRawBackup(text));
  await assert.rejects(()=>parseRawBackup(new Uint8Array([0xff,0xfe])));
  await assert.rejects(()=>parseRawBackup(new Uint8Array([0xef,0xbb,0xbf,...file.bytes])));
});

test('manifest hashes, counts, diagnostics and source descriptors are independently checked',async()=>{
  const file=await serializeRawBackup(snapshot([{key:1,value:{revision:0}}]));
  for(const mutate of [e=>e.manifest.payloadSha256='0'.repeat(64),e=>e.manifest.entries.projects[0].valueSha256='0'.repeat(64),e=>e.manifest.entries.projects[0].byteLength++,e=>e.manifest.counts.projects++,e=>e.manifest.entries.projects[0].diagnostics.revision.value=1,e=>e.manifest.source.stores[0].autoIncrement=true,e=>e.manifest.source.extra=1,e=>e.snapshot.projects[0].value.extra=true]){
    const broken=structuredClone(file.envelope);mutate(broken);await assert.rejects(()=>parseRawBackup(canonical(broken)));
  }
});

test('wrong, truncated and expired readback files never receive a verified receipt',async()=>{
  const file=await serializeRawBackup(snapshot([{key:'x',value:{x:1}}]));
  await rejects(()=>verifyRawReadback(file.bytes.slice(0,-1),file),'STOP_FILE');
  const changed=file.bytes.slice();changed[changed.length-2]^=1;await rejects(()=>verifyRawReadback(changed,file),'STOP_FILE');
  await rejects(()=>verifyRawReadback(file.bytes,null),'STOP_FILE');
  const altered={...file,snapshot:structuredClone(file.snapshot)};altered.snapshot.projects[0].value.x=2;await rejects(()=>verifyRawReadback(file.bytes,altered),'STOP_INCOMPLETE');
});

test('caller mutation after serialization begins cannot change the held snapshot',async()=>{
  const input=snapshot([{key:'x',value:{revision:0,unknown:'before'}}]);
  const wait=serializeRawBackup(input);input.projects[0].value.unknown='after';const file=await wait;
  assert.equal(file.envelope.snapshot.projects[0].value.unknown,'before');assert.equal(file.snapshot.projects[0].value.unknown,'before');
});
