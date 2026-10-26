// Development evidence only. Uses a locally installed Playwright, never shipped.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir,cp,utimes} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve(process.argv[2]),host=resolve(out,'hosting');
await mkdir(host,{recursive:true});
await cp(resolve('verification/stage14/app'),host,{recursive:true});await cp(resolve('verification/stage14/app'),resolve(host,'app'),{recursive:true});
const port=4189,origin=process.env.STATIC_TEST_ORIGIN || 'http://127.0.0.1:'+port;
const server=process.env.STATIC_TEST_ORIGIN?null:spawn(process.env.PYTHON_EXE || 'python',['-m','http.server',String(port),'--bind','127.0.0.1','--directory',host],{stdio:['ignore','pipe','pipe'],windowsHide:true});
let serverErrors='';server?.stderr.on('data',b=>{serverErrors+=b;});server?.on('error',e=>{serverErrors+=e.message;});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
for(let i=0;i<150;i++){try{if((await fetch(origin)).ok)break;}catch(e){if(i===149)serverErrors+=' '+e.message+' '+e.cause?.message;}if(i===149){server?.kill();throw new Error('STATIC_SERVER_UNAVAILABLE '+serverErrors);}await wait(100);}
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const report={browser:browser.version(),server:'Python standard-library http.server, no Node preview routes',cases:[],external:[],pageErrors:[],screenshots:[]};
const originalWorker=await readFile('verification/stage14/app/sw.js','utf8');
const originalBuild=JSON.parse(originalWorker.match(/const BUILD = (.*);/)[1]);
const originalIndex=await readFile('verification/stage14/app/index.html','utf8');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let stageClock=Date.now();
async function poll(page,predicate,arg) {
  for(let i=0;i<150;i++){if(await page.evaluate(predicate,arg))return;await wait(100);}
  throw new Error('Browser lifecycle condition did not settle');
}
async function stageVersion(dir,tag,{broken=false}={}) {
  const version=hash(originalBuild.version+tag).slice(0,24);
  const html=originalIndex.replace(originalBuild.version,version)+'\n<!-- '+tag+' -->';
  await writeFile(resolve(dir,'index.html'),html);
  const build=structuredClone(originalBuild);build.version=version;
  build.resources.find(r=>r.path==='index.html').sha256=hash(html);
  if(broken)build.resources.find(r=>r.path==='icons/roof-512.png').sha256='0'.repeat(64);
  await writeFile(resolve(dir,'sw.js'),originalWorker.replace(/const BUILD = .*;/,'const BUILD = '+JSON.stringify(build)+';'));
  // Standard http.server uses second-resolution Last-Modified. Model distinct
  // deployment times so conditional SW requests cannot get a false 304.
  stageClock+=2000;await utimes(resolve(dir,'sw.js'),new Date(stageClock),new Date(stageClock));
  return version;
}
async function ready(page) {
  await page.waitForFunction(()=>document.querySelector('#offline-state')?.textContent.includes('Готово к работе'),{timeout:20000});
  await page.reload();await page.waitForFunction(()=>navigator.serviceWorker.controller && window.physicalSnapshot);
}
async function calc(page,family,material='PROFILED_SHEET') {
  await page.locator('button[data-stage="roof"]').click();await page.locator('#family').selectOption(family);
  await page.locator('button[data-stage="material"]').click();await page.locator('#material').selectOption(material);
  await page.locator('#cover-endLapMm').fill('200');
  if(material==='METAL_TILE') {
    await page.locator('#metal-maxMm').evaluate(n=>n.closest('details').open=true);
    await page.locator('#metal-allowLowerTrim').evaluate(n=>n.closest('details').open=true);
    for(const [id,v]of [['metal-minMm','500'],['metal-maxMm','3000'],['metal-orderLengthStepMm','10'],['metal-orderLengthOriginMm','0']])await page.locator('#'+id).fill(v);
    for(const id of ['metal-allowLowerTrim','metal-allowUpperTrim'])await page.locator('#'+id).selectOption('YES');
    await page.locator('#cover-metalJoint').evaluate(n=>n.closest('details').open=true);
    await page.locator('#cover-metalJoint').selectOption('ALIGNED_MODULE_STARTS');
  } else {
    await page.locator('#min-length').evaluate(n=>n.closest('details').open=true);
    for(const [id,v]of [['min-length','500'],['max-length','3000'],['step-length','10']])await page.locator('#'+id).fill(v);
  }
  await page.locator('#calculate').click();
  const snapshot=await page.evaluate(()=>window.physicalSnapshot);
  assert.ok(snapshot,await page.locator('#explanation').textContent());assert.equal(snapshot.orderExportAllowed,false);assert.ok(snapshot.joints.length>0);
  assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),snapshot.schedule.map(r=>r.id));
  assert.deepEqual((await page.locator('#drawing svg [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),snapshot.schedule.map(r=>r.id).sort());
  assert.equal(await page.locator('#drawing [data-joint-id]').count(),snapshot.joints.length);
  return snapshot;
}
try {
 for(const mount of ['/','/app/']) {
  const dir=mount==='/'?host:resolve(host,'app'),url=origin+mount;
  const ctx=await browser.newContext({viewport:{width:1440,height:1000}});let page=await ctx.newPage();
  const trace=await ctx.newCDPSession(page);await trace.send('ServiceWorker.enable');
  trace.on('ServiceWorker.workerVersionUpdated',e=>{report.lifecycle??=[];report.lifecycle.push({mount,versions:e.versions});});
  trace.on('ServiceWorker.workerErrorReported',e=>{report.workerErrors??=[];report.workerErrors.push({mount,error:e.errorMessage.errorMessage});});
  ctx.on('request',r=>{if(new URL(r.url()).origin!==origin)report.external.push(r.url());});
  page.on('pageerror',e=>report.pageErrors.push(e.message));
  await page.goto(url);await ready(page);
  const mime={};for(const path of ['prototype/cover-layout.mjs','manifest.webmanifest','icons/roof-192.png']){const response=await page.request.get(url+path);assert.equal(response.status(),200);mime[path]=response.headers()['content-type'];}
  for(const path of ['PROJECT_CONTEXT.md','ROOF_GEOMETRY_ORACLES.json','.git/HEAD','.env','verification/cover.rar','prototype/cover-layout.test.mjs'])assert.equal((await page.request.get(url+path)).status(),404);
  const baselineVersion=await page.locator('meta[name="roof-build"]').getAttribute('content');
  for(const family of ['S19','S20','S11','S12','S13']) {const s=await calc(page,family);report.cases.push({mount,family,material:s.material,sheets:s.schedule.length,joints:s.joints.length});}
  // Full cold page navigation in an offline browser context after closing its page.
  await ctx.setOffline(true);await page.close();page=await ctx.newPage();await page.goto(url);await page.waitForFunction(()=>window.physicalSnapshot);
  for(const material of ['PROFILED_SHEET','METAL_TILE'])for(const family of ['S19','S11']) {
    const s=await calc(page,family,material);
    await page.locator('button[data-view="layout"]').click();
    const id=s.schedule[0].id;await page.locator('#drawing [data-sheet-id="'+id+'"]').click();assert.match(await page.locator('#selection').textContent(),new RegExp(id));
    await page.evaluate(async base=>{const {renderPrint}=await import(base+'prototype/cover-print.mjs');renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));},mount);
    assert.equal(await page.locator('#cover-print-root .print-schedule tbody tr').count(),s.schedule.length);
    assert.equal(await page.locator('#cover-print-root [data-joint-id]').count(),s.joints.length);
    report.cases.push({mount,offline:true,family,material,sheets:s.schedule.length,joints:s.joints.length,selection:true,print:true});
  }
  // Missing one cache entry: honest offline status, then same-version online repair.
  await page.evaluate(async()=>{const name=(await caches.keys()).find(n=>n.endsWith(document.querySelector('meta[name="roof-build"]').content));const cache=await caches.open(name);await cache.delete(new URL('prototype/cover-layout.mjs',location.href));});
  await ctx.setOffline(true);await page.locator('.delivery-panel summary').click();await page.locator('#offline-retry').click();
  await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('пока не готова'));
  await ctx.setOffline(false);await page.locator('#offline-retry').click();await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('Готово'));
  // Complete eviction also reports false, then recovers without pretending readiness.
  await ctx.setOffline(true);
  await page.evaluate(async()=>{const name=(await caches.keys()).find(n=>n.endsWith(document.querySelector('meta[name="roof-build"]').content));await caches.delete(name);});
  await page.locator('#offline-retry').click();await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('пока не готова'));
  await ctx.setOffline(false);await page.locator('#offline-retry').click();await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('Готово'));
  const before=await page.evaluate(()=>JSON.stringify(window.physicalSnapshot));
  await stageVersion(dir,'failed-update',{broken:true});
  const failedInstall=await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();const result=new Promise(resolve=>reg.addEventListener('updatefound',()=>{const worker=reg.installing;worker.addEventListener('statechange',()=>{if(worker.state==='redundant'||worker.state==='installed')resolve(worker.state);});},{once:true}));await reg.update();return result;});
  assert.equal(failedInstall,'redundant');
  assert.equal(await page.locator('meta[name="roof-build"]').getAttribute('content'),baselineVersion);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.physicalSnapshot)),before);
  const cacheAfterFailure=await page.evaluate(async({scope,version})=>{
    const prefix='roof-static-'+encodeURIComponent(scope)+'-',names=(await caches.keys()).filter(n=>n.startsWith(prefix));
    const baseline=await caches.open(prefix+version),entries=await baseline.keys();
    const partial=[];for(const name of names.filter(n=>n!==prefix+version)){const cache=await caches.open(name);partial.push(Boolean(await cache.match(new URL('.offline-complete',location.href))));}
    return {baselineEntries:entries.length,partialReady:partial,waiting:Boolean((await navigator.serviceWorker.getRegistration()).waiting)};
  },{scope:mount,version:baselineVersion});
  // Chrome can immediately retry a failed install after navigation/update jobs.
  // An in-progress staging cache is allowed; a partial cache must never be ready.
  assert.equal(cacheAfterFailure.baselineEntries,originalBuild.resources.length+1);
  assert.ok(cacheAfterFailure.partialReady.every(ready=>!ready));assert.equal(cacheAfterFailure.waiting,false);
  await ctx.setOffline(true);await page.reload();await page.waitForFunction(()=>window.physicalSnapshot);assert.equal(await page.locator('meta[name="roof-build"]').getAttribute('content'),baselineVersion);
  await ctx.setOffline(false);await calc(page,'S19');
  await poll(page,()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены');
  const savedProjects=await page.evaluate(async()=>{const s=await (await import('./prototype/project-store.mjs')).openProjectStore();try{return await s.exportProjects();}finally{s.close();}});
  const activeSnapshot=await page.evaluate(()=>JSON.stringify(window.physicalSnapshot));
  const next=await stageVersion(dir,'successful-update');
  await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
  // This bundled Playwright resolves async waitForFunction predicates too early;
  // explicit awaited evaluate polling observes the real browser lifecycle.
  await poll(page,async()=>Boolean((await navigator.serviceWorker.getRegistration()).waiting));
  assert.equal(await page.locator('meta[name="roof-build"]').getAttribute('content'),baselineVersion);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.physicalSnapshot)),activeSnapshot);
  const updateState=await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {waiting:r.waiting?.state,active:r.active?.state,installing:r.installing?.state,controlled:!!navigator.serviceWorker.controller};});
  assert.equal(updateState.waiting,'installed',JSON.stringify(updateState));
  // Even a reload uses the old coherent version while its client remains open.
  await page.reload();assert.equal(await page.locator('meta[name="roof-build"]').getAttribute('content'),baselineVersion);
  await page.close();
  page=await ctx.newPage();await wait(500);await page.goto(url);await page.waitForFunction(v=>document.querySelector('meta[name="roof-build"]')?.content===v,next);
  await page.waitForFunction(()=>window.physicalSnapshot);
  assert.ok((await page.evaluate(()=>caches.keys())).length>=2);
  await poll(page,()=>!document.querySelector('.controls').inert);
  assert.deepEqual(await page.evaluate(async()=>{const s=await (await import('./prototype/project-store.mjs')).openProjectStore();try{return await s.exportProjects();}finally{s.close();}}),savedProjects);
  report.cases.push({mount,projectRecordsPreservedAcrossServiceWorkerUpdate:savedProjects.length});
  // Cache-first allowlist cannot answer unrelated navigation, even inside SW scope.
  for(const path of ['account','billing','api/private','elsewhere.html'])assert.equal(await page.evaluate(async path=>(await fetch(path)).status,path),404);
  report.cases.push({mount,mime,partialUpdate:'old retained',update:'waited for closed clients',eviction:'detected and repaired',unrelated:'404, never app shell'});
  await ctx.close();
 }
 const unsupported=await browser.newContext();
 await unsupported.addInitScript(()=>Object.defineProperty(navigator,'serviceWorker',{value:undefined,configurable:true}));
 const limited=await unsupported.newPage();limited.on('pageerror',e=>report.pageErrors.push(e.message));
 await limited.goto(origin+'/app/');await limited.waitForFunction(()=>document.querySelector('#offline-state')?.textContent.includes('недоступна'));
 await limited.evaluate(()=>{dispatchEvent(new Event('focus'));dispatchEvent(new Event('online'));});
 assert.equal(await limited.locator('#offline-retry').isDisabled(),true);assert.ok(await limited.evaluate(()=>window.physicalSnapshot));
 report.cases.push({unsupportedServiceWorker:'honest message; focus safe; local calculation available'});await unsupported.close();
 assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);
} finally {await browser.close();server?.kill();await writeFile(resolve(out,'browser-results.json'),JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify({cases:report.cases.length,external:report.external,pageErrors:report.pageErrors}));
