import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from '../../prototype/serve-preview.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE);
const output=fileURLToPath(new URL('./',import.meta.url)),server=createPreviewServer();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,report={cases:[],external:[],errors:[],requests:[]};let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});report.browser=browser.version();
 for(const [device,viewport]of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
  const context=await browser.newContext({viewport,isMobile:device==='mobile',hasTouch:device==='mobile'}),page=await context.newPage();
  page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  await context.route('**/*',route=>{const r=route.request();report.requests.push({url:r.url(),method:r.method()});if(new URL(r.url()).origin!==origin){report.external.push(r.url());return route.abort();}return route.continue();});
  const stale=async()=>{assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);assert.equal(await page.locator('#schedule tr,#drawing svg,#metrics dd,#length-groups p').count(),0);};
  const compare=async(id)=>{const r=await page.evaluate(()=>window.physicalSnapshot);assert.equal(r.material,'METAL_TILE');assert.equal(r.input.template,id);assert.equal(r.orderExportAllowed,false);
   const ids=r.schedule.map(s=>s.id);assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),ids);
   assert.deepEqual((await page.locator('svg [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),ids.slice().sort());
   assert.equal(await page.locator('.module-line').count(),r.schedule.reduce((s,row)=>s+row.moduleLinesMm.length,0));
   assert.equal(await page.locator('.cutline').count(),r.schedule.reduce((s,row)=>s+row.cuts.length,0));
   const lines=await page.locator('.module-line').evaluateAll(ns=>ns.map(n=>Number(n.dataset.moduleY)));assert.ok(lines.every(y=>(y-r.materialProfile.modulePhaseMm)%r.materialProfile.modulePitchMm===0));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await page.locator('.drawing svg').evaluateAll(ns=>ns.every(svg=>{const v=svg.viewBox.baseVal;return [...svg.querySelectorAll('.metal,.removed,.blank-outline,.module-line')].every(n=>{const b=n.getBBox();return b.x>=v.x-.001&&b.y>=v.y-.001&&b.x+b.width<=v.x+v.width+.001&&b.y+b.height<=v.y+v.height+.001;});})),true);
   return r;};
  await page.goto(origin);await page.waitForFunction(()=>window.physicalSnapshot);assert.equal(await page.evaluate(()=>window.physicalSnapshot.material),undefined);
  await page.locator('#gross-width').fill('1250');await page.locator('#draft-fields details summary').click();await page.locator('#min-length').fill('1234');await page.locator('#material').selectOption('METAL_TILE');await stale();
  assert.equal(await page.locator('#metal-grossWidthMm').inputValue(),'1150');assert.equal(await page.locator('#metal-minMm').inputValue(),'');
  for(const id of ['S19','S20','S11','S12','S13']){
   await page.locator('#family').selectOption(id);await stale();await page.locator('#calculate').click();const r=await compare(id);
   const sheet=r.schedule.at(-1).id;await page.locator('svg [data-sheet-id="'+sheet+'"]').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('#schedule tr[data-sheet-id="'+sheet+'"]').getAttribute('aria-selected'),'true');
   await page.evaluate(()=>{scrollTo(0,0);document.querySelectorAll('.drawing,.tablewrap').forEach(n=>{n.scrollLeft=0;n.scrollTop=0;});});
   await page.screenshot({path:output+device+'-'+id+'.png',fullPage:true});await page.locator('#drawing').screenshot({path:output+device+'-'+id+'-drawing.png',style:'.banner{visibility:hidden}'});
   await page.locator('#connected-h').fill('3200');await stale();await page.locator('#calculate').click();const edit=await compare(id);assert.notEqual(edit.metrics.roofAreaMm2,r.metrics.roofAreaMm2);assert.equal(edit.materialProfile.modulePhaseMm,50);
   report.cases.push({device,template:id,passed:true,sheets:r.schedule.length,editedHeight:true});
  }
  await page.locator('#metal-installationDirection').selectOption('RIGHT_TO_LEFT');await stale();await page.locator('#calculate').click();const rtl=await compare('S13');assert.equal(rtl.schedule[0].installationSequence,1);assert.ok(rtl.schedule[0].sequence>1);
  await page.locator('#draft-reset').click();await page.locator('#connected-L').fill('1200');await page.locator('#connected-W').fill('800');await page.locator('#connected-r').fill('400');await page.locator('#connected-h').fill('600');
  await page.locator('#metal-fields details').first().locator('summary').click();
  await page.locator('#metal-orderLengthStepMm').fill('10');await page.locator('#metal-orderLengthOriginMm').fill('0');await page.locator('#metal-forbidden').fill('[720,800]');await page.locator('#calculate').click();const blocked=await compare('S19');assert.ok(blocked.schedule.every(s=>s.lengthMm===810));
  await page.locator('#metal-maxMm').fill('800');await page.locator('#calculate').click();assert.equal((await compare('S19')).factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');assert.match(await page.locator('#diagnostics').textContent(),/max/);await page.screenshot({path:output+device+'-length-failure.png',fullPage:true});
  await page.locator('#metal-maxMm').fill('');await page.locator('#metal-forbidden').fill('bad');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#explanation').textContent(),/Интервал/);
  await page.locator('#draft-reset').click();await page.locator('#metal-modulePhaseMm').fill('75');await page.locator('#calculate').click();assert.equal((await compare('S19')).schedule[0].moduleLinesMm[0],75);
  await context.setOffline(true);await page.locator('#connected-h').fill('3001');await page.locator('#calculate').click();await compare('S19');await context.setOffline(false);
  await page.locator('#metal-fields details').nth(1).locator('summary').click();await page.locator('#metal-lowerEndPhaseMm').fill('0');await page.locator('#metal-allowLowerTrim').selectOption('NO');await page.locator('#calculate').click();assert.equal((await compare('S19')).factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');
  await page.locator('#metal-lowerEndPhaseMm').fill('');await page.locator('#metal-upperEndPhaseMm').fill('0');await page.locator('#metal-orderLengthStepMm').fill('10');await page.locator('#metal-orderLengthOriginMm').fill('3');await page.locator('#calculate').click();assert.equal((await compare('S19')).factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');
  await page.locator('#metal-upperEndPhaseMm').fill('');await page.locator('#metal-orderLengthOriginMm').fill('');await page.locator('#calculate').click();await compare('S19');assert.match(await page.locator('#diagnostics').textContent(),/Начало сетки неизвестно/);
  await page.locator('#material').selectOption('PROFILED_SHEET');await stale();assert.equal(await page.locator('#gross-width').inputValue(),'1250');assert.equal(await page.locator('#min-length').inputValue(),'1234');await page.locator('#calculate').click();assert.equal(await page.evaluate(()=>window.physicalSnapshot.material),undefined);
  await page.locator('#material').selectOption('METAL_TILE');assert.equal(await page.locator('#metal-modulePhaseMm').inputValue(),'75');await page.locator('#calculate').click();await compare('S19');
  await page.locator('#metal-modulePitchMm').fill('');await page.locator('#metal-modulePhaseMm').fill('');await page.locator('#calculate').click();assert.equal((await compare('S19')).schedule[0].moduleLinesMm.length,0);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal((await context.cookies()).length,0);
  report.cases.push({device,staleMaterialIsolationIntervalsMaxPhaseOfflineRTL:true,passed:true});await context.close();
 }
 assert.deepEqual(report.external,[]);assert.deepEqual(report.errors,[]);console.log(JSON.stringify({cases:report.cases.length,external:report.external.length,errors:report.errors.length}));
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));writeFileSync(output+'browser-results.json',JSON.stringify(report,null,2));}
