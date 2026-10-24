// Small critical E2E set, real Playwright actions, isolated synthetic records.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const start=performance.now(),out=resolve('verification/stage11'),origin='http://127.0.0.1:4197';
await mkdir(out,{recursive:true});let hosting=resolve(out,'accepted');
const report={status:'RUNNING',cases:[],errors:[],external:[],actions:0};
const server=createServer(async(req,res)=>{let path=req.url.split('?')[0].replace(/^\/app\//,'/');if(path==='/')path='/index.html';if(!/^\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..')){res.writeHead(404).end();return;}try{const bytes=await readFile(resolve(hosting,'.'+path));res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',path.endsWith('.html')?'text/html':/\.(?:mjs|js)$/.test(path)?'text/javascript':path.endsWith('.png')?'image/png':'application/json');res.end(bytes);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4197,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});report.browser=browser.version();
const ctx=await browser.newContext({viewport:{width:1440,height:1000}});ctx.on('page',p=>p.on('pageerror',e=>report.errors.push(e.message)));ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))report.external.push(r.url());});
let p=await ctx.newPage();
async function click(selector){report.actions++;await p.locator(selector).click();}
async function set(id,value){const n=p.locator('#'+id);await n.evaluate(n=>{for(let x=n.parentElement;x;x=x.parentElement)if(x.tagName==='DETAILS')x.open=true;});report.actions++;if(await n.evaluate(n=>n.tagName==='SELECT'))await n.selectOption(value);else await n.fill(value);assert.equal(await n.inputValue(),value);}
async function ready(){await p.waitForFunction(()=>!document.querySelector('.controls').inert);}
async function saved(){await p.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены');}
async function raw(){return p.evaluate(async()=>{const s=await(await import('./prototype/project-store.mjs')).openProjectStore();try{return await s.get(await s.getLastId());}finally{s.close();}});}
async function library(){if(!await p.locator('#project-library').evaluate(n=>n.open))await click('#project-library-open');}
async function closeLibrary(){if(await p.locator('#project-library').evaluate(n=>n.open))await click('#project-library-close');}
async function stage(name){await closeLibrary();await click('button[data-stage="'+name+'"]');}
async function snapshot(){return p.evaluate(()=>window.physicalSnapshot);}
async function calculate(){await stage('material');await click('#calculate');const s=await snapshot();assert.ok(s,await p.locator('#input-error').textContent());assert.equal(s.orderExportAllowed,false);assert.equal(s.validation.materialBalanceProven,true);return s;}
async function views(s){
 await stage('result');await click('button[data-view="layout"]');const ids=s.schedule.map(r=>r.id).sort();
 assert.deepEqual((await p.locator('#drawing [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),ids);
 await click('button[data-view="schedule"]');assert.deepEqual((await p.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),ids);
 await p.evaluate(async()=>{const {renderPrint}=await import('./prototype/cover-print.mjs');renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
 assert.deepEqual((await p.locator('#cover-print-root .print-schedule tbody tr td:first-child').evaluateAll(ns=>ns.map(n=>n.textContent.split(' / ')[0]))).sort(),ids);
}
async function configure(family,material){await stage('roof');await set('family',family);await set('connected-L',family==='S13'?'12001':'12000');await set('connected-W','8001');await set('connected-h','3000');if(family==='S11')await set('connected-a','3000');await stage('material');await set('material',material);await set('cover-eave','50');await set('cover-endLapMm','200');if(material==='PROFILED_SHEET'){for(const [id,v]of [['min-length','500'],['max-length','3000'],['step-length','10']])await set(id,v);}else{for(const [id,v]of [['metal-minMm','500'],['metal-maxMm','3000'],['metal-orderLengthStepMm','10'],['metal-orderLengthOriginMm','0'],['metal-allowLowerTrim','YES'],['metal-allowUpperTrim','YES'],['cover-metalJoint','ALIGNED_MODULE_STARTS']])await set(id,v);}}
try{
 await p.goto(origin+'/app/');await ready();await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('Готово'));await p.reload();await ready();await p.waitForFunction(()=>navigator.serviceWorker.controller);
 assert.equal(await p.locator('meta[name="roof-build"]').getAttribute('content'),'afac4e74fd123e9fc89817bf');
 await library();await click('#project-new');await saved();await set('project-name','Stage11 update preservation');await stage('roof');await set('family','S11');await stage('material');const oldSnapshot=await calculate();await saved();const oldProject=await raw();
 hosting=resolve('dist');await p.evaluate(async()=>{await(await navigator.serviceWorker.getRegistration()).update();});
 await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();if(r.waiting)return;const sw=r.installing;if(!sw)throw Error('No waiting/installing worker');await new Promise((ok,no)=>{sw.addEventListener('statechange',()=>{if(sw.state==='installed')ok();if(sw.state==='redundant')no(Error('Update redundant'));});});});
 assert.equal(await p.locator('meta[name="roof-build"]').getAttribute('content'),'afac4e74fd123e9fc89817bf');assert.deepEqual(await snapshot(),oldSnapshot);assert.deepEqual((await raw()).data,oldProject.data);
 await p.close();p=await ctx.newPage();await p.goto(origin+'/app/');await ready();const finalVersion=JSON.parse(await readFile(out+'/build.json','utf8')).version;await p.waitForFunction(v=>document.querySelector('meta[name="roof-build"]').content===v,finalVersion);assert.deepEqual((await raw()).data,oldProject.data);assert.deepEqual(await snapshot(),oldSnapshot);report.cases.push({name:'Actual stage10 to stage11 SW update waits for client close; saved object and even snapshot identical',pass:true});
 for(const family of ['S11','S13'])for(const material of ['PROFILED_SHEET','METAL_TILE']){
   await library();await click('#project-new');await saved();await set('project-name',family+' odd '+material);await configure(family,material);const s=await calculate();assert.ok(s.joints.length>0);await saved();const record=await raw();assert.equal(record.data.fields['connected-W'],'8001');assert.equal(s.geometryInput.model.vertices[family==='S13'?'A':'R0'][1],4000.5);await views(s);
   await library();await click('#project-copy');await saved();const copy=await raw();assert.notEqual(copy.id,record.id);assert.deepEqual(copy.data,record.data);assert.deepEqual(await snapshot(),s);
   const download=p.waitForEvent('download');await click('#project-export');const file=await download,archive=JSON.parse(await readFile(await file.path(),'utf8'));assert.deepEqual(archive.projects[0].data,record.data);
   report.actions++;await p.locator('#project-file').setInputFiles({name:'odd.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(archive))});await p.waitForFunction(id=>document.querySelector('#project-current').dataset.projectId!==id,copy.id);await ready();await saved();assert.deepEqual((await raw()).data,record.data);assert.deepEqual(await snapshot(),s);
   await p.close();p=await ctx.newPage();await p.goto(origin+'/app/');await ready();await saved();assert.deepEqual((await raw()).data,record.data);assert.deepEqual(await snapshot(),s);await views(s);
   await stage('roof');await set('connected-W','8002');assert.equal(await snapshot(),null);assert.equal(await p.locator('#print-calculation').isDisabled(),true);assert.equal(await p.locator('#cover-print-root .print-schedule tbody tr').count(),0);await stage('material');const changed=await calculate();assert.equal(changed.calculationInput.roof.params.W,'8002');await stage('roof');await set('connected-W','8001');await stage('material');assert.deepEqual(await calculate(),s);
   report.cases.push({name:family+' '+material+': exact raw, compound, SVG/schedule/print IDs, autosave, copy, JSON, close/reopen, stale invalidation',sheets:s.schedule.length,joints:s.joints.length,pass:true});
 }
 // Manual old releases are retained on geometry edit; Cancel must change no data.
 await stage('roof');await set('family','S11');await set('connected-L','12000');await set('connected-W','8000');await stage('material');await set('material','PROFILED_SHEET');
 await p.getByRole('button',{name:'Задать параметры каждого ската',exact:true}).click();report.actions++;
 const oldF1=await p.locator('#cover-F1-eaveMm').inputValue();await set('cover-F1-eaveMm',String(Number(oldF1)+1));await set('cover-F1-eaveMm',oldF1);await calculate();await saved();const manual=(await raw()).data.cover;
  await stage('roof');await set('connected-W','8001');await stage('material');await click('#calculate');assert.equal(await snapshot(),null);await saved();await click('#cover-reconcile');
  const expected=await p.evaluate(async()=>{const f=id=>document.getElementById(id).value;const {connectedDefaults}=await import('./prototype/connected-roof-draft.mjs');const roof={...connectedDefaults,template:'S11',params:Object.fromEntries(['L','W','h','a'].map(k=>[k,f('connected-'+k)]))};return (await import('./prototype/required-cover.mjs')).boundaryFromEave(roof,f('cover-eave'),f('cover-ridge'));});
 const short=await p.locator('#cover-reconcile-dialog > ul').textContent();assert.match(short,/≈/);assert.doesNotMatch(short,/\d[,.]\d{3}/);const full=await p.locator('#cover-reconcile-dialog details ul').textContent();for(const v of Object.values(expected.faces))assert.ok(full.includes(v.eaveMm));
 for(const width of [1440,390,320]){await p.setViewportSize({width,height:900});await p.locator('#cover-reconcile-dialog').screenshot({path:resolve(out,'reconcile-'+width+'.png')});assert.equal(await p.locator('#cover-reconcile-dialog').evaluate(n=>n.scrollWidth>n.clientWidth),false);await p.locator('#cover-reconcile-dialog summary').click();report.actions++;await p.locator('#cover-reconcile-dialog').screenshot({path:resolve(out,'reconcile-exact-'+width+'.png')});await p.locator('#cover-reconcile-dialog summary').click();report.actions++;}
 await p.getByRole('button',{name:'Отмена',exact:true}).click();report.actions++;await saved();assert.deepEqual((await raw()).data.cover,manual);
 await click('#cover-reconcile');await click('#cover-reconcile-apply');await saved();const applied=(await raw()).data.cover;assert.deepEqual(applied.values,expected.faces);assert.equal(applied.expanded,false);assert.notEqual(applied.values.F2.eaveMm,Number(expected.faces.F2.eaveMm).toFixed(2));await calculate();
 report.cases.push({name:'1440/390/320 readable preview, ≈, accessible full values; Cancel preserves manual data; Apply byte-equal to unrounded boundary strings',expected,applied,pass:true});
  await stage('material');await p.getByRole('button',{name:'Задать параметры каждого ската',exact:true}).click();report.actions++;await set('cover-F1-eaveMm','');await set('cover-F2-eaveMm','abc');await set('cover-F3-eaveMm','0x10');await set('cover-F4-eaveMm','1e-400');await saved();const invalid=(await raw()).data.cover;
  await p.getByRole('button',{name:'Общий выпуск по карнизам',exact:true}).click();report.actions++;assert.match(await p.locator('#cover-reconcile-dialog > ul').textContent(),/не задано/);assert.match(await p.locator('#cover-reconcile-dialog > ul').textContent(),/некорректное значение/);assert.doesNotMatch(await p.locator('#cover-reconcile-dialog > ul').textContent(),/NaN/);await p.getByRole('button',{name:'Отмена',exact:true}).click();report.actions++;await saved();assert.deepEqual((await raw()).data.cover,invalid);
  await p.getByRole('button',{name:'Общий выпуск по карнизам',exact:true}).click();report.actions++;await click('#cover-reconcile-apply');await saved();assert.deepEqual((await raw()).data.cover,applied);report.cases.push({name:'Blank / invalid manual releases are explicit in preview; Cancel preserves invalid draft; Apply uses full values',pass:true});
 await ctx.setOffline(true);await p.reload();await ready();await saved();assert.ok(await snapshot());assert.deepEqual((await raw()).data.cover,applied);await calculate();report.cases.push({name:'Offline reload restores odd dimensions and exact releases, recomputes layout',pass:true});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{report.durationMs=performance.now()-start;await writeFile(out+'/browser.json',JSON.stringify(report,null,2)+'\n');await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify({status:report.status,cases:report.cases.length,actions:report.actions,durationMs:report.durationMs}));
