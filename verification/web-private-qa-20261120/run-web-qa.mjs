import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const {createPreviewServer}=await import(pathToFileURL(resolve('prototype/serve-preview.mjs')));
const {runtimeFiles}=await import(pathToFileURL(resolve('scripts/prepare-static.mjs')));
const root=dirname(fileURLToPath(import.meta.url)),out=name=>resolve(root,name);
const report={checks:[],viewports:[],errors:[],failedResponses:[],limitations:['Only Chrome on Windows and emulated touch/viewport sizes were exercised; no physical Android/iOS/macOS/Linux or Safari/Firefox acceptance.','Browser PDF was generated through Chromium printToPDF, not physical printers or a smartphone share sheet.']};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceNames=[...runtimeFiles.filter(p=>p!=='delivery/pwa-client.mjs'),'lab/full-draft.mjs','lab/full-draft.css','prototype/physical-sheet-sim.html','prototype/serve-preview.mjs'];
const baseline=Object.fromEntries(await Promise.all(sourceNames.map(async p=>[p,hash(await readFile(p))])));
const server=createPreviewServer();await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
const origin='http://127.0.0.1:'+server.address().port;
let browser,stage='launch';
const check=text=>{report.checks.push(text);console.log('PASS '+text)};
async function fresh(options){
 const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:true,...options});
 const page=await context.newPage();page.setDefaultTimeout(6500);
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400)report.failedResponses.push({status:r.status(),url:r.url()})});
 assert.equal((await page.goto(origin+'/lab/')).status(),200);
 await page.waitForFunction(()=>document.querySelector('#project-current')&&!document.querySelector('.controls').inert);
 return {context,page};
}
async function layout(page,label){
 const result=await page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth,unlabelled:[...document.querySelectorAll('input,select,textarea')].filter(e=>e.getClientRects().length&&!e.labels?.length&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')).map(e=>e.id),smallTargets:[...document.querySelectorAll('button')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&(r.width<24||r.height<24)}).map(e=>({id:e.id,text:e.textContent.trim(),height:e.getBoundingClientRect().height}))}));
 assert.ok(result.document<=result.width+1,JSON.stringify({label,...result}));report.viewports.push({label,...result});
}
async function input(page,roof){
 await page.locator('[data-roof='+roof+']').click();await page.locator('#material').selectOption('PROFILED_SHEET');await page.locator('#mode').selectOption('MP20');
 const fields=roof==='S20'?{L:12000,W:8000,r:4000,h:3000,c:3000}:{L:12000,W:9000,r:4000,h:3000};
 for(const [key,value]of Object.entries(fields))await page.locator('#connected-'+key).fill(String(value));
 await page.locator('#supply-mode').selectOption('STANDARD_6000');await page.locator('#calculate').click();
 const s=await page.evaluate(()=>window.physicalSnapshot);assert.ok(s,'Missing snapshot');
 const count=roof==='S20'?30:22;assert.deepEqual([s.metrics.blankCount,s.metrics.runningLengthMm,s.metrics.grossAreaMm2],[count,count*6000,count*6000*1150]);
 assert.deepEqual([s.status,s.factoryStatus,s.orderExportAllowed],['DRAFT','UNVERIFIED_PROFILE',false]);return s;
}
async function dbGet(page,id){return page.evaluate(async id=>{const {openProjectStore}=await import('/prototype/project-store.mjs');const store=await openProjectStore();try{return await store.get(id)}finally{store.close()}},id)}
try{
 browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});report.browser=browser.version();
 for(const width of [1440,768,390,320]){
  stage='viewport '+width;const touch=width<500;const {context,page}=await fresh({viewport:{width,height:width===1440?1000:844},isMobile:touch,hasTouch:touch});
  assert.equal(await page.locator('.full-shapes button').count(),7);assert.equal(await page.locator('#connected-L').inputValue(),'');
  assert.equal(await page.evaluate(()=>window.physicalSnapshot??null),null);assert.ok(await page.locator('#print-calculation').isDisabled());
  await layout(page,width+' empty');await page.screenshot({path:out('empty-'+width+'.png'),fullPage:true});
  await input(page,'S19');await layout(page,width+' S19');
  await page.getByRole('button',{name:'Схема',exact:true}).click();const sheet=page.locator('#drawing svg [role=button][data-sheet-id="F1-02"]').first();
  if(touch)await sheet.tap();else await sheet.press('Enter');
  assert.equal(await page.locator('#schedule [aria-selected="true"]').getAttribute('data-sheet-id'),'F1-02');
  await layout(page,width+' drawing');await page.screenshot({path:out('scheme-'+width+'.png'),fullPage:true});
  await page.getByRole('button',{name:'Листы и резы',exact:true}).click();await page.locator('.full-sheet select').selectOption('F1-03');
  await page.getByRole('button',{name:'Ведомость',exact:true}).click();assert.equal(await page.locator('#schedule [aria-selected="true"]').getAttribute('data-sheet-id'),'F1-03');await layout(page,width+' schedule');
  await page.getByRole('button',{name:'К результату',exact:true}).click();
  await input(page,'S20');await layout(page,width+' S20');
  // Exercise seven shape selectors and their responsive measurement diagrams, without broad mathematical retesting.
  for(const roof of ['S11','S12','S13','TRAPEZOID','RECTANGLE']){await page.locator('[data-roof='+roof+']').click();await layout(page,width+' '+roof)}
  await input(page,'S19');
  if(width===1440||width===390){
   await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Текущая форма сохранена');
   const id=await page.locator('#project-current').getAttribute('data-project-id');assert.ok(id);const record=await dbGet(page,id);assert.equal(record.data.fields['connected-L'],'12000');
   await page.locator('#project-library-open').click();await layout(page,width+' project dialog');
   const download=page.waitForEvent('download');await page.locator('#project-export').click();const jsonPath=out('project-'+width+'.json');await(await download).saveAs(jsonPath);
   const archive=JSON.parse(await readFile(jsonPath,'utf8'));assert.ok(archive.projects.some(p=>p.id===id));
   await page.locator('#project-library-close').click();await page.reload();await page.waitForFunction(()=>!document.querySelector('.controls').inert);
   assert.equal(await page.locator('#project-current').getAttribute('data-project-id'),id);assert.equal(await page.locator('#connected-L').inputValue(),'12000');
   assert.deepEqual(await dbGet(page,id),record);
   check(width+' project auto-save, same ID/revision after reload and JSON export');
   if(width===1440){
    const imported=await fresh({viewport:{width:1440,height:1000}});await imported.page.locator('#project-library-open').click();await imported.page.locator('#project-file').setInputFiles(jsonPath);
    await imported.page.waitForFunction(()=>document.querySelector('#connected-L').value==='12000');await imported.page.locator('#project-library-close').click();
    const importedId=await imported.page.locator('#project-current').getAttribute('data-project-id');assert.ok(importedId);assert.notEqual(importedId,id);
    assert.deepEqual((await dbGet(imported.page,importedId)).data,record.data);check('JSON import creates a separate copy with identical measurements in another clean browser context');await imported.context.close();
   }
   await input(page,'S19');await page.evaluate(()=>{window.print=()=>{window.__qaPrintCalled=true;dispatchEvent(new Event('beforeprint'));window.__qaPrintContext=document.querySelector('.full-print-context')?.textContent}});
   await page.getByRole('button',{name:'Печать / PDF',exact:true}).click();await page.waitForFunction(()=>window.__qaPrintCalled);
   assert.match(await page.evaluate(()=>window.__qaPrintContext),/Исходные размеры/);check(width+' saved project CAS-checked print action renders measurement context synchronously');
   // printToPDF cannot emulate a native blocking print dialog. Render the explicit example to exercise its supported print lifecycle.
   await page.getByRole('button',{name:'Проверить на примере',exact:true}).click();
   await page.getByRole('button',{name:'Печать / PDF',exact:true}).click();
   await page.pdf({path:out('S19-'+width+'.pdf'),preferCSSPageSize:true,printBackground:true});await page.evaluate(()=>dispatchEvent(new Event('afterprint')));
   check(width+' example browser PDF generated');await page.getByRole('button',{name:'Вернуться к своему вводу',exact:true}).click();
   await page.locator('#connected-L').fill('12100');assert.equal(await page.evaluate(()=>window.physicalSnapshot??null),null);assert.ok(await page.locator('#print-calculation').isDisabled());
   await page.locator('#connected-L').fill('abc');await page.locator('#calculate').click();assert.equal(await page.evaluate(()=>window.physicalSnapshot??null),null);check(width+' stale and invalid measurements block previous result/PDF');
  }
  check(width+' input, S19/S20, schemes, selected sheets, schedule and seven shapes without document overflow'+(touch?' with synthesized touch':''));await context.close();
 }
 // Freeze the actual Full DRAFT HTTP output, not the legacy source lab/index.html.
 stage='static snapshot';const routes=['/lab/',...runtimeFiles.filter(p=>/^(prototype|poc)\//.test(p)).map(p=>'/'+p),'/lab/full-draft.mjs','/lab/full-draft.css'];
 async function assets(dir,prefix){for(const e of await readdir(dir,{withFileTypes:true})){if(e.isDirectory())await assets(resolve(dir,e.name),prefix+e.name+'/');else routes.push(prefix+e.name)}}
 await assets(resolve('lab/assets'),'/lab/assets/');const files=[];let csp;
 for(const route of routes){const response=await fetch(origin+route);assert.equal(response.status,200,route);const bytes=Buffer.from(await response.arrayBuffer());const name=route==='/lab/'?'lab/index.html':route.slice(1);const destination=out('https-preview/'+name);await mkdir(dirname(destination),{recursive:true});await writeFile(destination,bytes);files.push({route,file:name,sha256:hash(bytes),bytes:bytes.length});if(route==='/lab/')csp=response.headers.get('content-security-policy')}
 const headers='/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  Content-Security-Policy: '+csp+'\n';
 await writeFile(out('https-preview/_headers'),headers);await writeFile(out('https-preview/_redirects'),'/ /lab/ 302\n');
 await writeFile(out('snapshot-manifest.json'),JSON.stringify({generatedFrom:'/lab/',files,headers:csp},null,2));report.snapshot={files:files.length,root:'https-preview',uploaded:false};
 check('allowlisted static Full DRAFT snapshot with frozen generated HTML, CSP, no-store and noindex; not uploaded');
 for(const [name,digest]of Object.entries(baseline))assert.equal(hash(await readFile(name)),digest,name+' changed');
 check('all '+Object.keys(baseline).length+' captured runtime/core/project-store source hashes unchanged');
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.failedResponses,[]);check('no page errors or failed application resource requests');
}catch(error){report.failure={stage,message:error.stack};console.error(error);process.exitCode=1}
finally{await writeFile(out('browser-results.json'),JSON.stringify(report,null,2));await writeFile(out('source-hashes.json'),JSON.stringify(baseline,null,2));await browser?.close();await new Promise(ok=>server.close(ok))}
