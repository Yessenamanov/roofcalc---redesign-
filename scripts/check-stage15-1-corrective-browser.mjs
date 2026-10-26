// Focused real Chrome path, isolated context; never opens the installed profile.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage15-1-corrective'),app=resolve(out,'app'),origin='http://127.0.0.1:4341',report={status:'RUNNING',cases:[],errors:[]};
const server=createServer(async(req,res)=>{let path=req.url.split('?')[0];if(path==='/app/')path='/app/index.html';if(!/^\/app\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();try{res.setHeader('Content-Type',/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.html')?'text/html':path.endsWith('.png')?'image/png':'application/json');res.end(await readFile(resolve(app,path.slice(5))));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4341,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const ctx=await browser.newContext({viewport:{width:1440,height:1000}}),p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(e.message));
 const stage=s=>p.locator('button[data-stage="'+s+'"]').click(),snapshot=()=>p.evaluate(()=>window.physicalSnapshot);
 const calc=async()=>{await stage('material');await p.locator('#calculate').click();await p.waitForFunction(()=>window.physicalSnapshot);await stage('result');};
 await p.goto(origin+'/app/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);await stage('roof');await p.locator('#shape').selectOption('RECTANGLE');await p.locator('#survey-mode').selectOption('MANUAL');await stage('material');await p.locator('#mode').selectOption('CUSTOM');await p.locator('#supply-mode').selectOption('STANDARD_6000');
 for(const [width,count,warning]of [['1150',1,false],['1150.000001',2,true],['2250',2,false],['2250.000001',3,true],['2251',3,false]]){
  await stage('roof');await p.locator('#width').fill(width);assert.equal(await snapshot(),null);assert.equal(await p.locator('#critical-warnings').isVisible(),false);assert.equal(await p.locator('#print-calculation').isDisabled(),true);await calc();
  const s=await snapshot();assert.equal(s.schedule.filter(r=>r.faceId==='F1').length,count);assert.equal(s.metrics.blankCount,count*2);const text=await p.locator('#critical-warnings').textContent();
  if(warning){assert.match(text,/50,000001 мм/);assert.match(text,/0,000001 мм/);assert.match(text,/крепления и монтажа.*не подтверждена/);assert.equal(await p.locator('#critical-warnings').isVisible(),true);
   if(width==='1150.000001'){
    for(const w of [1440,320]){await p.setViewportSize({width:w,height:1000});await p.locator('#critical-warnings').scrollIntoViewIfNeeded();await p.screenshot({path:resolve(out,'edge-warning-'+w+'.png')});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
    const sheet=p.locator('[data-stock-view=overview] [data-sheet-id="F1-02"]');await sheet.focus();await p.keyboard.press('Enter');await p.locator('button[data-view=cut]').click();assert.equal(await p.locator('#stock-cut-view [data-cut-sheet-id]').getAttribute('data-cut-sheet-id'),'F1-02');
    await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));assert.match(await p.locator('#cover-print-root').textContent(),/0,000001 мм/);await p.pdf({path:resolve(out,'edge-warning.pdf'),preferCSSPageSize:true,printBackground:true});
   }
  }else assert.doesNotMatch(text,/крайняя полоса почти не добавляет покрытия/);
  report.cases.push({width,perFace:count,totalSheets:count*2,warning,pass:true});
 }
 await p.setViewportSize({width:1440,height:1000});await stage('roof');await p.locator('#shape').selectOption('CONNECTED');await p.locator('#family').selectOption('S19');await stage('material');await p.locator('#cover-eave').fill('0');await p.locator('#cover-ridge').fill('0');await p.locator('#cover-mode').selectOption('WHOLE');await p.locator('#step-length').evaluate(e=>e.closest('details').open=true);await p.locator('#step-length').fill('10');await calc();
 const s=await snapshot(),old=JSON.parse(await readFile(resolve('verification/stage15-1/s19-grid10-expected.json'),'utf8')).snapshot;assert.deepEqual(s,old);assert.equal(await p.locator('#critical-warnings').isVisible(),false);
 await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));const rows=await p.locator('#cover-print-root .stock-print-schedule tbody tr').evaluateAll(rows=>rows.map(r=>[r.dataset.sheetId,[...r.cells].map(c=>c.textContent)]));const oldRows=JSON.parse(await readFile(resolve('verification/stage15-1/s19-grid10-expected.json'),'utf8')).rows;assert.deepEqual(rows,oldRows);await p.pdf({path:resolve(out,'s19.pdf'),preferCSSPageSize:true,printBackground:true});
 report.cases.push({name:'S19 snapshot and every printed cell unchanged, no false edge warning',pass:true});
 assert.deepEqual(report.errors,[]);report.version=await p.locator('meta[name=roof-build]').getAttribute('content');report.status='PASS';
}catch(e){report.status='FAIL';report.failure=e.stack;throw e;}finally{await writeFile(resolve(out,'browser.json'),JSON.stringify(report,null,2));await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify(report));
