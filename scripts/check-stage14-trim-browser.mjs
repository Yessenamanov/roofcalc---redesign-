// Actual Playwright controls and real IndexedDB in an isolated Chrome context.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage14'),app=resolve(out,'app'),origin='http://127.0.0.1:4317',start=performance.now(),report={status:'RUNNING',cases:[],actions:0,errors:[]};
const server=createServer(async(req,res)=>{let path=req.url;if(path==='/app/')path='/app/index.html';if(!/^\/app\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();try{const b=await readFile(resolve(app,path.slice(5)));res.setHeader('Content-Type',path.endsWith('.html')?'text/html':/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.png')?'image/png':'application/json');res.end(b);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4317,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),ctx=await browser.newContext({viewport:{width:1440,height:1000}}),p=await ctx.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>report.errors.push(e.message));report.browser=browser.version();
const click=async selector=>{report.actions++;await p.locator(selector).click();};
async function set(id,value){const n=p.locator('#'+id);await n.evaluate(n=>{for(let e=n.parentElement;e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;});report.actions++;if(await n.evaluate(n=>n.tagName==='SELECT'))await n.selectOption(value);else await n.fill(value);}
async function ready(){await p.waitForFunction(()=>document.querySelector('#project-current')&&!document.querySelector('.controls').inert);}
async function saved(){await p.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены');}
async function stage(name){if(await p.locator('#project-library').evaluate(n=>n.open))await click('#project-library-close');await click('button[data-stage="'+name+'"]');}
const snapshot=()=>p.evaluate(()=>window.physicalSnapshot);
const raw=()=>p.evaluate(async()=>{const db=await(await import('./prototype/project-store.mjs')).openProjectStore();try{return await db.get(await db.getLastId());}finally{db.close();}});
async function confirm(){await stage('roof');await p.locator('#survey-trim-settings').evaluate(n=>n.open=true);await p.locator('#survey-trim-confirmed').check();report.actions++;}
async function calculate(){await stage('material');await click('#calculate');const s=await snapshot();assert.ok(s,await p.locator('#input-error').textContent());assert.equal(s.orderExportAllowed,false);await saved();return s;}
async function preserved(){assert.equal(await p.locator('#survey-trim').inputValue(),'35');for(const f of ['F1','F2'])for(const side of ['left','right'])assert.equal(await p.locator('#survey-'+f+'-'+side+'-length').inputValue(),'5200');}
async function denied(name){assert.equal(await p.locator('#survey-trim-confirmed').isChecked(),false);await stage('material');await click('#calculate');assert.equal(await snapshot(),null,name);assert.equal(await p.locator('#print-calculation').isDisabled(),true);assert.equal(await p.locator('#schedule tr').count(),0);assert.match(await p.locator('#input-error').textContent(),/подтверд|подрезк/i);await preserved();report.cases.push({name,pass:true});}
async function importObject(project){const previous=await p.locator('#project-current').getAttribute('data-project-id');await click('#project-library-open');await p.locator('#project-file').setInputFiles({name:'survey.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'roofcalc-projects',version:1,projects:[project]}))});report.actions++;await p.waitForFunction(id=>document.querySelector('#project-current').dataset.projectId!==id,previous);await ready();await click('#project-library-close');}
try{
 await p.goto(origin+'/app/');await ready();assert.deepEqual(report.errors,[]);
 await click('#project-library-open');await click('#project-new');await saved();await stage('roof');await set('shape','RECTANGLE');await set('survey-mode','SURVEY');
 for(const f of ['F1','F2']){await set('survey-'+f+'-left-length','5200');await set('survey-'+f+'-right-length','5200');await set('survey-'+f+'-common-start','EAVE_LINE');await set('survey-'+f+'-common-end','RIDGE_AXIS');}
 await set('survey-trim','35');await set('survey-trim-end','UPPER');await confirm();const first=await calculate();assert.equal(first.faces[0].lengthMm,5235);const original=await raw();assert.equal(original.data.survey.version,2);assert.ok(original.data.survey.trimProfileKey);
 await set('mode','MP20');await denied('CUSTOM → MP20 clears approval and old output');await p.screenshot({path:resolve(out,'profile-reconfirmation.png'),fullPage:true});await confirm();await calculate();
 await set('mode','CUSTOM');await denied('MP20 → CUSTOM needs reconfirmation');await confirm();await calculate();
 for(const [id,value]of [['gross-width','1200'],['working-width','1050'],['min-length','500'],['max-length','8000'],['step-length','10']]){await set(id,value);await denied('Changed '+id+' clears approval');await confirm();await calculate();}
 const custom=await raw();await p.reload();await ready();assert.equal(await p.locator('#survey-trim-confirmed').isChecked(),true);assert.ok(await snapshot());assert.deepEqual(await raw(),custom);report.cases.push({name:'Matching saved profile restores approval and unchanged ID/date/CAS revision',pass:true});
 await stage('material');await set('material','METAL_TILE');assert.equal(await p.locator('#survey-trim-confirmed').isChecked(),false);await set('material','PROFILED_SHEET');await denied('Material switch and return cannot resurrect approval');await confirm();await calculate();
 await stage('roof');await set('survey-mode','MANUAL');assert.equal(await p.locator('#survey-trim-confirmed').isChecked(),false);await stage('material');await set('mode','MP20');await stage('roof');await set('survey-mode','SURVEY');await denied('Manual mode/profile change/return cannot resurrect approval');await confirm();await calculate();
 await stage('roof');await p.locator('#survey-trim-confirmed').uncheck();report.actions++;await denied('Explicit refusal preserves observations and allowance, removes output');await confirm();await calculate();
 const approved=await raw();await click('#project-library-open');const download=p.waitForEvent('download');await click('#project-export');const archive=JSON.parse(await readFile(await(await download).path(),'utf8'));assert.deepEqual(archive.projects[0],approved);await click('#project-library-close');await importObject(archive.projects[0]);assert.equal(await p.locator('#survey-trim-confirmed').isChecked(),true);assert.ok(await snapshot());report.cases.push({name:'Bound approval and exact raw observations survive JSON round-trip',pass:true});
 const mismatch=structuredClone(approved);mismatch.data.fields.mode='CUSTOM';await importObject(mismatch);await denied('Import with mismatched actual profile cannot reuse bound approval');await saved();await p.reload();await ready();await denied('Opening stored mismatch still refuses approval');
 const legacy=structuredClone(original);legacy.data.survey.version=1;delete legacy.data.survey.trimProfileKey;legacy.data.survey.trimConfirmed=true;await importObject(legacy);await denied('Legacy survey v1 boolean is read safely but requires fresh approval');await confirm();await calculate();
 const bound=await raw();report.storage=await p.evaluate(async source=>{
   const {openProjectStore}=await import('./prototype/project-store.mjs'),{calculateSurveyDraft}=await import('./prototype/survey-draft.mjs'),{draftDefaults}=await import('./prototype/rectangular-draft.mjs');
   const name='p1-storage-'+crypto.randomUUID(),a=await openProjectStore({name}),b=await openProjectStore({name});
   const oldData={...source.data};delete oldData.survey;const old=await a.create({name:'v1',data:oldData});const created=await a.save({...old,schemaVersion:2,data:source.data});
   const before=await b.get(created.id),changed=structuredClone(before);changed.data.fields.mode=changed.data.fields.mode==='CUSTOM'?'MP20':'CUSTOM';const updated=await a.save(changed,before.revision);
   let conflict=false;try{await b.save({...before,name:'stale'},before.revision);}catch(e){conflict=e.code==='CONFLICT';}if(!conflict)throw Error('CAS lost');
   const backup=await a.exportLegacyProjects();if(backup.length!==1||backup[0].id!==old.id||updated.id!==old.id||updated.createdAt!==old.createdAt)throw Error('Identity or v1 backup changed');
   let refused=false;try{const fields=updated.data.fields;calculateSurveyDraft({...draftDefaults,profile:fields.mode,grossWidthMm:fields['gross-width'],workingWidthMm:fields['working-width'],minMm:fields['min-length'],maxMm:fields['max-length'],stepMm:fields['step-length']},updated.data.survey);}catch(e){refused=/Повторно проверьте/.test(e.message);}if(!refused)throw Error('Stored stale approval accepted');
   const expected=JSON.stringify(updated);a.close();b.close();const reopened=await openProjectStore({name});if(JSON.stringify(await reopened.get(updated.id))!==expected)throw Error('Reopen changed data');reopened.close();
   await new Promise((ok,no)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=ok;r.onerror=()=>no(r.error);});return {CAS:true,identityAndDates:true,v1Backup:true,reopenExact:true,staleApprovalRejected:true};
 },bound);
 report.buildVersion=await p.locator('meta[name="roof-build"]').getAttribute('content');assert.equal(report.buildVersion,JSON.parse(await readFile(resolve(out,'build.json'),'utf8')).version);assert.deepEqual(report.errors,[]);report.status='PASS';
}catch(e){report.status='FAIL';report.failure=e.stack;await p.screenshot({path:resolve(out,'failure.png'),fullPage:true}).catch(()=>{});throw e;}
finally{report.durationMs=performance.now()-start;await writeFile(resolve(out,'trim-browser.json'),JSON.stringify(report,null,2)+'\n');await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify({status:report.status,cases:report.cases.length,actions:report.actions,storage:report.storage,durationMs:report.durationMs}));
