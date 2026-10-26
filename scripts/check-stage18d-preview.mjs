// Final direct-consumer check: actual read-only preview and native keyboard flow.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {createPreviewServer} from '../prototype/serve-preview.mjs';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),ctx=await browser.newContext({serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];
p.on('pageerror',e=>errors.push(e.message));
try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);
 for(const [id,value]of Object.entries({mode:'CUSTOM',shape:'CONNECTED',family:'S13','connected-L':'10000','connected-W':'8000','connected-h':'3000','gross-width':'1150','working-width':'1100','step-length':'10','supply-mode':'STANDARD_6000'})){
  const e=p.locator('#'+id);await p.locator('button[data-stage='+(await e.evaluate(e=>e.closest('#input-roof')?'roof':'material'))+']').click();await e.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});if(await e.evaluate(e=>e.tagName==='SELECT'))await e.selectOption(value);else await e.fill(value);
 }
 await p.locator('button[data-stage=material]').click();await p.locator('#calculate').click();await p.waitForFunction(()=>window.physicalSnapshot);
 const summary=p.locator('#cocut-comparison>summary');await summary.focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#cocut-comparison').evaluate(e=>e.open),true);
 await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.id),'cocut-source');
 await p.keyboard.press('Home');assert.equal(await p.locator('#cocut-source').inputValue(),'P13-SRC-01');
 await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.dataset.cocutSheet),'F1-05');await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.dataset.cocutSheet),'F1-10');await p.keyboard.press('Enter');
 assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),'F1-10');
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.cocutSheet),'F1-10','keyboard activation must retain focus on the logical sheet button');
 assert.equal(await p.evaluate(()=>window.physicalSnapshot.metrics.blankCount),36);assert.deepEqual(errors,[]);
 await writeFile('verification/stage18d/preview.json',JSON.stringify({status:'PASS',actualPreviewRoot:true,nativeSummaryEnter:true,nativeTabOrder:true,nativeSelectHome:true,sheetEnterRetainsFocus:true,errors},null,2));console.log('PASS actual preview imports + native Enter/Tab/Home selection and focus');
}finally{await ctx.close();await browser.close();await new Promise(r=>server.close(r));}
