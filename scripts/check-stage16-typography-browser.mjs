// Real Chrome print regression: baseline vs candidate, synthetic isolated profiles only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage16-pdf-typography'),origin='http://127.0.0.1:4363',report={status:'RUNNING',cases:[],errors:[],external:[]};
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const server=createServer(async(req,res)=>{const m=req.url.split('?')[0].match(/^\/(before|after)\/(.*)$/);if(!m||m[2].includes('..'))return res.writeHead(404).end();const rel=m[2]||'index.html';try{res.setHeader('Content-Type',/\.(mjs|js)$/.test(rel)?'text/javascript':rel.endsWith('.html')?'text/html':rel.endsWith('.png')?'image/png':'application/json');res.end(await readFile(resolve(m[1]==='after'?out+'/app':'verification/stage16-main-corrective/app',rel)));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4363,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
async function set(p,id,value){const e=p.locator('#'+id);await p.locator('button[data-stage='+await e.evaluate(e=>e.closest('#input-roof')?'roof':'material')+']').click();await e.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});if(await e.evaluate(e=>e.tagName==='SELECT'))await e.selectOption(value);else await e.fill(value);}
async function calc(p){await p.locator('button[data-stage=material]').click();await p.locator('#calculate').click();await p.waitForFunction(()=>window.physicalSnapshot||document.querySelector('#status').classList.contains('invalid'));assert.ok(await p.evaluate(()=>window.physicalSnapshot),await p.locator('#explanation').textContent());}
const fixtures=['s19-cut','edge-cut','compound-cut','s19-standard'];
const expected=new Map();
try{
 for(const phase of ['before','after']){
  const ctx=await browser.newContext({viewport:{width:1440,height:1000}});ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))report.external.push(r.url());});const p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(e.message));p.setDefaultTimeout(10000);await p.goto(origin+'/'+phase+'/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);await p.locator('#project-library-open').click();await p.locator('#project-file').setInputFiles(resolve('verification/stage16/test-project.json'));await p.waitForFunction(()=>!document.querySelector('.controls').inert);await p.locator('#project-library-close').click();
  for(const name of fixtures){
   await set(p,'supply-mode',name==='s19-standard'?'STANDARD_6000':'CUT_TO_SIZE');await set(p,'shape',name==='edge-cut'?'RECTANGLE':'CONNECTED');
   if(name==='edge-cut'){await set(p,'survey-mode','MANUAL');await set(p,'width','1150.000001');}
   else {await set(p,'family','S19');await set(p,'cover-mode',name==='compound-cut'?'AUTO':'WHOLE');await set(p,'cover-eave','0');await set(p,'cover-ridge','0');await set(p,'cover-endLapMm','200');await set(p,'cover-maxParts','4');await set(p,'max-length',name==='compound-cut'?'3000':'');await set(p,'min-length',name==='compound-cut'?'500':'');await set(p,'step-length','10');}
   await calc(p);const snapshot=await p.evaluate(()=>window.physicalSnapshot),screen=await p.locator('#drawing').innerHTML();assert.equal(snapshot.orderExportAllowed,false);if(name==='s19-standard'){assert.equal(snapshot.metrics.blankCount,22);assert.equal(snapshot.metrics.runningLengthMm,132000);assert.equal(snapshot.metrics.grossAreaMm2,151800000);}
   if(name==='compound-cut')assert.ok(snapshot.joints.length>0);
   await p.emulateMedia({media:'print'});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
   const geometry=await p.locator('#cover-print-root svg').evaluateAll(es=>es.map(e=>({viewBox:e.getAttribute('viewBox'),width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height,shapes:[...e.querySelectorAll('path,polygon,polyline,rect,line,circle,ellipse')].map(e=>({tag:e.tagName,attributes:[...e.attributes].map(a=>[a.name,a.value]).sort()}))})));
   const canonicalTables=await p.locator('#cover-print-root .print-schedule,#cover-print-root .print-joints,#cover-print-root .print-pairs').evaluateAll(es=>es.map(e=>[...e.rows].map(r=>[...r.cells].map(c=>c.textContent))));
   const text=await p.locator('#cover-print-root').textContent(),legendIds=await p.locator('.print-labels tbody tr td:first-child').allTextContents();
   const visual=await p.locator('#cover-print-root .print-drawing svg').evaluateAll(es=>es.map(e=>{const root=e.getBoundingClientRect(),texts=[...e.querySelectorAll('text')].map(t=>{const r=t.getBoundingClientRect();return{text:t.textContent,id:t.closest('[data-sheet-id]')?.dataset.sheetId,x:r.x,y:r.y,width:r.width,height:r.height};});const overlaps=[];for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const a=texts[i],b=texts[j];if(Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>.5&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>.5)overlaps.push([a.text,b.text]);}return{texts,overlaps,clipped:texts.filter(t=>t.x<root.x-.5||t.x+t.width>root.right+.5||t.y<root.y-.5||t.y+t.height>root.bottom+.5)};}));
   if(phase==='before')expected.set(name,{snapshot,geometry,canonicalTables,screen});
   else{const old=expected.get(name);assert.deepEqual(snapshot,old.snapshot);assert.deepEqual(geometry,old.geometry,'all geometry attributes, viewBox and rendered scale unchanged: '+name);assert.deepEqual(canonicalTables,old.canonicalTables);assert.equal(screen,old.screen,'screen SVG unchanged');if(!snapshot.supply){assert.ok(visual.every(v=>!v.clipped.length),name+' print labels clipped');assert.ok(visual.every(v=>!v.overlaps.length),name+' print labels overlap '+JSON.stringify(visual.flatMap(v=>v.overlaps)));}if(name==='edge-cut')assert.ok(legendIds.includes('F1-02')&&legendIds.includes('F2-02'));}
   assert.match(text,/Заказный экспорт запрещён/);if(name==='s19-cut'){assert.match(text,/Возможность изготовления указанных длин необходимо подтвердить у производителя/);assert.match(text,/22 листа под размер/);assert.doesNotMatch(text,/Листы изготавливаются под указанные длины/);}
   await writeFile(resolve(out,phase+'-'+name+'-expected.json'),JSON.stringify({snapshot,geometry,canonicalTables,visual,legendIds,printText:text},null,2));await p.pdf({path:resolve(out,phase+'-'+name+'.pdf'),preferCSSPageSize:true,printBackground:true});await p.emulateMedia({media:'screen'});assert.deepEqual(await p.evaluate(()=>window.physicalSnapshot),snapshot);assert.equal(await p.locator('#drawing').innerHTML(),screen);
   report.cases.push({phase,name,sheets:snapshot.schedule.length,joints:snapshot.joints?.length??0,legendIds:legendIds.length,geometrySHA256:sha(geometry),snapshotSHA256:sha(snapshot),visualOverlaps:visual.flatMap(v=>v.overlaps),visualClipping:visual.flatMap(v=>v.clipped),pass:true});
  }
  if(phase==='after'){await set(p,'supply-mode','CUT_TO_SIZE');assert.equal(await p.locator('#print-calculation').isDisabled(),true);assert.equal(await p.locator('#cover-print-root').count(),0);for(const width of [1440,390,320]){await p.setViewportSize({width,height:1000});await p.locator('button[data-stage=result]').click();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}report.version=await p.locator('meta[name=roof-build]').getAttribute('content');}
  await ctx.close();
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='PASS';
}catch(e){report.status='FAIL';report.failure=e.stack;throw e;}finally{await writeFile(resolve(out,'browser.json'),JSON.stringify(report,null,2));await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify({status:report.status,version:report.version,cases:report.cases.length}));
