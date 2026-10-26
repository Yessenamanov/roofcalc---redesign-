// Isolated real Chrome user actions against the packaged PWA, no user profile.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage15-1/legacy'),app=resolve(out,'../app'),origin='http://127.0.0.1:4318',start=performance.now();
await mkdir(out,{recursive:true});
const report={cases:[],actions:0,errors:[],external:[],status:'RUNNING'};
const server=createServer(async(req,res)=>{let path=req.url.split('?')[0];if(path==='/app/')path='/app/index.html';if(!/^\/app\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();try{const body=await readFile(resolve(app,path.slice(5)));res.setHeader('Content-Type',path.endsWith('.html')?'text/html':/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.png')?'image/png':'application/json');res.end(body);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4318,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});report.browser=browser.version();
const ctx=await browser.newContext({viewport:{width:1440,height:1000}});ctx.on('page',p=>p.on('pageerror',e=>report.errors.push(e.message)));ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))report.external.push(r.url());});
let p=await ctx.newPage();p.setDefaultTimeout(10000);
const snap=()=>p.evaluate(()=>window.physicalSnapshot);
async function click(selector){report.actions++;await p.locator(selector).click();}
async function set(id,v){const n=p.locator('#'+id);await n.evaluate(n=>{for(let e=n.parentElement;e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;});report.actions++;if(await n.evaluate(n=>n.tagName==='SELECT'))await n.selectOption(v);else await n.fill(v);}
async function ready(){p.setDefaultTimeout(10000);await p.waitForFunction(()=>document.querySelector('#project-save-state')&&!document.querySelector('.controls').inert);}
async function saved(){await p.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены');}
async function library(){if(!await p.locator('#project-library').evaluate(n=>n.open))await click('#project-library-open');}
async function closeLibrary(){if(await p.locator('#project-library').evaluate(n=>n.open))await click('#project-library-close');}
async function stage(s){await closeLibrary();await click('button[data-stage="'+s+'"]');}
async function raw(){return p.evaluate(async()=>{const {openProjectStore}=await import('./prototype/project-store.mjs');const db=await openProjectStore();try{return await db.get(await db.getLastId());}finally{db.close();}});}
async function calculate(){await stage('material');await click('#calculate');const s=await snap();assert.ok(s,await p.locator('#explanation').textContent());assert.equal(s.orderExportAllowed,false);return s;}
async function screenshot(name){if(/roof|material/.test(name))await p.locator('.controls').evaluate(n=>n.scrollTop=0);await p.screenshot({path:resolve(out,name+'.png'),fullPage:true});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,name+' horizontal overflow');}
try{
 await p.goto(origin+'/app/');await ready();
 async function preview(name){await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));const current=await snap();assert.ok(current);const cells=await p.locator('#cover-print-root .print-schedule tbody tr').evaluateAll(ns=>ns.map(tr=>[...tr.cells].map(td=>td.textContent)));assert.equal(cells.length,current.schedule.length);const f=(n,d)=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:d}).format(n);for(const row of current.schedule){const c=cells.find(c=>c[0].split(' / ')[0]===row.id);assert.ok(c,row.id);assert.equal(c[2],f(row.widthMm,3));assert.equal(c[3],f(row.lengthMm,6));}assert.match(await p.locator('#cover-print-root').textContent(),/Заказный экспорт запрещён/);assert.equal(current.orderExportAllowed,false);report.cases.push({name,sheets:cells.length,printRowLengthsAndWidths:true,preliminary:true,pass:true});}
 for(const family of ['S19','S20','S11','S12','S13'])for(const material of ['PROFILED_SHEET','METAL_TILE'])for(const compound of [false,true]){
  await stage('material');await set('material','PROFILED_SHEET');await stage('roof');await set('shape','CONNECTED');await set('family',family);await stage('material');await set('material',material);await set('cover-eave','0');if(await p.locator('#cover-ridge').isVisible())await set('cover-ridge','0');await set('cover-mode',compound?'AUTO':'WHOLE');await set('cover-endLapMm','200');await set('cover-maxParts','4');
  if(material==='PROFILED_SHEET'){await set('min-length','500');await set('max-length',compound?'3000':'12000');await set('step-length','10');}else for(const[id,v]of [['metal-minMm','500'],['metal-maxMm',compound?'3000':'12000'],['metal-orderLengthStepMm','10'],['metal-orderLengthOriginMm','0'],['metal-allowLowerTrim','YES'],['metal-allowUpperTrim','YES'],['cover-metalJoint','ALIGNED_MODULE_STARTS']])await set(id,v);
  await calculate();await preview(family+' '+material+' '+(compound?'compound':'whole'));
 }
 await stage('material');await set('material','PROFILED_SHEET');await set('max-length','8000');await stage('roof');await set('shape','TRAPEZOID');await calculate();await preview('Trapezoid');await stage('roof');await set('shape','RECTANGLE');await set('survey-mode','MANUAL');await calculate();await preview('Manual rectangles');await stage('roof');await set('survey-mode','SURVEY');for(const f of ['F1','F2']){for(const side of ['left','right'])await set('survey-'+f+'-'+side+'-length','5000');await set('survey-'+f+'-common-start','EAVE_LINE');await set('survey-'+f+'-common-end','RIDGE_AXIS');}await calculate();await preview('Survey rectangles');await stage('roof');await set('width','11001');assert.equal(await p.locator('#cover-print-root').count(),0);assert.equal(await p.locator('#print-calculation').isDisabled(),true);report.buildVersion=await p.locator('meta[name="roof-build"]').getAttribute('content');assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='PASS';

}catch(e){report.status='FAIL';report.failure=e.stack;throw e;}finally{report.durationMs=performance.now()-start;await writeFile(resolve(out,'print-matrix.json'),JSON.stringify(report,null,2));await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify({status:report.status,cases:report.cases.length}));
