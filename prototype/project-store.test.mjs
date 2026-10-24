// This runner uses the browser's real IndexedDB in an isolated, disposable database.
// Invoke runProjectStoreChecks() through the local browser test harness.
import {openProjectStore,ProjectConflictError} from './project-store.mjs';
import {makeProject,parseProjectArchive} from './project-data.mjs';
const same=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Unexpected persisted value');};
const check=(value,message)=>{if(!value)throw Error(message);};
async function rejects(run,code){try{await run();}catch(error){if(code)check(error.code===code,'Unexpected error code '+error.code);return error;}throw Error('Expected rejection');}
const input=()=>({fields:{shape:'CONNECTED',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19',width:'', 'connected-L':'12000'},cover:{expanded:true,values:{F1:{eaveMm:'invalid draft',ridgeMm:''}}},sheetState:null});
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
  test('transactional project scenarios use a real browser IndexedDB',{skip:!globalThis.indexedDB},async()=>{await runProjectStoreChecks();});
}
