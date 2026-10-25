import {PROJECT_LIMITS,ProjectDataError,createProjectId,makeProject,validateProject,validateProjectArchive} from './project-data.mjs';

export const PROJECT_DB_NAME='roofcalc-projects';
export const PROJECT_DB_VERSION=1;
export class ProjectStoreError extends Error{
  constructor(message,code='STORAGE_ERROR',cause){super(message,{cause});this.name='ProjectStoreError';this.code=code;}
}
export class ProjectConflictError extends ProjectStoreError{
  constructor(){super('Объект изменён в другом окне. Текущие изменения не перезаписаны.','CONFLICT');this.name='ProjectConflictError';}
}
const conflict=()=>new ProjectConflictError();
const legacyBackupPrefix='survey-v1-backup:';
function storageError(error){
  if(error instanceof ProjectStoreError||error instanceof ProjectDataError)return error;
  const quota=error?.name==='QuotaExceededError';return new ProjectStoreError(quota?'Хранилище переполнено. Выгрузите изменения в файл.':'Не удалось обратиться к хранилищу браузера. Выгрузите изменения в файл.',quota?'QUOTA':'STORAGE_ERROR',error);
}
export async function openProjectStore({indexedDB=globalThis.indexedDB,name=PROJECT_DB_NAME}={}){
  if(!indexedDB)throw new ProjectStoreError('Локальное хранилище недоступно. Выгрузите изменения в файл.','UNAVAILABLE');
  const db=await new Promise((resolve,reject)=>{
    let request;try{request=indexedDB.open(name,PROJECT_DB_VERSION);}catch(error){reject(storageError(error));return;}
    let settled=false;const fail=error=>{settled=true;reject(storageError(error));};
    request.onupgradeneeded=()=>{const database=request.result;if(!database.objectStoreNames.contains('projects'))database.createObjectStore('projects',{keyPath:'id'});if(!database.objectStoreNames.contains('meta'))database.createObjectStore('meta',{keyPath:'key'});};
    request.onblocked=()=>fail(new ProjectStoreError('Закройте другие окна калькулятора, чтобы открыть хранилище.','BLOCKED'));
    request.onerror=()=>fail(request.error);
    request.onsuccess=()=>{if(settled){request.result.close();return;}resolve(request.result);};
  });
  db.onversionchange=()=>db.close();
  // No Promise/await inside a live transaction: every dependent request is queued in its event handler.
  function transaction(stores,mode,run){return new Promise((resolve,reject)=>{
    // User drafts outweigh the small flush cost; completion follows the strict durability hint.
    let tx,result,failure;try{tx=mode==='readwrite'?db.transaction(stores,mode,{durability:'strict'}):db.transaction(stores,mode);}catch(error){reject(storageError(error));return;}
    const abort=error=>{failure=error;try{tx.abort();}catch{/* Already aborted by IndexedDB. */}};
    tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(storageError(failure??tx.error));tx.onerror=()=>{};
    try{run(tx,value=>{result=value;},abort);}catch(error){abort(error);}
  });}
  function checkedRequest(request,onSuccess,abort){request.onsuccess=()=>{try{onSuccess(request.result);}catch(error){abort(error);}};}
  const api={
    async exportProjects(){return transaction(['projects'],'readonly',(tx,done,abort)=>checkedRequest(tx.objectStore('projects').getAll(),rows=>done(rows.map(validateProject)),abort));},
    async exportLegacyProjects(){return transaction(['meta'],'readonly',(tx,done,abort)=>checkedRequest(tx.objectStore('meta').getAll(),rows=>done(rows.filter(row=>typeof row.key==='string'&&row.key.startsWith(legacyBackupPrefix)).map(row=>validateProject(row.value))),abort));},
    async list(){return transaction(['projects'],'readonly',(tx,done)=>{const request=tx.objectStore('projects').getAll();request.onsuccess=()=>done(request.result.map(raw=>{
      try{const p=validateProject(raw);return {id:p.id,name:p.name,createdAt:p.createdAt,updatedAt:p.updatedAt,schemaVersion:p.schemaVersion,revision:p.revision,readable:true};}
      catch(error){return {id:typeof raw.id==='string'?raw.id:'',name:typeof raw.name==='string'?raw.name.slice(0,200):'Недоступный объект',createdAt:raw.createdAt,updatedAt:raw.updatedAt,schemaVersion:raw.schemaVersion,revision:raw.revision,readable:false,error:error.message};}
    }).sort((a,b)=>String(b.updatedAt??'').localeCompare(String(a.updatedAt??''))));});},
    async get(id){return transaction(['projects'],'readonly',(tx,done,abort)=>checkedRequest(tx.objectStore('projects').get(id),raw=>done(raw===undefined?null:validateProject(raw)),abort));},
    async getLastId(){return transaction(['meta'],'readonly',(tx,done)=>{const request=tx.objectStore('meta').get('lastId');request.onsuccess=()=>done(request.result?.value??null);});},
    async setLastId(id){return transaction(['projects','meta'],'readwrite',(tx,done,abort)=>{
      if(id===null){tx.objectStore('meta').delete('lastId');done(null);return;}
      checkedRequest(tx.objectStore('projects').get(id),raw=>{if(raw===undefined)throw new ProjectStoreError('Объект уже удалён.','NOT_FOUND');validateProject(raw);tx.objectStore('meta').put({key:'lastId',value:id});done(id);},abort);
    });},
    async create({name,data}){const project=makeProject({name,data});return transaction(['projects','meta'],'readwrite',(tx,done,abort)=>checkedRequest(tx.objectStore('projects').count(),count=>{
      if(count>=PROJECT_LIMITS.projects)throw new ProjectStoreError('Лимит: '+PROJECT_LIMITS.projects+' объектов. Сделайте резервную копию и удалите ненужные.','LIMIT');
      tx.objectStore('projects').add(project);tx.objectStore('meta').put({key:'lastId',value:project.id});done(project);
    },abort));},
    async save(project,expectedRevision=project.revision){const input=validateProject(project);return transaction(['projects','meta'],'readwrite',(tx,done,abort)=>checkedRequest(tx.objectStore('projects').get(input.id),raw=>{
      if(raw===undefined)throw conflict();const current=validateProject(raw);if(current.revision!==expectedRevision||input.revision!==expectedRevision)throw conflict();
      if(input.createdAt!==current.createdAt)throw new ProjectDataError('Дата создания объекта не может измениться.');
      const updated=validateProject({...input,revision:current.revision+1,updatedAt:new Date(Math.max(Date.now(),Date.parse(current.updatedAt))).toISOString()});
      const write=()=>{tx.objectStore('projects').put(updated);tx.objectStore('meta').put({key:'lastId',value:updated.id});done(updated);};
      if(current.schemaVersion===1&&updated.schemaVersion===2){
        // The original v1 record is recoverable even after application rollback.
        // Backup and replacement are one atomic transaction; never overwrite the first backup.
        checkedRequest(tx.objectStore('meta').get(legacyBackupPrefix+current.id),backup=>{if(!backup)tx.objectStore('meta').put({key:legacyBackupPrefix+current.id,value:current});write();},abort);
      }else write();
    },abort));},
    async remove(id,expectedRevision){return transaction(['projects','meta'],'readwrite',(tx,done,abort)=>checkedRequest(tx.objectStore('projects').get(id),raw=>{
      if(raw===undefined)throw conflict();const current=validateProject(raw);if(current.revision!==expectedRevision)throw conflict();
      tx.objectStore('projects').delete(id);tx.objectStore('meta').delete(legacyBackupPrefix+id);const request=tx.objectStore('meta').get('lastId');request.onsuccess=()=>{if(request.result?.value===id)tx.objectStore('meta').delete('lastId');};done(true);
    },abort));},
    async importProjects(projects){const valid=validateProjectArchive({format:'roofcalc-projects',version:1,projects});
      const imported=valid.map(p=>validateProject({...p,id:createProjectId(),revision:1}));
      return transaction(['projects','meta'],'readwrite',(tx,done,abort)=>checkedRequest(tx.objectStore('projects').count(),count=>{
        if(count+imported.length>PROJECT_LIMITS.projects)throw new ProjectStoreError('После импорта будет больше '+PROJECT_LIMITS.projects+' объектов.','LIMIT');
        for(const p of imported)tx.objectStore('projects').add(p);if(imported.length)tx.objectStore('meta').put({key:'lastId',value:imported[0].id});done(imported);
      },abort));
    },
    close(){db.close();}
  };
  return api;
}
