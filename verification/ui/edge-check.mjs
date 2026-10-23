import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from '../../prototype/serve-preview.mjs';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),dir=fileURLToPath(new URL('./',import.meta.url)),report=[];
try{for(const width of [1440,390,320]){
 const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<500,isMobile:width<500}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>document.body.dataset.stage);
 const stage=async s=>page.locator('button[data-stage="'+s+'"]')[width<500?'tap':'click']();
 await stage('material');await page.locator('#mode').selectOption('TEST');await page.locator('#calculate')[width<500?'tap':'click']();
 assert.equal(await page.evaluate(()=>window.physicalSnapshot.schedule.length),22);
 await stage('result');await page.locator('button[data-view="schedule"]').click();await page.locator('#schedule-face').selectOption('F1');assert.equal(await page.locator('#schedule tr:visible').count(),11);
 const headers=await page.locator('#schedule').evaluate(n=>[...n.closest('table').tHead.rows[0].cells].map(c=>c.textContent));assert.equal(headers[1],'Длина листа, мм');
 await page.locator('#schedule tr:visible').first().locator('button')[width<500?'tap':'click']();await page.locator('#show-selected-sheet')[width<500?'tap':'click']();assert.equal(await page.locator('.results').getAttribute('data-view'),'layout');
 const pressed=page.locator('#drawing [data-sheet-id="F1-01"]');await pressed.focus();await page.keyboard.press('Enter');assert.equal(await pressed.getAttribute('aria-pressed'),'true');
 await stage('material');await page.locator('.test-options summary').click();await page.locator('#rule').selectOption('UNKNOWN_LOCK');await page.locator('#calculate').click();assert.equal(await page.locator('#drawing svg').count(),0);assert.ok(await page.locator('#print-calculation').isDisabled());
 await stage('material');await page.locator('#mode').selectOption('REAL');await page.locator('#calculate').click();assert.match(await page.locator('#status').textContent(),/не получена|не выполнен/);assert.equal(await page.evaluate(()=>window.physicalSnapshot.orderExportAllowed),false);assert.ok(await page.locator('#print-calculation').isDisabled());
 await stage('material');await page.locator('#mode').selectOption('CUSTOM');await page.locator('#max-length').evaluate(n=>n.closest('details').open=true);await page.locator('#max-length').fill('1000');await page.locator('#calculate').click();
 assert.equal(await page.evaluate(()=>window.physicalSnapshot.factoryStatus),'EXPLICIT_LENGTH_RULES_FAILED');assert.match(await page.locator('#status').textContent(),/Ограничения длины нарушены/);assert.ok(await page.locator('#print-calculation').isDisabled());assert.equal(await page.locator('.limitations').getAttribute('open'),'');
 await stage('material');await page.locator('#draft-reset').click();await stage('roof');await page.locator('#shape').selectOption('CONNECTED');await stage('material');await page.locator('#draft-reset').click();
 await stage('result');await page.locator('button[data-view="schedule"]').click();await page.screenshot({path:dir+'final-'+width+'-schedule.png'});
 // Rendering from every view must include the same plan, all faces and all IDs.
 for(const view of ['overview','layout','schedule']){
   await page.locator('button[data-view="'+view+'"]').click();
   const p=await page.evaluate(async()=>{const s=window.physicalSnapshot,root=(await import('/prototype/cover-print.mjs')).renderPrint(s,document.querySelector('#drawing'));return {sheets:root.querySelectorAll('.print-schedule tbody tr').length,drawings:root.querySelectorAll('.print-drawing svg').length,hidden:root.querySelectorAll('.print-drawing [hidden]').length,expected:s.schedule.length,faces:s.drawings.length};});
   assert.equal(p.sheets,p.expected);assert.equal(p.drawings,p.faces+1);assert.equal(p.hidden,0);
 }
 await stage('roof');await page.locator('#connected-L').fill('0');assert.equal(await page.locator('#cover-print-root').count(),0);await page.locator('#connected-L').press('Enter');assert.ok(await page.locator('#input-error').isVisible());assert.ok(await page.locator('#print-calculation').isDisabled());
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('#calculate').evaluate(n=>getComputedStyle(n).transitionDuration),'0s');
 assert.deepEqual(errors,[]);report.push({width,legacyFilter:true,legacyRefusal:true,lengthFailureVisible:true,printFromAllViews:true,invalidErrorVisible:true,keyboard:true,reducedMotion:true});await context.close();
}console.log(JSON.stringify(report));}finally{await browser.close();await new Promise(r=>server.close(r));writeFileSync(dir+'edge-results.json',JSON.stringify(report,null,2));}
