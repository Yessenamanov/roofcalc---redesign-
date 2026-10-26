import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage15-1'),app=resolve(out,'baseline-app');
const server=createServer(async(req,res)=>{let path=req.url.split('?')[0];if(path==='/app/')path='/app/index.html';if(!/^\/app\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();try{res.setHeader('Content-Type',/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.html')?'text/html':'application/json');res.end(await readFile(resolve(app,path.slice(5))));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4330,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const ctx=await browser.newContext(),p=await ctx.newPage();await p.goto('http://127.0.0.1:4330/app/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);
 const stage=async s=>p.locator(`button[data-stage="${s}"]`).click();
 await stage('roof');await p.locator('#shape').selectOption('CONNECTED');await p.locator('#family').selectOption('S19');await stage('material');await p.locator('#cover-eave').fill('0');await p.locator('#cover-ridge').fill('0');await p.locator('#cover-mode').selectOption('WHOLE');
 await p.locator('#supply-mode').selectOption('STANDARD_6000');await p.locator('#step-length').evaluate(e=>e.closest('details').open=true);await p.locator('#step-length').fill('10');await p.locator('#calculate').click();await stage('result');await p.locator('button[data-view=cut]').click();
 const s=await p.evaluate(()=>window.physicalSnapshot);assert.equal(s.metrics.blankCount,22);assert.match(await p.locator('#drawing-help').textContent(),/выбранная длина выбранная длина/);
 for(const width of [1440,390,320]){await p.setViewportSize({width,height:1000});await p.screenshot({path:resolve(out,'before-cut-'+width+'.png'),fullPage:true});await stage('material');await p.screenshot({path:resolve(out,'before-fields-'+width+'.png'),fullPage:true});await stage('result');}
 await stage('material');await p.locator('#max-length').fill('5800');await p.locator('#calculate').click();
 const failure=await p.locator('#explanation').textContent();assert.equal(await p.evaluate(()=>window.physicalSnapshot),null);assert.doesNotMatch(failure,/5.?840|40 мм/);
 await writeFile(resolve(out,'before.json'),JSON.stringify({build:await p.locator('meta[name=roof-build]').getAttribute('content'),snapshot:s,genericFailure:failure,repeatedCopy:true},null,2));console.log(JSON.stringify({status:'REPRODUCED',genericFailure:failure,screenshots:6}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
