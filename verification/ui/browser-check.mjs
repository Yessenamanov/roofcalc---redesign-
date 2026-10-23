import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from '../../prototype/serve-preview.mjs';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const dir=fileURLToPath(new URL('./',import.meta.url));
const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,report={cases:[],errors:[],external:[],screenshots:[]};
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
async function capture(page,name){await page.screenshot({path:dir+name+'.png',fullPage:false});report.screenshots.push(name+'.png');}
try{
 report.browser=browser.version();
 for(const [device,viewport]of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}],['narrow',{width:320,height:760}]]){
  const ctx=await browser.newContext({viewport,isMobile:device!=='desktop',hasTouch:device!=='desktop'}),page=await ctx.newPage();
  page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  await ctx.route('**/*',route=>{if(new URL(route.request().url()).origin!==origin){report.external.push(route.request().url());return route.abort();}return route.continue();});
  await page.goto(origin);await page.waitForFunction(()=>document.body.dataset.stage==='roof');
  const stage=async name=>{await page.locator('button[data-stage="'+name+'"]').click();};
  const view=async name=>{await stage('result');await page.locator('button[data-view="'+name+'"]').click();};
  const stale=async()=>{assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);assert.equal(await page.locator('#schedule tr,#drawing svg,#cover-print-root').count(),0);assert.ok(await page.locator('#print-calculation').isDisabled());};
  const compare=async()=>{const s=await page.evaluate(()=>window.physicalSnapshot);assert.ok(s);assert.equal(s.orderExportAllowed,false);assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),s.schedule.map(s=>s.id));assert.deepEqual((await page.locator('#drawing svg [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),s.schedule.map(s=>s.id).sort());assert.equal(await page.locator('#drawing [data-joint-id]').count(),s.joints?.length??0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await page.locator('#print-calculation').isDisabled(),false);return s;};
  for(const family of ['S19','S20','S11','S12','S13']){
   await stage('roof');await page.locator('#family').selectOption(family);await stale();
   if(family==='S11')await capture(page,device+'-roof-input');
   await stage('material');await page.locator('#cover-eave').fill('100');await page.locator('#cover-endLapMm').fill('200');
   await page.locator('#min-length').evaluate(n=>n.closest('details').open=true);
   for(const [id,v]of [['min-length','500'],['max-length','3000'],['step-length','10']])await page.locator('#'+id).fill(v);
   if(family==='S11'){await page.evaluate(()=>{document.querySelector('.controls').scrollTop=0;scrollTo(0,0);});await capture(page,device+'-material-input');}
   await page.locator('#calculate').click();const s=await compare();assert.ok(s.joints.length);
   await view('overview');await page.evaluate(()=>scrollTo(0,0));if(device!=='narrow')await capture(page,device+'-'+family+'-overview');
   await view('layout');await page.locator('[data-face-choice="F1"]').click();
   const sheet=s.schedule.find(r=>r.faceId==='F1').id;
   await page.locator('#drawing [data-sheet-id="'+sheet+'"]').click();
   assert.match(await page.locator('#selection').textContent(),new RegExp(sheet));
   assert.equal(await page.locator('#schedule tr[aria-selected="true"]').getAttribute('data-sheet-id'),sheet);
   await page.locator('#zoom').selectOption('1.5');await page.locator('#zoom').selectOption('1');
   if(device!=='narrow')await capture(page,device+'-'+family+'-layout');
   await page.locator('#show-selected-row').click();assert.equal(await page.locator('.results').getAttribute('data-view'),'schedule');
   await page.locator('#sheet-search').fill(sheet);assert.equal(await page.locator('#schedule tr:visible').count(),1);
   await page.locator('#clear-sheet-search').click();await page.locator('#schedule-face').selectOption('F1');assert.equal(await page.locator('#schedule tr:visible').count(),s.schedule.filter(r=>r.faceId==='F1').length);
   await page.locator('#clear-sheet-search').click();
   if(family==='S11'){
    await capture(page,device+'-S11-schedule');
    if(device==='desktop'){
     const before=JSON.parse(await (await import('node:fs/promises')).readFile(dir+'S11-before.json','utf8'));assert.deepEqual(s,before,'UI must not alter snapshot');
     writeFileSync(dir+'S11-after.json',JSON.stringify(s));
     await page.emulateMedia({media:'print'});await page.evaluate(async()=>{(await import('/prototype/cover-print.mjs')).renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
     assert.deepEqual(await page.locator('#cover-print-root .print-schedule tbody tr').evaluateAll(ns=>ns.map(n=>n.cells[0].textContent.split(' / ')[0])),s.schedule.map(r=>r.id));
     report.print={sheets:s.schedule.length,joints:s.joints.length,sections:await page.locator('#cover-print-root .print-page').count()};
     await page.pdf({path:dir+'S11-after.pdf',preferCSSPageSize:true,printBackground:true});await page.emulateMedia({media:'screen'});
    }
   }
   report.cases.push({device,family,sheets:s.schedule.length,joints:s.joints.length});
  }
  await stage('roof');await page.locator('#family').selectOption('S19');await stage('material');
  await page.locator('#cover-mode').selectOption('WHOLE');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#explanation').textContent(),/нет полного покрытия/);
  await stage('material');await page.locator('#cover-mode').selectOption('AUTO');await page.locator('#cover-endLapMm').fill('');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#explanation').textContent(),/положительный торцевой нахлёст/);
  await stage('material');await page.locator('#cover-endLapMm').fill('200');await page.locator('#calculate').click();await compare();
  await stage('roof');await page.locator('#connected-L').fill('0');await stage('material');await page.locator('#calculate').click();await stale();assert.ok(await page.locator('#connected-L').getAttribute('aria-invalid'));
  await stage('roof');await page.locator('#family').selectOption('S11');await stage('material');await page.locator('#cover-fields button[aria-controls="cover-individual"]').click();
  for(const id of ['F1','F2','F3','F4'])await page.locator('#cover-'+id+'-eaveMm').fill('100');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#explanation').textContent(),/разные общие 3D/);
  await stage('material');await page.locator('#draft-reset').click();await compare();
  await stage('material');await page.locator('#material').selectOption('METAL_TILE');await stale();await page.locator('#metal-maxMm').evaluate(n=>n.closest('details').open=true);await page.locator('#metal-maxMm').fill('3000');await page.locator('#cover-endLapMm').fill('200');await page.locator('#calculate').click();const metal=await compare();assert.ok(metal.diagnostics.some(d=>d.code==='METAL_JOINT_GEOMETRY_ONLY'));
  await stage('material');await page.locator('#metal-lowerEndPhaseMm').evaluate(n=>n.closest('details').open=true);await page.locator('#metal-lowerEndPhaseMm').fill('0');await page.locator('#metal-allowLowerTrim').selectOption('NO');await page.locator('#calculate').click();await stale();
  await stage('material');await page.locator('#draft-reset').click();await compare();await stage('material');await page.locator('#material').selectOption('PROFILED_SHEET');await page.locator('#draft-reset').click();
  for(const shape of ['RECTANGLE','TRAPEZOID']){await stage('roof');await page.locator('#shape').selectOption(shape);await stage('material');await page.locator('#calculate').click();const s=await page.evaluate(()=>window.physicalSnapshot);assert.ok(s.schedule.length);assert.equal(s.kind,shape==='RECTANGLE'?'RECTANGULAR_DRAFT':'TRAPEZOID_DRAFT');}
  await stage('roof');await page.locator('#shape').selectOption('CONNECTED');await stage('material');await page.locator('#calculate').click();await compare();
  await stage('roof');await ctx.setOffline(true);await page.locator('#connected-h').fill('3001');await page.locator('#connected-h').press('Enter');await compare();await ctx.setOffline(false);
  if(device==='narrow'){await view('layout');await capture(page,'narrow-layout');await view('schedule');await capture(page,'narrow-schedule');}
  report.cases.push({device,negativeInputsAndRules:true,legacy:true,offline:true,keyboard:true,touch:device!=='desktop'});await ctx.close();
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);console.log(JSON.stringify(report));
}finally{await browser.close();await new Promise(r=>server.close(r));writeFileSync(dir+'browser-results.json',JSON.stringify(report,null,2));}
