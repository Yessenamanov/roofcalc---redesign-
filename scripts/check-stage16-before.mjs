import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage16'),app=resolve('verification/stage15-1-corrective/app');
const server=createServer(async(req,res)=>{let path=req.url.split('?')[0];if(path==='/app/')path='/app/index.html';if(!/^\/app\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();try{res.setHeader('Content-Type',/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.html')?'text/html':path.endsWith('.png')?'image/png':'application/json');res.end(await readFile(resolve(app,path.slice(5))));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4350,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const ctx=await browser.newContext({viewport:{width:1440,height:1000}}),p=await ctx.newPage();await p.goto('http://127.0.0.1:4350/app/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);
 const stage=s=>p.locator('button[data-stage="'+s+'"]').click();
 await stage('roof');await p.locator('#shape').selectOption('CONNECTED');await p.locator('#family').selectOption('S19');await stage('material');await p.locator('#cover-eave').fill('0');await p.locator('#cover-ridge').fill('0');await p.locator('#cover-mode').selectOption('WHOLE');await p.locator('#supply-mode').selectOption('STANDARD_6000');await p.locator('#step-length').evaluate(e=>e.closest('details').open=true);await p.locator('#step-length').fill('10');await p.locator('#calculate').click();await stage('result');
 const snapshot=await p.evaluate(()=>window.physicalSnapshot);assert.equal(snapshot.metrics.blankCount,22);
 for(const w of [1440,390,320]){await p.setViewportSize({width:w,height:1000});await p.screenshot({path:resolve(out,'before-'+w+'.png'),fullPage:true});}
 await p.setViewportSize({width:1440,height:1000});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));await p.pdf({path:resolve(out,'before-s19.pdf'),preferCSSPageSize:true,printBackground:true});
 await stage('roof');await p.locator('#shape').selectOption('RECTANGLE');await p.locator('#survey-mode').selectOption('MANUAL');await p.locator('#width').fill('1150.000001');await stage('material');await p.locator('#calculate').click();await stage('result');
 await p.setViewportSize({width:320,height:1000});await p.screenshot({path:resolve(out,'before-edge-320.png'),fullPage:true});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));await p.pdf({path:resolve(out,'before-extreme-edge.pdf'),preferCSSPageSize:true,printBackground:true});
 await writeFile(resolve(out,'before.json'),JSON.stringify({status:'CAPTURED',snapshot,edgeSnapshot:await p.evaluate(()=>window.physicalSnapshot),chrome:browser.version()},null,2));console.log('BASELINE_BROWSER_CAPTURED');
}finally{await browser.close();await new Promise(r=>server.close(r));}
