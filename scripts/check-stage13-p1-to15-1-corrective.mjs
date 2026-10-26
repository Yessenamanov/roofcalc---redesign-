// Full packages at one isolated test origin/scope. The owner's 4198 server/profile is never used.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage15-1-corrective'),old=resolve(out,'stage13-p1-app'),next=resolve(out,'app');
const origin='http://127.0.0.1:4342',mount='/app/',profile=resolve(out,'upgrade-test-profile-'+Date.now().toString(36));
const oldVersion='d2a5c3f8c29e52a54c6b3036',newVersion=JSON.parse(await readFile(resolve(out,'build.json'),'utf8')).version;
const report={status:'RUNNING',oldVersion,newVersion,origin,mount,profileSynthetic:true,realInstallationUntouched:true,errors:[],checks:[]};
let active=old,broken=false,server,ctx;
async function startServer(){
 server=createServer(async(req,res)=>{let path=req.url.split('?')[0];if(path===mount)path+='/index.html'.slice(1);if(!/^\/app\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();path=path.slice(5);
  if(broken&&path==='prototype/standard-sheet-ui.mjs')return res.writeHead(503).end('injected resource failure');
  try{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.html')?'text/html':path.endsWith('.png')?'image/png':'application/json');res.end(await readFile(resolve(active,path)));}catch{res.writeHead(404).end();}});
 await new Promise((ok,no)=>{server.once('error',no);server.listen(4342,'127.0.0.1',ok);});
}
async function stopServer(){if(server){await new Promise(r=>server.close(r));server=null;}}
async function launch(){ctx=await chromium.launchPersistentContext(profile,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',viewport:{width:390,height:1000}});ctx.on('page',p=>p.on('pageerror',e=>report.errors.push(e.message)));return ctx.pages()[0];}
async function poll(p,fn){await p.waitForFunction(fn,undefined,{timeout:20000});}
async function ready(p){await poll(p,()=>document.querySelector('#project-save-state')&&!document.querySelector('.controls').inert&&window.physicalSnapshot);}
const snapshot=p=>p.evaluate(()=>window.physicalSnapshot);
const records=p=>p.evaluate(async()=>{const db=await(await import('./prototype/project-store.mjs')).openProjectStore();try{return {projects:await db.exportProjects(),legacy:await db.exportLegacyProjects(),last:await db.getLastId()};}finally{db.close();}});
async function closeForActivation(p,version,expectSnapshot=true){
 let worker;for(const w of ctx.serviceWorkers())if(await w.evaluate(()=>BUILD.version).catch(()=>null)===version)worker=w;
 assert.ok(worker,'Waiting worker missing for '+version);await worker.evaluate(()=>{self.__testActivated=new Promise(ok=>self.addEventListener('activate',()=>ok(true),{once:true}));});
 await p.close();await worker.evaluate(()=>self.__testActivated);const nextPage=await ctx.newPage();await nextPage.goto(origin+mount);if(expectSnapshot)await ready(nextPage);assert.equal(await nextPage.locator('meta[name=roof-build]').getAttribute('content'),version);return nextPage;
}
async function cold(version,expectedRecords,expectedSnapshot){
 await ctx.close();ctx=null;await stopServer();const p=await launch();await ctx.setOffline(true);await p.goto(origin+mount);await ready(p);
 assert.equal(await p.locator('meta[name=roof-build]').getAttribute('content'),version);assert.deepEqual(await records(p),expectedRecords);assert.deepEqual(await snapshot(p),expectedSnapshot);
 await p.locator('button[data-stage=material]').click();await p.locator('#calculate').click();assert.deepEqual(await snapshot(p),expectedSnapshot);await poll(p,()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены');report.checks.push({name:'Full Chrome restart, HTTP stopped, offline recalculation',version,pass:true});return p;
}
try{
 await startServer();let p=await launch();await p.goto(origin+mount);await ready(p);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await poll(p,()=>navigator.serviceWorker.controller);
 await p.evaluate(async()=>{
  const db=await(await import('./prototype/project-store.mjs')).openProjectStore(),{emptySurvey}=await import('./prototype/survey-draft.mjs');
  try{const data={fields:{shape:'RECTANGLE',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19',width:'10000',slope1:'5000',slope2:'6000',eave:'0',ridge:'0','gross-width':'1150','working-width':'1100','min-length':'500','max-length':'8000','step-length':'10'},cover:{expanded:false,values:{}},sheetState:null};
   await db.create({name:'Synthetic retained v1',data});const second=await db.create({name:'Synthetic v2 with preserved v1 backup',data});await db.save({...second,schemaVersion:2,data:{...data,survey:{...emptySurvey(),version:2,trimProfileKey:null}}});
  }finally{db.close();}
 });
 await p.reload();await ready(p);await poll(p,()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены');const before=await records(p),beforeSnapshot=await snapshot(p);
 assert.ok(before.projects.some(r=>r.schemaVersion===1));assert.ok(before.projects.some(r=>r.schemaVersion===2));assert.ok(before.legacy.length>=1);
 await p.locator('#project-library-open').click();const download=p.waitForEvent('download');await p.locator('#project-backup').click();const backup=await download;await backup.saveAs(resolve(out,'stage13-p1-json-backup.json'));assert.deepEqual(JSON.parse(await readFile(resolve(out,'stage13-p1-json-backup.json'),'utf8')).projects,before.projects);await p.locator('#project-library-close').click();
 report.schemas=before.projects.map(r=>r.schemaVersion);report.legacyBackups=before.legacy.length;report.checks.push({name:'Stage13-P1 v1/v2 projects and actual JSON download',pass:true});
 active=next;broken=true;const failed=await p.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();const done=new Promise(ok=>reg.addEventListener('updatefound',()=>{const sw=reg.installing;sw.addEventListener('statechange',()=>{if(['redundant','installed'].includes(sw.state))ok(sw.state);});},{once:true}));await reg.update();return done;});assert.equal(failed,'redundant');await ctx.setOffline(true);await p.reload();await ready(p);assert.equal(await p.locator('meta[name=roof-build]').getAttribute('content'),oldVersion);assert.deepEqual(await records(p),before);assert.deepEqual(await snapshot(p),beforeSnapshot);await ctx.setOffline(false);broken=false;report.checks.push({name:'Failed candidate preparation leaves old package and data usable offline',pass:true});
 await p.evaluate(async()=>(await navigator.serviceWorker.getRegistration()).update());await poll(p,async()=>Boolean((await navigator.serviceWorker.getRegistration()).waiting));assert.equal(await p.locator('meta[name=roof-build]').getAttribute('content'),oldVersion);assert.deepEqual(await records(p),before);p=await closeForActivation(p,newVersion);
 assert.deepEqual(await records(p),before);assert.deepEqual(await snapshot(p),beforeSnapshot);await p.locator('button[data-stage=material]').click();assert.equal(await p.locator('#supply-mode').isVisible(),true);assert.equal(await p.locator('#supply-mode').inputValue(),'CUT_TO_SIZE');report.checks.push({name:'Full candidate waits for closed client, then preserves raw records and legacy calculation',pass:true});
 p=await cold(newVersion,before,beforeSnapshot);await p.screenshot({path:resolve(out,'stage13-to-candidate-cold-offline.png'),fullPage:true});
 const afterUse=await records(p),changed=afterUse.projects.filter(r=>JSON.stringify(r)!==JSON.stringify(before.projects.find(b=>b.id===r.id)));assert.ok(changed.some(r=>r.data.fields['supply-mode']==='CUT_TO_SIZE'));
 for(const r of changed){const original=before.projects.find(b=>b.id===r.id);for(const [key,value]of Object.entries(original.data.fields))assert.equal(r.data.fields[key],value);}
 await writeFile(resolve(out,'upgrade-synthetic-records.json'),JSON.stringify({before,afterUse},null,2));report.checks.push({name:'After ordinary recalculation autosave preserves old inputs and writes supply-mode=CUT_TO_SIZE',changedIds:changed.map(r=>r.id),pass:true});
 active=old;await startServer();await ctx.setOffline(false);await p.evaluate(async()=>(await navigator.serviceWorker.getRegistration()).update());await poll(p,async()=>Boolean((await navigator.serviceWorker.getRegistration()).waiting));p=await closeForActivation(p,oldVersion,false);
 await poll(p,()=>document.querySelector('#project-error')?.textContent.includes('supply-mode'));
 const validation=await p.evaluate(async rows=>{const {validateProject}=await import('./prototype/project-data.mjs');return rows.map(r=>{try{validateProject(r);return {id:r.id,schemaVersion:r.schemaVersion,readable:true};}catch(e){return {id:r.id,schemaVersion:r.schemaVersion,readable:false,error:e.message};}});},afterUse.projects);
 assert.ok(validation.some(r=>!r.readable&&r.error==='Недопустимое поле supply-mode.'));assert.ok(validation.some(r=>r.schemaVersion===1&&r.readable));
 const raw=await p.evaluate(async()=>{const {PROJECT_DB_NAME}=await import('./prototype/project-store.mjs');const db=await new Promise((ok,no)=>{const req=indexedDB.open(PROJECT_DB_NAME);req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});try{return await new Promise((ok,no)=>{const req=db.transaction('projects','readonly').objectStore('projects').getAll();req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});}finally{db.close();}});assert.deepEqual(raw,afterUse.projects);
 await p.screenshot({path:resolve(out,'rollback-stage13-blocker.png'),fullPage:true});assert.deepEqual(report.errors,[]);
 report.status='VERIFIED_WITH_ROLLBACK_BLOCKER';report.validationOnStage13P1=validation;report.jsonBackup=true;report.closedClientsBeforeActivation=true;report.fullProcessColdOffline=true;report.rollback=false;report.rollbackDataDeleted=false;report.rollbackBlocker='Stage13-P1 rejects supply-mode on records saved by Stage15.1 after ordinary recalculation. Raw records remain intact. No storage/DTO change attempted.';
}catch(e){report.status='FAIL';report.failure=e.stack;throw e;}finally{if(ctx)await ctx.close();await stopServer();await writeFile(resolve(out,'stage13-p1-upgrade.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify(report));
