// Actual Windows Chrome installation in a dedicated persistent browser profile.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const mode=process.argv[2],out=resolve(process.argv[3]);
assert.ok(['prepare','cold'].includes(mode));
const manifestId='http://127.0.0.1:4174/app/';
const buildVersion=(await readFile('dist/index.html','utf8')).match(/name="roof-build" content="([^"]+)"/)[1];
// CacheStorage nests long identifiers. Keep the profile path short on Windows.
const profile=resolve(tmpdir(),'roof-pwa-'+buildVersion.slice(0,8));
const ctx=await chromium.launchPersistentContext(profile,{headless:false,executablePath:process.env.CHROME_EXE || 'C:/Program Files/Google/Chrome/Application/chrome.exe',viewport:{width:1440,height:1000},args:['--no-first-run','--no-default-browser-check',...(mode==='cold'?['--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>']:[])]});
const browser=ctx.browser(),session=await browser.newBrowserCDPSession();
const report={mode,browser:browser.version(),manifestId,profile,cases:[],network:[],errors:[]};
ctx.on('page',p=>p.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());}));
async function appPage() {
  const event=ctx.waitForEvent('page');
  const launch=await session.send('PWA.launch',{manifestId});
  const page=await event;report.launch=launch;
  await page.waitForURL(manifestId);await page.waitForFunction(()=>window.physicalSnapshot);
  return page;
}
async function stage(page,name){await page.locator('button[data-stage="'+name+'"]').click();}
async function calculate(page,family,material) {
  await stage(page,'roof');await page.locator('#family').selectOption(family);await stage(page,'material');await page.locator('#material').selectOption(material);
  await page.locator('#cover-endLapMm').fill('200');
  if(material==='PROFILED_SHEET') {
    await page.locator('#min-length').evaluate(n=>n.closest('details').open=true);
    for(const [id,v]of [['min-length','500'],['max-length','3000'],['step-length','10']])await page.locator('#'+id).fill(v);
  } else {
    for(const id of ['metal-minMm','metal-allowLowerTrim'])await page.locator('#'+id).evaluate(n=>n.closest('details').open=true);
    for(const [id,v]of [['metal-minMm','500'],['metal-maxMm','3000'],['metal-orderLengthStepMm','10'],['metal-orderLengthOriginMm','0']])await page.locator('#'+id).fill(v);
    for(const id of ['metal-allowLowerTrim','metal-allowUpperTrim'])await page.locator('#'+id).selectOption('YES');
    await page.locator('#cover-metalJoint').evaluate(n=>n.closest('details').open=true);
    await page.locator('#cover-metalJoint').selectOption('ALIGNED_MODULE_STARTS');
  }
  await page.locator('#calculate').click();
  const s=await page.evaluate(()=>window.physicalSnapshot);assert.ok(s,await page.locator('#explanation').textContent());assert.equal(s.orderExportAllowed,false);assert.ok(s.joints.length>0);
  assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),s.schedule.map(r=>r.id));
  assert.equal(await page.locator('#drawing [data-sheet-id]').count(),s.schedule.length);
  await page.locator('button[data-view="layout"]').click();await page.locator('#drawing [data-sheet-id="'+s.schedule[0].id+'"]').click();
  assert.match(await page.locator('#selection').textContent(),new RegExp(s.schedule[0].id));
  await page.screenshot({path:resolve(out,'windows-offline-'+family+'-'+material+'.png')});
  await page.evaluate(async()=>{const {renderPrint}=await import('./prototype/cover-print.mjs');renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
  assert.equal(await page.locator('#cover-print-root .print-schedule tbody tr').count(),s.schedule.length);
  assert.equal(await page.locator('#cover-print-root [data-joint-id]').count(),s.joints.length);
  await page.emulateMedia({media:'print'});await page.pdf({path:resolve(out,'offline-'+family+'-'+material+'.pdf'),preferCSSPageSize:true,printBackground:true});await page.emulateMedia({media:'screen'});
  report.cases.push({family,material,sheets:s.schedule.length,joints:s.joints.length,svg:true,selection:true,schedule:true,preliminaryPrint:true});
}
try {
 if(mode==='prepare') {
  const page=ctx.pages()[0];const diagnostic=await ctx.newCDPSession(page);await diagnostic.send('ServiceWorker.enable');diagnostic.on('ServiceWorker.workerErrorReported',e=>{report.errors.push(e.errorMessage.errorMessage);console.log('Service worker error: '+e.errorMessage.errorMessage);});await page.goto(manifestId);
  await page.waitForFunction(()=>document.querySelector('#offline-state')?.textContent.includes('Готово'),null,{timeout:30000});
  await page.reload();await page.waitForFunction(()=>navigator.serviceWorker.controller);
  const pageCDP=await ctx.newCDPSession(page);
  report.manifest=await pageCDP.send('Page.getAppManifest');
  report.installability=await pageCDP.send('Page.getInstallabilityErrors');
  console.log(JSON.stringify({manifest:report.manifest,installability:report.installability}));
  await session.send('PWA.install',{manifestId,installUrlOrBundleUrl:manifestId});
  report.osAppState=await session.send('PWA.getOsAppState',{manifestId});
  await session.send('PWA.changeAppUserSettings',{manifestId,displayMode:'standalone'});
  const installed=await appPage();
  report.standalone=await installed.evaluate(()=>matchMedia('(display-mode: standalone)').matches);assert.equal(report.standalone,true);
  await installed.screenshot({path:resolve(out,'windows-installed.png')});
  report.build=await installed.locator('meta[name="roof-build"]').getAttribute('content');
 } else {
  // Server must already be stopped by the operator. Proxy rejects *all* origins,
  // including loopback; context offline is an independent second block.
  try {await fetch(manifestId,{signal:AbortSignal.timeout(1500)});throw Error('SERVER_STILL_RUNNING');} catch(e){if(e.message==='SERVER_STILL_RUNNING')throw e;report.serverStopped=true;}
  await ctx.setOffline(true);
  ctx.on('response',r=>{if(!r.fromServiceWorker()&&r.url().startsWith('http'))report.network.push({url:r.url(),status:r.status()});});
  const page=await appPage();page.on('pageerror',e=>report.errors.push(e.message));
  report.standalone=await page.evaluate(()=>matchMedia('(display-mode: standalone)').matches);assert.equal(report.standalone,true);
  report.offline=await page.evaluate(()=>!navigator.onLine);assert.equal(report.offline,true);
  report.osAppState=await session.send('PWA.getOsAppState',{manifestId});
  for(const material of ['PROFILED_SHEET','METAL_TILE'])for(const family of ['S19','S11'])await calculate(page,family,material);
  await page.locator('.delivery-panel summary').click();await page.locator('#offline-retry').click();
  await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('Без сети: калькулятор готов'));
  assert.deepEqual(report.network,[]);assert.deepEqual(report.errors,[]);
  report.result='WINDOWS_INSTALLED_COLD_OFFLINE_PASS';
 }
} catch(error) {
  for(const [i,p]of ctx.pages().entries()) {try {await p.screenshot({path:resolve(out,'windows-'+mode+'-failure-'+i+'.png')});report.failureState=await p.evaluate(async()=>({text:document.querySelector('#offline-state')?.textContent,registrations:(await navigator.serviceWorker.getRegistrations()).map(r=>({scope:r.scope,active:r.active?.state,waiting:r.waiting?.state,installing:r.installing?.state})),caches:await caches.keys()}));}catch{}}
  console.error(JSON.stringify({error:error.message,state:report.failureState,errors:report.errors}));throw error;
} finally {await writeFile(resolve(out,'windows-'+mode+'-results.json'),JSON.stringify(report,null,2)+'\n');await session.send('Browser.close').catch(()=>{});await browser.close().catch(()=>{});}
console.log(JSON.stringify(report,null,2));
