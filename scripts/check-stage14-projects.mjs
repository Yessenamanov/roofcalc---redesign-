// Isolated real Chrome verification. No user browser profile or customer data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve(process.argv[2]||'verification/projects');await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{
  let path=req.url.split('?')[0].replace(/^\/app\//,'/');if(path==='/')path='/index.html';
  if(!/^\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..')){res.writeHead(404);res.end();return;}
  try{const file=resolve('verification/stage14/app','.'+path);const body=await readFile(file);res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.mjs')||path.endsWith('.js')?'text/javascript':path.endsWith('.png')?'image/png':'application/json');res.end(body);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(4195,'127.0.0.1',r));
const origin='http://127.0.0.1:4195',browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const report={browser:browser.version(),cases:[],external:[],errors:[]};
const contexts=[];
async function context(options){const ctx=await browser.newContext(options);contexts.push(ctx);ctx.on('request',r=>{if(!r.url().startsWith(origin)&&/^https?:/.test(r.url()))report.external.push(r.url());});ctx.on('page',p=>p.on('pageerror',e=>report.errors.push(e.message)));return ctx;}
async function page(ctx,mount='/app/'){const p=await ctx.newPage();await p.goto(origin+mount);await p.waitForFunction(()=>document.querySelector('#project-save-state')?.textContent!=='Открытие хранилища…');await p.waitForFunction(()=>!document.querySelector('.controls').inert);return p;}
async function library(p){if(!await p.locator('#project-library').evaluate(n=>n.open))await p.locator('#project-library-open').click();}
async function saved(p){await p.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены',{timeout:10000});}
async function stage(p,s){if(await p.locator('#project-library').evaluate(n=>n.open))await p.locator('#project-library-close').click();await p.locator('button[data-stage="'+s+'"]').click();}
async function set(p,id,value){await p.locator('#'+id).evaluate((n,value)=>{for(let x=n.parentElement;x;x=x.parentElement){if(x.tagName==='DETAILS')x.open=true;}n.value=value;n.dispatchEvent(new Event(n.tagName==='SELECT'?'change':'input',{bubbles:true}));},value);}
async function raw(p){return p.evaluate(async()=>{const {openProjectStore}=await import('./prototype/project-store.mjs');const s=await openProjectStore();try{return await s.get(await s.getLastId());}finally{s.close();}});}
async function snap(p){return p.evaluate(()=>window.physicalSnapshot);}
async function calculate(p){await p.locator('#calculate').click();const s=await snap(p);assert.ok(s,await p.locator('#explanation').textContent());assert.equal(s.orderExportAllowed,false);return s;}
async function open(p,id){await library(p);await p.locator('#project-list').selectOption(id);await p.locator('#project-open').click();await p.waitForFunction(id=>document.querySelector('#project-current').dataset.projectId===id&&!document.querySelector('.controls').inert,id);await saved(p);assert.equal((await raw(p)).id,id);}
async function currentDownload(p,button){await library(p);const d=p.waitForEvent('download');await p.locator('#'+button).click();const file=await d;const path=await file.path();return JSON.parse(await readFile(path,'utf8'));}
try{
 const ctx=await context(),p=await page(ctx);await library(p);
 assert.equal(await p.locator('#project-list option').count(),0);
 await p.locator('#project-new').click();await saved(p);await p.locator('#project-name').fill('Объект A');
 await stage(p,'roof');await set(p,'connected-L','12340');await stage(p,'material');await set(p,'cover-eave','50');await set(p,'cover-ridge','20');
 await p.getByRole('button',{name:'Задать параметры каждого ската',exact:true}).click();
 await set(p,'cover-F1-eaveMm','70');await set(p,'cover-F2-eaveMm','70');await set(p,'cover-F1-ridgeMm','15');
 await saved(p);const a=await raw(p),aResult=await calculate(p);report.cases.push({name:'create A raw per-face draft',sheets:aResult.schedule.length});
 await library(p);await p.locator('#project-new').click();await saved(p);await p.locator('#project-name').fill('Объект B');await stage(p,'roof');await set(p,'family','S11');await stage(p,'material');await set(p,'material','METAL_TILE');await set(p,'metal-modulePitchMm','350');
 await saved(p);const b=await raw(p),bResult=await calculate(p);
 await open(p,a.id);assert.deepEqual((await raw(p)).data,a.data);assert.deepEqual(await snap(p),aResult);
 await open(p,b.id);assert.deepEqual((await raw(p)).data,b.data);assert.deepEqual(await snap(p),bResult);report.cases.push({name:'open A/B all raw fields and recomputed full snapshots equal'});
 await p.close();const reopened=await page(ctx);assert.equal((await raw(reopened)).id,b.id);assert.deepEqual(await snap(reopened),bResult);report.cases.push({name:'last project restored before autosave'});
 // All five families, both materials, and standalone supported measured modes.
 for(const family of ['S19','S20','S11','S12','S13'])for(const material of ['PROFILED_SHEET','METAL_TILE']){
   await stage(reopened,'roof');await set(reopened,'family',family);await stage(reopened,'material');await set(reopened,'material',material);await saved(reopened);const before=await calculate(reopened),input=(await raw(reopened)).data;
   await reopened.reload();await reopened.waitForFunction(()=>!document.querySelector('.controls')?.inert);await saved(reopened);assert.deepEqual((await raw(reopened)).data,input);assert.deepEqual(await snap(reopened),before);
   assert.equal(await reopened.locator('#schedule tr').count(),before.schedule.length);assert.equal(await reopened.locator('#drawing [data-sheet-id]').count(),before.schedule.length);
   await reopened.evaluate(async()=>{const {renderPrint}=await import('./prototype/cover-print.mjs');renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
   assert.equal(await reopened.locator('#cover-print-root .print-schedule tbody tr').count(),before.schedule.length);
   report.cases.push({name:'reload '+family+' '+material,sheets:before.schedule.length,fullSnapshotEqual:true,svg:true,print:true});
 }
 await stage(reopened,'material');await set(reopened,'material','PROFILED_SHEET');
 for(const shape of ['RECTANGLE','TRAPEZOID']){
   await stage(reopened,'roof');await set(reopened,'shape',shape);await saved(reopened);const before=await calculate(reopened),input=(await raw(reopened)).data;
   await reopened.reload();await reopened.waitForFunction(()=>!document.querySelector('.controls')?.inert);await saved(reopened);assert.deepEqual((await raw(reopened)).data,input);assert.deepEqual(await snap(reopened),before);report.cases.push({name:'standalone '+shape});
 }
 await stage(reopened,'roof');await set(reopened,'shape','CONNECTED');await set(reopened,'connected-L','');await saved(reopened);const incomplete=await raw(reopened);await reopened.reload();await reopened.waitForFunction(()=>!document.querySelector('.controls')?.inert);await saved(reopened);assert.equal(await reopened.locator('#connected-L').inputValue(),'');assert.equal(await snap(reopened),null);assert.equal(await reopened.locator('#print-calculation').isDisabled(),true);report.cases.push({name:'incomplete draft persists; validation and print closed'});
 await library(reopened);const archive=await currentDownload(reopened,'project-backup');assert.equal(archive.projects.length,2);
 await writeFile(resolve(out,'backup-fixture.json'),JSON.stringify(archive,null,2));
 const clean=await context(),importPage=await page(clean,'/');await library(importPage);
 for(let i=0;i<2;i++){
   await importPage.locator('#project-file').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(archive))});await importPage.waitForFunction(n=>document.querySelector('#project-list').options.length===n,(i+1)*2);await saved(importPage);
 }
 const imported=await importPage.evaluate(async()=>{const s=await (await import('./prototype/project-store.mjs')).openProjectStore();try{return Promise.all((await s.list()).map(x=>s.get(x.id)));}finally{ /* Connections close with this isolated context. */ }});
 assert.equal(new Set(imported.map(p=>p.id)).size,4);for(const source of archive.projects)assert.equal(imported.filter(p=>JSON.stringify(p.data)===JSON.stringify(source.data)).length,2);
 for(const source of archive.projects){const copy=imported.find(p=>JSON.stringify(p.data)===JSON.stringify(source.data));await open(importPage,copy.id);assert.deepEqual(await snap(importPage),source.id===a.id?aResult:null);}
 for(const bad of ['{','{"format":"roofcalc-projects","version":99,"projects":[]}',JSON.stringify({...archive,projects:[{...archive.projects[0],orderExportAllowed:true}]}),' '.repeat(32*1024*1024+1)]){
   await importPage.locator('#project-file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(bad)});await importPage.waitForFunction(()=>!document.querySelector('#project-error').hidden);assert.equal(await importPage.locator('#project-list option').count(),4);
 }
 report.cases.push({name:'cross origin/path clean import, repeated fresh IDs, invalid/version/approval/oversize rejected'});
 await library(reopened);await reopened.locator('details').filter({has:reopened.locator('#project-persist')}).evaluate(n=>n.open=true);await reopened.locator('#project-persist').click();await reopened.waitForFunction(()=>document.querySelector('#project-persist-state').textContent.length>0);report.cases.push({name:'native storage persistence request returns an honest allowed/denied state'});
 // Real IDB transaction tests, served through a test-only route, never shipped.
 const testSource=await readFile('prototype/project-store.test.mjs','utf8');await reopened.route('**/project-store.test.mjs',route=>route.fulfill({contentType:'text/javascript',body:testSource}));
 report.store=await reopened.evaluate(async()=>{const {runProjectStoreChecks}=await import('./prototype/project-store.test.mjs');return runProjectStoreChecks();});
 // Restore A to both tabs. CAS detects the second writer without losing its draft.
 await open(reopened,a.id);const second=await page(ctx);await stage(reopened,'roof');await set(reopened,'connected-L','13000');await saved(reopened);
 await stage(second,'roof');await set(second,'connected-L','14000');await second.waitForFunction(()=>!document.querySelector('#project-conflict').hidden);
 assert.equal(await second.locator('#connected-L').inputValue(),'14000');const rescue=await currentDownload(second,'project-export');assert.equal(rescue.projects[0].data.fields['connected-L'],'14000');await second.locator('#project-rescue').click();await saved(second);assert.notEqual((await raw(second)).id,a.id);report.cases.push({name:'two tab conflict retains edits, JSON rescue and separate copy'});
 // Fast edits + switch immediately while a write is queued.
 await reopened.evaluate(()=>{window.originalTransaction=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(...args){const tx=window.originalTransaction.apply(this,args);if(args[1]==='readwrite'&&Array.from(tx.objectStoreNames).includes('projects')){const until=Date.now()+500;const ping=()=>{const r=tx.objectStore('projects').get('__test_keepalive__');r.onsuccess=()=>{if(Date.now()<until)ping();};};ping();}return tx;};});
 await reopened.bringToFront();await stage(reopened,'roof');await set(reopened,'connected-L','13100');await reopened.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Сохранение…',null,{polling:20,timeout:5000}).catch(async()=>{throw Error(JSON.stringify(await reopened.evaluate(()=>({state:document.querySelector('#project-save-state').textContent,error:document.querySelector('#project-error').textContent,conflict:!document.querySelector('#project-conflict').hidden}))));});for(const value of ['13200','13300'])await set(reopened,'connected-L',value);
 await open(reopened,b.id);await open(reopened,a.id);assert.equal(await reopened.locator('#connected-L').inputValue(),'13300');report.cases.push({name:'rapid edits and immediate switch preserve last input'});
 await reopened.evaluate(()=>{IDBDatabase.prototype.transaction=window.originalTransaction;});
 // Unsupported raw value comes from an otherwise structurally valid archive.
 const unsupported=structuredClone(archive);unsupported.projects=[{...unsupported.projects[0],data:{...unsupported.projects[0].data,fields:{...unsupported.projects[0].data.fields,material:'FUTURE_MATERIAL'}}}];
 await library(importPage);await importPage.locator('#project-file').setInputFiles({name:'future.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(unsupported))});await importPage.waitForFunction(()=>document.querySelector('#material').value==='FUTURE_MATERIAL'&&!document.querySelector('.controls').inert);await saved(importPage);assert.equal(await importPage.locator('#material').inputValue(),'FUTURE_MATERIAL');assert.equal(await snap(importPage),null);assert.equal(await importPage.locator('#print-calculation').isDisabled(),true);report.cases.push({name:'unsupported value preserved, calculation rejected'});
 unsupported.projects[0].data.fields.material='PROFILED_SHEET';unsupported.projects[0].data.fields.family='FUTURE_FAMILY';unsupported.projects[0].data.fields['connected-L']='14321';
 await importPage.locator('#project-file').setInputFiles({name:'future-family.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(unsupported))});await importPage.waitForFunction(()=>document.querySelector('#family').value==='FUTURE_FAMILY');await stage(importPage,'material');await set(importPage,'gross-width','1200');await saved(importPage);assert.equal((await raw(importPage)).data.fields['connected-L'],'14321');assert.equal(await snap(importPage),null);report.cases.push({name:'unsupported family retains missing dynamic raw parameters through next save'});
 // Failure injection changes only these isolated contexts, never a real database.
 for(const failure of ['SecurityError','QuotaExceededError','AbortError']){
   const fc=await context();await fc.addInitScript(failure=>{
     if(failure==='SecurityError'){Object.defineProperty(globalThis,'indexedDB',{get(){throw new DOMException('Test denied',failure);}});return;}
     const original=IDBObjectStore.prototype.add;IDBObjectStore.prototype.add=function(...args){if(this.name==='projects')throw new DOMException('Injected '+failure,failure);return original.apply(this,args);};
   },failure);
   const fp=await page(fc);await stage(fp,'roof');await set(fp,'connected-L','15678');await fp.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Не удалось сохранить');await library(fp);
   const data=await currentDownload(fp,'project-export');assert.equal(data.projects[0].data.fields['connected-L'],'15678');assert.equal(await fp.locator('#connected-L').inputValue(),'15678');report.cases.push({name:failure+' honest failure and memory JSON export'});
 }
 // Explicit delete confirmation: cancel then accept, no silent data removal.
 await library(second);second.once('dialog',d=>d.dismiss());await second.locator('#project-delete').click();assert.equal(await second.locator('#project-current').textContent(),'Открыт: Объект A (копия)');second.once('dialog',d=>d.accept());await second.locator('#project-delete').click();await second.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Объект удалён');report.cases.push({name:'delete cancelled/confirmed'});
 for(const width of [1440,390,320]){
   await reopened.setViewportSize({width,height:1000});await library(reopened);await reopened.screenshot({path:resolve(out,'projects-'+width+'.png'),fullPage:true});assert.equal(await reopened.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
}finally{for(const c of contexts)await c.close();await browser.close();await new Promise(r=>server.close(r));await writeFile(resolve(out,'browser-results.json'),JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify({cases:report.cases.length,store:report.store?.length,errors:report.errors,external:report.external}));
