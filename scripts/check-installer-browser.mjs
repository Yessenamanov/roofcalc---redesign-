// Focused installer corrective E2E. Real Chrome, isolated synthetic data only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/installer');await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
const page=await context.newPage(),report={browser:browser.version(),cases:[],external:[],errors:[]};
context.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:4174'))report.external.push(r.url());});page.on('pageerror',e=>report.errors.push(e.message));
async function set(id,value){const n=page.locator('#'+id);await n.evaluate(n=>{for(let p=n.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});if(await n.evaluate(n=>n.tagName==='SELECT'))await n.selectOption(value);else await n.fill(value);assert.equal(await n.inputValue(),value);}
async function stage(s){await page.locator('button[data-stage="'+s+'"]').click();}
async function calc(){await page.locator('#calculate').click();return page.evaluate(()=>window.physicalSnapshot);}
async function saved(){await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены');}
async function raw(){return page.evaluate(async()=>{const s=await(await import('./prototype/project-store.mjs')).openProjectStore();try{return s.get(await s.getLastId());}finally{s.close();}});}
try{
 await page.goto('http://127.0.0.1:4174/app/');await page.waitForFunction(()=>!document.querySelector('.controls').inert);
 assert.equal(await page.locator('#project-library').evaluate(n=>n.open),false);
 await set('family','S20');await stage('material');await set('cover-eave','50');assert.ok(await calc());
 // Merely inspecting automatic values cannot turn them into stale manual values.
 await page.getByRole('button',{name:'Задать параметры каждого ската',exact:true}).click();
 for(const value of ['12001','11999','12000']){await stage('roof');await set('connected-L',value);await stage('material');const s=await calc();assert.ok(s,await page.locator('#explanation').textContent());assert.equal(s.orderExportAllowed,false);await saved();assert.equal((await raw()).data.cover.expanded,false);}
 report.cases.push({name:'S20 common release ±1 mm including expanded derived settings',result:'PASS'});
 // A deliberate per-face edit, even to the same numeric release, is manual.
 const oldF1=await page.locator('#cover-F1-eaveMm').inputValue();await set('cover-F1-eaveMm',String(Number(oldF1)+1));await set('cover-F1-eaveMm',oldF1);assert.ok(await calc());await saved();const manual=(await raw()).data.cover;await stage('roof');await set('connected-W','8001');await stage('material');
 assert.equal(manual.expanded,true);assert.equal(await calc(),null);assert.match(await page.locator('#input-error').textContent(),/Не совпадают карнизные свесы/);assert.doesNotMatch(await page.locator('#input-error').textContent(),/F1|EDGE|INCOMPATIBLE/);
 assert.equal(await page.locator('#print-calculation').isDisabled(),true);
 await page.locator('#cover-show-settings').click();assert.equal(await page.locator('#cover-F3-eaveMm').inputValue(),manual.values.F3.eaveMm);
 await page.locator('#cover-reconcile').click();assert.equal(await page.locator('#cover-reconcile-dialog').evaluate(n=>n.open),true);
 const preview=await page.locator('#cover-reconcile-dialog ul').textContent();assert.match(preview,/Скат 3/);assert.ok(preview.includes(manual.values.F2.eaveMm));await page.screenshot({path:resolve(out,'reconcile-preview-1440.png')});
 await page.getByRole('button',{name:'Отмена',exact:true}).click();assert.deepEqual((await raw()).data.cover,manual);
 await page.locator('#cover-reconcile').click();await page.locator('#cover-reconcile-apply').click();await saved();assert.equal((await raw()).data.cover.expanded,false);assert.notEqual((await raw()).data.cover.values.F3.eaveMm,manual.values.F3.eaveMm);assert.ok(await calc());
 report.cases.push({name:'previously compatible manual values become incompatible after W +1 mm, human error, preview, cancel, explicit apply',preview,result:'PASS'});
 // Old archive values carry no provenance. Restore must treat them as manual.
 const archived=await raw();archived.data.cover=manual;
 await page.locator('#project-library-open').click();await page.locator('#project-file').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'roofcalc-projects',version:1,projects:[archived]}))});
 await page.waitForFunction(()=>!document.querySelector('.controls').inert&&document.querySelector('#status').dataset.diagnostic==='INCOMPATIBLE_HIP_EAVES');
 await page.locator('#project-library-close').click();assert.deepEqual((await raw()).data.cover,manual);
 await stage('roof');await set('connected-L','12001');await stage('material');assert.equal(await calc(),null);assert.equal(await page.locator('#cover-F3-eaveMm').inputValue(),manual.values.F3.eaveMm);
 report.cases.push({name:'legacy/unknown origin retained after restore and geometry edit',result:'PASS'});
 await page.locator('#cover-reconcile').click();await page.locator('#cover-reconcile-apply').click();await saved();assert.ok(await calc());
 // Shared and temporarily inapplicable dimensions survive family changes.
 await stage('roof');await set('connected-L','12123');await set('connected-r','3999');await set('family','S11');assert.equal(await page.locator('#connected-L').inputValue(),'12123');await set('connected-a','2345');await set('family','S13');assert.equal(await page.locator('#connected-r').inputValue(),'3999');assert.equal(await page.locator('#connected-a').inputValue(),'2345');await set('family','S20');assert.equal(await page.locator('#connected-r').inputValue(),'3999');assert.equal(await page.locator('#connected-L').inputValue(),'12123');await saved();
 const familyDraft=(await raw()).data;await page.reload();await page.waitForFunction(()=>!document.querySelector('.controls').inert);assert.deepEqual((await raw()).data,familyDraft);await set('family','S11');assert.equal(await page.locator('#connected-a').inputValue(),'2345');
 report.cases.push({name:'family changes and reload preserve shared and inapplicable raw dimensions',result:'PASS'});
 // Odd nominal dimensions remain exact strings, with a model-specific refusal.
 for(const family of ['S11','S13']){await stage('roof');await set('family',family);await set('connected-W','8001');await stage('material');assert.equal(await calc(),null);assert.match(await page.locator('#input-error').textContent(),/вычислительной моделью/);assert.equal(await page.locator('#connected-W').inputValue(),'8001');}
 report.cases.push({name:'odd S11/S13 model limitation, exact input, no fake physical impossibility',result:'PASS'});
 await stage('roof');await set('family','S20');await stage('material');assert.ok(await calc());
 await page.evaluate(async()=>{const {renderPrint}=await import('./prototype/cover-print.mjs');renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});assert.ok(await page.locator('#cover-print-root .print-schedule tbody tr').count()>0);
 await stage('roof');await set('connected-L','12123');assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);assert.equal(await page.locator('#cover-print-root .print-schedule tbody tr').count(),0);assert.equal(await page.locator('#print-calculation').isDisabled(),true);await saved();
 report.cases.push({name:'real print DOM is cleared after changed input, stale printing disabled',result:'PASS'});
 const data=(await raw()).data;
 for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:900});await page.screenshot({path:resolve(out,'calculator-'+width+'.png'),fullPage:true});
   await page.locator('#project-library-open').click();assert.equal(await page.evaluate(()=>document.activeElement.id),'project-library-close');assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
   for(let i=0;i<18;i++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.closest('#project-library')!==null),true);}
   await page.locator('.project-content').evaluate(n=>n.scrollTop=n.scrollHeight);const before=await page.evaluate(()=>scrollY);await page.mouse.wheel(0,700);assert.equal(await page.evaluate(()=>scrollY),before);
   await page.locator('.project-content').evaluate(n=>n.scrollTop=0);await page.screenshot({path:resolve(out,'library-'+width+'.png'),fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const box=await page.locator('#project-library-close').boundingBox();assert.ok(box.height>=44&&box.x>=0&&box.x+box.width<=width);
   await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>document.activeElement.id),'project-library-open');assert.equal(await page.evaluate(()=>document.body.style.overflow),'');assert.deepEqual((await raw()).data,data);
   report.cases.push({name:'drawer '+width+' px: modal focus, Escape return, scroll containment, data unchanged',result:'PASS'});
 }
 // A long list scrolls inside the drawer without covering its close affordance.
 await page.evaluate(async()=>{const s=await(await import('./prototype/project-store.mjs')).openProjectStore();const p=await s.get(await s.getLastId());for(let i=0;i<15;i++)await s.create({name:'Проверка '+i+' '+('Длинное название '.repeat(9)),data:p.data});s.close();});
 await page.reload();await page.waitForFunction(()=>!document.querySelector('.controls').inert);await page.locator('#project-library-open').click();assert.equal(await page.locator('#project-list option').count(),17);await page.screenshot({path:resolve(out,'library-long-list-320.png')});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
 report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack;throw error;}
finally{await writeFile(resolve(out,'installer-browser-results.json'),JSON.stringify(report,null,2));await context.close();await browser.close();}
console.log(JSON.stringify({status:report.status,cases:report.cases.length}));
