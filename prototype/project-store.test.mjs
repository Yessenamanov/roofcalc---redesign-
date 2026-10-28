// This runner uses the browser's real IndexedDB in an isolated, disposable database.
// Invoke runProjectStoreChecks() through the local browser test harness.
import {openProjectStore,ProjectConflictError} from './project-store.mjs';
import {makeProject,parseProjectArchive,serializeProjectArchive} from './project-data.mjs';
const same=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Unexpected persisted value');};
const check=(value,message)=>{if(!value)throw Error(message);};
async function rejects(run,code){try{await run();}catch(error){if(code)check(error.code===code,'Unexpected error code '+error.code);return error;}throw Error('Expected rejection');}
const input=()=>({fields:{shape:'CONNECTED',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19',width:'', 'connected-L':'12000'},cover:{expanded:true,values:{F1:{eaveMm:'invalid draft',ridgeMm:''}}},sheetState:null});
function rawSurvey(){
  const datum=()=>({start:'UNKNOWN',end:'UNKNOWN',includedEaveMm:'',includedRidgeMm:''});
  const face=()=>({datumMode:'COMMON',commonDatum:datum(),observations:{left:{lengthMm:'5000',datum:datum()},right:{lengthMm:'5200',datum:datum()},interior:{lengthMm:'5300',positionMm:'4250',datum:datum()}}});
  return {version:1,mode:'SURVEY',trimAllowanceMm:'',trimEnd:'UNKNOWN',trimConfirmed:false,faces:{F1:face(),F2:face()}};
}
export async function runSurveyStoreChecks({indexedDB=globalThis.indexedDB,legacyStoreModuleUrl=null}={}){
  const name='roofcalc-survey-storage-test-'+crypto.randomUUID(),results=[];let first,second,legacy;
  const report=name=>results.push({name,passed:true});
  try{
    first=await openProjectStore({indexedDB,name});second=await openProjectStore({indexedDB,name});
    const old=await first.create({name:'Старый объект',data:input()});check(old.schemaVersion===1,'Manual project upgraded implicitly');
    const untouched=await first.create({name:'Старый объект без изменений',data:input()});same(await first.get(untouched.id),untouched);check((await first.exportLegacyProjects()).length===0,'Backup created without an upgrade');
    const updated=await first.save({...old,schemaVersion:2,data:{...old.data,survey:rawSurvey()}});
    check(updated.id===old.id&&updated.createdAt===old.createdAt&&updated.revision===old.revision+1,'Upgrade changed identity or revision semantics');
    same((await first.exportLegacyProjects()),[old]);same((await second.get(updated.id)).data.survey,rawSurvey());report('v1 to v2 preserves identity, exact raw observations and atomically backs up original v1');
    await rejects(()=>second.save({...old,schemaVersion:2,data:{...old.data,survey:rawSurvey()}}),'CONFLICT');same(await first.get(updated.id),updated);same(await first.exportLegacyProjects(),[old]);report('stale upgrade cannot overwrite survey or pre-upgrade backup');
    const edited=structuredClone(updated);edited.data.survey.faces.F2.observations.left.lengthMm='incomplete draft';const next=await first.save(edited);same(await first.exportLegacyProjects(),[old]);
    const backToManual=await first.save({...next,schemaVersion:1,data:input()});const secondUpgrade=await first.save({...backToManual,schemaVersion:2,data:{...input(),survey:rawSurvey()}});
    same(await first.exportLegacyProjects(),[old]);report('editing, switching to legacy manual and reentering survey retain the first recoverable v1 record');
    const archive=parseProjectArchive(serializeProjectArchive(await first.exportProjects()));same(archive.find(p=>p.id===untouched.id),untouched);same(archive.find(p=>p.id===old.id),secondUpgrade);
    const copies=await first.importProjects(archive);for(const source of archive)same(copies.find(p=>p.name===source.name).data,source.data);check(copies.every(p=>!archive.some(s=>s.id===p.id)),'Import reused live identity');report('one complete readonly backup mixes v1 and v2; repeated imports retain raw data under fresh IDs');
    if(legacyStoreModuleUrl){
      legacy=await(await import(legacyStoreModuleUrl)).openProjectStore({indexedDB,name});
      check((await legacy.list()).find(p=>p.id===old.id).readable===false,'Old application accepted new schema');same(await legacy.get(untouched.id),untouched);
      await rejects(()=>legacy.get(old.id),'UNSUPPORTED_SCHEMA');await rejects(()=>legacy.save(old),'UNSUPPORTED_SCHEMA');await rejects(()=>legacy.remove(old.id,secondUpgrade.revision),'UNSUPPORTED_SCHEMA');await rejects(()=>legacy.exportProjects(),'UNSUPPORTED_SCHEMA');
      same(await first.get(old.id),secondUpgrade);same(await first.exportLegacyProjects(),[old]);report('actual previous store lists v2 unreadable and refuses open/save/delete/backup without changing it; v1 stays readable');
    }
    first.close();first=null;second.close();second=null;first=await openProjectStore({indexedDB,name});same(await first.get(old.id),secondUpgrade);same(await first.exportLegacyProjects(),[old]);report('close/reopen retains new survey and original rollback backup');
    await first.remove(old.id,secondUpgrade.revision);check((await first.exportLegacyProjects()).length===0,'Explicit deletion left an orphaned private backup');report('explicit object deletion also removes its private pre-upgrade backup');
    return results;
  }finally{
    first?.close();second?.close();legacy?.close();
    await new Promise((resolve,reject)=>{const request=indexedDB.deleteDatabase(name);request.onsuccess=resolve;request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('Survey test cleanup blocked'));});
  }
}
export async function runProjectStoreChecks({indexedDB=globalThis.indexedDB}={}){
  const name='roofcalc-storage-test-'+crypto.randomUUID(),results=[];let first,second;
  const report=(name,detail)=>results.push({name,passed:true,...detail});
  const deleteDatabase=()=>new Promise((resolve,reject)=>{const request=indexedDB.deleteDatabase(name);request.onsuccess=resolve;request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('Test database cleanup blocked'));});
  try{
    first=await openProjectStore({indexedDB,name});second=await openProjectStore({indexedDB,name});
    const created=await first.create({name:'Объект А',data:input()});same((await second.get(created.id)).data,input());check(await first.getLastId()===created.id,'Last project missing');report('create/read raw draft');
    const right=await second.get(created.id),left=await first.save({...created,data:{...input(),fields:{...input().fields,width:'14300'}}});
    const stale=await rejects(()=>second.save({...right,name:'Stale'}),'CONFLICT');check(stale instanceof ProjectConflictError,'Wrong conflict type');same(await second.get(created.id),left);report('two windows CAS prevents silent overwrite');
    await rejects(()=>second.remove(created.id,right.revision),'CONFLICT');same(await first.get(created.id),left);report('stale delete preserves current project');
    const concurrent=await Promise.allSettled([first.save({...left,name:'Window 1'}),second.save({...left,name:'Window 2'})]);
    check(concurrent.filter(r=>r.status==='fulfilled').length===1,'Concurrent writes both succeeded');check(concurrent.find(r=>r.status==='rejected').reason.code==='CONFLICT','Concurrent write did not conflict');report('concurrent transactions permit one revision winner');
    const current=await first.get(created.id),imports=await first.importProjects([current]);check(imports[0].id!==current.id,'Import overwrote ID');
    const again=await first.importProjects([current]);check(again[0].id!==imports[0].id,'Repeated import overwrote ID');same((await first.get(current.id)),current);same(imports[0].data,current.data);report('repeated import creates independent copies');
    const blank=await first.create({name:'',data:input()});check((await second.get(blank.id)).name==='','Blank name was not persisted');await first.remove(blank.id,blank.revision);report('blank-name draft can be saved and restored');
    const backup=await first.exportProjects();same(backup.map(p=>p.id).sort(),[current.id,imports[0].id,again[0].id].sort());report('backup reads complete project records in one readonly snapshot');
    const before=await first.list();await rejects(()=>first.importProjects([{...current,schemaVersion:99}]),'UNSUPPORTED_SCHEMA');same(await first.list(),before);
    await rejects(()=>Promise.resolve(parseProjectArchive(JSON.stringify({format:'roofcalc-projects',version:99,projects:[]}))),'UNSUPPORTED_ARCHIVE');same(await first.list(),before);report('unsupported import leaves database untouched');
    // A deterministic identifier collision aborts a transaction after its first add.
    const previousLast=await first.getLastId(),originalRandom=Object.getOwnPropertyDescriptor(crypto,'randomUUID');
    try{Object.defineProperty(crypto,'randomUUID',{configurable:true,value:()=> 'test-collision-id'});
      await rejects(()=>first.importProjects([current,{...current,id:'another-source-id'}]),'STORAGE_ERROR');
    }finally{if(originalRandom)Object.defineProperty(crypto,'randomUUID',originalRandom);else delete crypto.randomUUID;}
    same(await first.list(),before);check(await first.getLastId()===previousLast,'Aborted import changed last project');report('aborted multi-object write rolls back rows and metadata');
    await first.setLastId(imports[0].id);
    const snapshotRead=first.exportProjects(),deletion=second.remove(imports[0].id,imports[0].revision);
    const [snapshot]=await Promise.all([snapshotRead,deletion]);same(snapshot.find(p=>p.id===imports[0].id),imports[0]);check(!(await first.exportProjects()).some(p=>p.id===imports[0].id),'Snapshot after deletion included deleted project');report('backup snapshot remains complete during concurrent deletion');
    check(await first.getLastId()===null,'Deleted project remained last');check(await first.get(imports[0].id)===null,'Delete failed');report('delete and last project metadata commit together');
    // Add a future project through raw IndexedDB to simulate a later app writing data.
    const raw=await new Promise((resolve,reject)=>{const request=indexedDB.open(name);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    const future={...makeProject({id:'future-object',name:'Future object',data:input()}),schemaVersion:99};
    await new Promise((resolve,reject)=>{const tx=raw.transaction('projects','readwrite');tx.objectStore('projects').add(future);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});raw.close();
    check((await first.list()).find(p=>p.id===future.id).readable===false,'Future project not diagnosed');await rejects(()=>first.get(future.id),'UNSUPPORTED_SCHEMA');await rejects(()=>first.remove(future.id,1),'UNSUPPORTED_SCHEMA');
    const beforeRefusal=await first.list();await rejects(()=>first.exportProjects(),'UNSUPPORTED_SCHEMA');same(await first.list(),beforeRefusal);report('future schema refuses complete backup and preserves all records');
    first.close();first=null;second.close();second=null;first=await openProjectStore({indexedDB,name});same(await first.get(current.id),current);report('close/reopen preserves committed input and revision');
    return results;
  }finally{first?.close();second?.close();await deleteDatabase();}
}
// D1-RAW checks retain their isolated synthetic databases for evidence; no
// deleteDatabase/clear operation is part of the raw-backup path or this runner.
export async function runRawSnapshotStoreChecks({indexedDB=globalThis.indexedDB}={}){
  const results=[],connections=[],report=name=>results.push({name,passed:true});
  const nativeOpen=(name,upgrade)=>new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,1);request.onupgradeneeded=()=>upgrade?.(request.result,request.transaction);
    request.onsuccess=()=>{connections.push(request.result);resolve(request.result);};request.onerror=()=>reject(request.error);
  });
  const write=(db,run)=>new Promise((resolve,reject)=>{const tx=db.transaction(['projects','meta'],'readwrite');run(tx);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
  const read=db=>new Promise((resolve,reject)=>{
    const tx=db.transaction(['projects','meta'],'readonly'),rows={projects:[],meta:[]};
    for(const name of ['projects','meta']){const request=tx.objectStore(name).openCursor();request.onsuccess=()=>{const c=request.result;if(c){rows[name].push({key:c.primaryKey,value:c.value});c.continue();}};}
    tx.oncomplete=()=>resolve(rows);tx.onabort=()=>reject(tx.error);
  });
  let source;
  try{
    const name='roofcalc-raw-storage-test-'+crypto.randomUUID();source=await openProjectStore({indexedDB,name});
    const db=await nativeOpen(name),good=makeProject({name:'RAW synthetic supported',data:input()});
    const unknown=JSON.parse('{"id":"raw-future","revision":0,"future":{"__proto__":{"polluted":"inert"},"constructor":"data","prototype":[null,false,42]}}');
    await write(db,tx=>{
      const projects=tx.objectStore('projects'),meta=tx.objectStore('meta');projects.add(good);projects.add(unknown);
      projects.add({id:17,payload:'numeric key'});projects.add({id:[2,'array'],payload:{missingIsAbsent:true}});
      meta.add({key:'lastId',value:good.id,unknown:'keep'});meta.add({key:'survey-v1-backup:'+good.id,value:good,extra:{untouched:true}});
    });
    const before=await read(db),snapshot=await source.readRawSnapshot();same({projects:snapshot.projects,meta:snapshot.meta},before);
    check(snapshot.source.dbName===name&&snapshot.source.dbVersion===1,'Raw source descriptor differs');
    same(snapshot.source.stores,[{name:'projects',keyPath:'id',autoIncrement:false,indexes:[]},{name:'meta',keyPath:'key',autoIncrement:false,indexes:[]}]);
    check(snapshot.times.requestedAt<=snapshot.times.startedAt&&snapshot.times.startedAt<=snapshot.times.completedAt,'Raw snapshot times out of order');
    check(snapshot.projects.some(e=>e.key===17)&&snapshot.projects.some(e=>Array.isArray(e.key)),'Typed primary keys lost');
    check(Object.hasOwn(snapshot.projects.find(e=>e.key==='raw-future').value.future,'__proto__'),'Dangerous own key lost');
    same(await read(db),before);report('one readonly snapshot retains all typed keys, unknown fields, bad revision and legacy meta exactly');
    // Numeric-key raw fixture sorts first and has no supported schemaVersion.
    await rejects(()=>source.exportProjects(),'UNSUPPORTED_SCHEMA');same(await read(db),before);report('standard D1 export remains strict and does not modify raw rows');
    const snapshotPromise=source.readRawSnapshot();
    const nextGood={...good,name:'concurrent successor',revision:2};
    const mutation=write(db,tx=>{
      tx.objectStore('projects').put(nextGood);tx.objectStore('projects').delete('raw-future');tx.objectStore('projects').add({id:'raw-added',revision:0,added:true});
      tx.objectStore('meta').put({key:'lastId',value:'raw-added',epoch:2});
    });
    const prior=await snapshotPromise;await mutation;same({projects:prior.projects,meta:prior.meta},before);
    const after=await read(db),latest=await source.readRawSnapshot();same({projects:latest.projects,meta:latest.meta},after);
    check(!latest.projects.some(e=>e.key==='raw-future')&&latest.projects.some(e=>e.key==='raw-added'),'Concurrent committed rows missing');
    report('concurrent atomic update/delete/add produces the old complete snapshot then the new complete snapshot');
    source.close();source=null;
    for(const [label,value,code] of [['Date',new Date(0),'STOP_TYPE'],['NaN',NaN,'STOP_TYPE'],['undefined',undefined,'STOP_TYPE'],['BigInt',1n,'STOP_TYPE'],['Blob',new Blob(['synthetic']),'STOP_TYPE']]){
      const badName='roofcalc-raw-type-'+crypto.randomUUID(),store=await openProjectStore({indexedDB,name:badName}),badDB=await nativeOpen(badName);
      try{
        await write(badDB,tx=>{tx.objectStore('projects').add({id:'raw-bad',payload:value});tx.objectStore('meta').add({key:'untouched',value:'original'});});
        await rejects(()=>store.readRawSnapshot(),code);const saved=await read(badDB);
        check(saved.projects.length===1&&saved.meta[0].value.value==='original','STOP changed source records');
        const actual=saved.projects[0].value.payload;
        check(label==='Date'?actual instanceof Date&&actual.getTime()===0:label==='Blob'?actual instanceof Blob&&await actual.text()==='synthetic':Object.is(actual,value),'STOP transformed unsupported value');
        report(label+' causes complete refusal while preserving native source value');
      }finally{store.close();}
    }
    for(const [label,key] of [['Date',new Date(0)],['binary',new Uint8Array([1,2,3]).buffer],['Infinity',Infinity]]){
      const keyName='roofcalc-raw-key-'+crypto.randomUUID(),keyStore=await openProjectStore({indexedDB,name:keyName}),keyDB=await nativeOpen(keyName);
      try{await write(keyDB,tx=>tx.objectStore('projects').add({id:key,synthetic:true}));await rejects(()=>keyStore.readRawSnapshot(),'STOP_TYPE');const saved=await read(keyDB);check(saved.projects.length===1&&indexedDB.cmp(saved.projects[0].key,key)===0,'STOP changed unsupported key');report('native '+label+' primary key causes complete type refusal and remains intact');}finally{keyStore.close();}
    }
    const aliasName='roofcalc-raw-alias-'+crypto.randomUUID(),aliasStore=await openProjectStore({indexedDB,name:aliasName}),aliasDB=await nativeOpen(aliasName),shared={synthetic:true};
    try{await write(aliasDB,tx=>tx.objectStore('projects').add({id:'alias',left:shared,right:shared}));await rejects(()=>aliasStore.readRawSnapshot(),'STOP_STRUCTURE');const saved=await read(aliasDB);check(saved.projects[0].value.left===saved.projects[0].value.right,'Native alias identity lost');report('structured-clone alias refuses the complete backup without changing identity');}finally{aliasStore.close();}
    const limitName='roofcalc-raw-limit-'+crypto.randomUUID(),limitStore=await openProjectStore({indexedDB,name:limitName}),limitDB=await nativeOpen(limitName);
    try{await write(limitDB,tx=>{for(let i=0;i<201;i++)tx.objectStore('projects').add({id:'limit-'+i});});await rejects(()=>limitStore.readRawSnapshot(),'STOP_LIMIT');check((await read(limitDB)).projects.length===201,'Limit refusal removed source rows');report('201 projects causes a complete limit refusal with all source rows intact');}finally{limitStore.close();}
    for(const variant of ['index','extra-store','wrong-key-path','auto-increment']){
      const schemaName='roofcalc-raw-schema-'+crypto.randomUUID();
      await nativeOpen(schemaName,db=>{
        const projects=db.createObjectStore('projects',{keyPath:variant==='wrong-key-path'?'different':'id',autoIncrement:variant==='auto-increment'});db.createObjectStore('meta',{keyPath:'key'});
        if(variant==='index')projects.createIndex('unexpected','name');if(variant==='extra-store')db.createObjectStore('unexpected');
      });
      const schemaStore=await openProjectStore({indexedDB,name:schemaName});try{await rejects(()=>schemaStore.readRawSnapshot(),'STOP_STRUCTURE');report('unknown source schema '+variant+' refuses without upgrade or write');}finally{schemaStore.close();}
    }
    return results;
  }finally{source?.close();for(const db of connections)db.close();}
}
if(typeof process!=='undefined'&&process.versions?.node){
  const {default:test}=await import('node:test');
  test('IndexedDB unavailable produces a recoverable storage error',async()=>{await rejects(()=>openProjectStore({indexedDB:null}),'UNAVAILABLE');});
  test('IndexedDB denied at open is classified as storage failure',async()=>{await rejects(()=>openProjectStore({indexedDB:{open(){throw new DOMException('Denied','SecurityError');}}}),'STORAGE_ERROR');});
  test('quota failure never resolves a project write as saved',async()=>{
    const fake={open(){const request={};queueMicrotask(()=>{request.result={close(){},transaction(){throw new DOMException('Full','QuotaExceededError');}};request.onsuccess();});return request;}};
    const store=await openProjectStore({indexedDB:fake});await rejects(()=>store.create({name:'Unsaved draft',data:input()}),'QUOTA');store.close();
  });
  test('user-data write requests strict durability before issuing any requests',async()=>{
    let options;
    const fake={open(){const request={};queueMicrotask(()=>{request.result={close(){},transaction(stores,mode,settings){options=settings;throw new DOMException('Test stop','QuotaExceededError');}};request.onsuccess();});return request;}};
    const store=await openProjectStore({indexedDB:fake});await rejects(()=>store.create({name:'Strict draft',data:input()}),'QUOTA');check(options?.durability==='strict','Write did not request strict durability');store.close();
  });
  test('raw snapshot refuses an unknown source schema before creating any transaction',async()=>{
    let transactions=0;
    const fake={open(){const request={};queueMicrotask(()=>{request.result={version:1,objectStoreNames:['projects','meta','unexpected'],close(){},transaction(){transactions++;throw Error('Must not transact');}};request.onsuccess();});return request;}};
    const store=await openProjectStore({indexedDB:fake});await rejects(()=>store.readRawSnapshot(),'STOP_STRUCTURE');check(transactions===0,'Unknown schema entered a transaction');store.close();
  });
  test('raw snapshot never reports a count/cursor mismatch as a complete backup',async()=>{
    let observedMode,observedStores;
    const fake={open(){const request={};queueMicrotask(()=>{
      request.result={name:'synthetic-incomplete',version:1,objectStoreNames:['projects','meta'],close(){},transaction(stores,mode){
        observedMode=mode;observedStores=stores;const requests={};
        const tx={objectStore(name){return {keyPath:name==='projects'?'id':'key',autoIncrement:false,indexNames:[],count(){return requests[name+'Count']={result:name==='projects'?1:0};},openCursor(){return requests[name+'Cursor']={result:null};}};},abort(){queueMicrotask(()=>tx.onabort());}};
        queueMicrotask(()=>{for(const name of ['projects','meta']){requests[name+'Count'].onsuccess();requests[name+'Cursor'].onsuccess();}tx.oncomplete();});return tx;
      }};request.onsuccess();});return request;}};
    const store=await openProjectStore({indexedDB:fake});await rejects(()=>store.readRawSnapshot(),'STOP_INCOMPLETE');check(observedMode==='readonly','Raw snapshot requested a write transaction');same(observedStores,['projects','meta']);store.close();
  });
  test('transactional project scenarios use a real browser IndexedDB',{skip:!globalThis.indexedDB},async()=>{await runProjectStoreChecks();});
}
