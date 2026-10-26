// Real Chrome, disposable context and synthetic inputs only. No PWA registration.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=resolve('verification/stage18e'),out=resolve(root,'browser');await mkdir(out,{recursive:true});
const report={cases:[],errors:[],external:[],viewports:[]},origin='http://127.0.0.1:4399',sha=b=>createHash('sha256').update(b).digest('hex');
const server=createServer(async(req,res)=>{
  const u=new URL(req.url,origin);let rel=decodeURIComponent(u.pathname),base=resolve(root,'app');
  if(rel==='/qa/project-store.test.mjs'){res.setHeader('Content-Type','text/javascript');return res.end((await readFile('prototype/project-store.test.mjs','utf8')).replaceAll("from './","from '/prototype/"));}
  if(rel.startsWith('/baseline/')){base=resolve(root,'baseline');rel=rel.slice(9);}
  else if(rel.startsWith('/app/'))rel=rel.slice(4);
  const file=resolve(base,'.'+rel+(rel.endsWith('/')?'index.html':''));if(!file.startsWith(base+sep))return res.writeHead(403).end();
  try{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.png')?'image/png':'application/json');res.end(await readFile(file));}catch{res.writeHead(404).end();}
});await new Promise((r,j)=>{server.on('error',j);server.listen(4399,'127.0.0.1',r);});
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'}),p=await ctx.newPage();
p.setDefaultTimeout(15000);p.on('pageerror',e=>report.errors.push(e.message));ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))report.external.push(r.url());});
const pass=name=>{report.cases.push({name,pass:true});console.log('PASS',name);},stage=s=>p.locator('button[data-stage='+s+']').click(),view=s=>p.locator('button[data-view='+s+']').click();
async function ready(route='/'){await p.goto(origin+route);await p.waitForFunction(()=>!document.querySelector('.controls').inert);}
async function set(id,value){const e=p.locator('#'+id);await stage(await e.evaluate(e=>e.closest('#input-roof')?'roof':'material'));await e.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});if(await e.evaluate(e=>e.tagName==='SELECT'))await e.selectOption(value);else await e.fill(value);}
async function setup(){for(const [id,value]of Object.entries({mode:'CUSTOM',shape:'CONNECTED',family:'S20','connected-L':'12000','connected-W':'8000','connected-h':'3000','connected-r':'4000','connected-c':'3000','gross-width':'1150','working-width':'1100','step-length':'10','supply-mode':'STANDARD_6000'}))await set(id,value);}
async function calc(valid=true){await stage('material');await p.locator('#calculate').click();await p.waitForFunction(()=>window.physicalSnapshot||document.querySelector('#status').classList.contains('invalid'));assert.equal(!!await p.evaluate(()=>window.physicalSnapshot),valid);}
async function selectRoof(id){await view('overview');const e=p.locator('.s11-roof-svg [data-sheet-id="'+id+'"]');await e.focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),id);}
async function printDOM(){await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));return p.locator('#cover-print-root').innerHTML();}
async function configuration(template,params){await setup();await set('family',template);for(const [k,v]of Object.entries(params))await set('connected-'+k,v);await calc();}
async function svg(selector,name){await writeFile(resolve(out,name+'.svg'),await p.locator(selector).evaluate(e=>{const copy=e.cloneNode(true),style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent=document.querySelector('#stock-style').textContent;copy.prepend(style);return new XMLSerializer().serializeToString(copy);}));}
async function shot(name){await p.screenshot({path:resolve(out,name+'.png'),fullPage:true});}
async function noStale(){assert.equal(await p.evaluate(()=>window.physicalSnapshot),null);assert.equal(await p.locator('#drawing svg,#stock-cut-view svg,#stock-card,#cover-print-root svg,#cocut-comparison').count(),0);assert.equal(await p.locator('#schedule tr').count(),0);assert.ok(await p.locator('#print-calculation').isDisabled());}
const oldCases=[['S11',{L:'12000',W:'8000',a:'3000',h:'3000'}],['S12',{L:'12000',W:'8000',a:'2000',c:'2400',r:'3500',h:'2800'}],['S13',{L:'10000',W:'8000',h:'3000'}]],printBefore={};
try{
 for(const [t,params]of oldCases){await ready('/baseline/');await configuration(t,params);await selectRoof('F2-04');printBefore[t]=await printDOM();}
 const build=JSON.parse(await readFile(resolve(root,'build.json'),'utf8'));
 for(const route of ['/','/app/']){await ready(route);assert.equal(await p.locator('meta[name=roof-build]').getAttribute('content'),build.version);for(const f of build.files){const r=await ctx.request.get(origin+route+f.path);assert.equal(r.status(),200);assert.equal(sha(await r.body()),f.sha256,f.path);}}
 for(const [t,params]of oldCases){await configuration(t,params);await selectRoof('F2-04');assert.equal(await printDOM(),printBefore[t]);if(t==='S13'){assert.equal(await p.locator('#cocut-comparison').getAttribute('data-status'),'AVAILABLE_TEST_ONLY');assert.equal(await p.locator('#cocut-comparison').evaluate(e=>e.open),false);}}
 pass('Accepted S11/S12/P13 print DOM byte-equal, P13-only comparison preserved; exact resource SHA on / and /app/');
 await setup();await calc();const expected=JSON.parse(await readFile(resolve(root,'S20-snapshot.json'),'utf8'));assert.deepEqual(await p.evaluate(()=>window.physicalSnapshot),expected);
 assert.equal(await p.locator('#cocut-comparison').count(),0);assert.match(await p.locator('#stock-purchase-summary').textContent(),/30 исходных листов.*180 м.*207 м²/);assert.match(await p.locator('#explanation').textContent(),/три связанных ската/);
 assert.equal(await p.locator('[data-s11-face]').count(),3);assert.equal(await p.locator('#schedule-face option').count(),4);assert.equal(await p.locator('[data-face-id=F4],[data-face-choice=F4]').count(),0);
 await view('overview');const plan='.s11-roof-svg';assert.equal(await p.locator(plan+' [data-edge-kind=RIDGE]').count(),1);assert.equal(await p.locator(plan+' [data-edge-kind=HIP]').count(),2);assert.equal(await p.locator(plan+' [data-edge-kind=EXTERIOR]').count(),5);assert.equal(await p.locator(plan+' [data-edge-role=EAVE]').count(),3);assert.equal(await p.locator(plan+' [data-edge-role=FREE_SLOPE_EDGE]').count(),2);assert.equal(await p.locator(plan+' [data-gable]').count(),1);
 await selectRoof('F2-04');await svg(plan,'01-S20-plan');await shot('S20-plan-1440');
 for(const face of ['F1','F2','F3']){const b=p.locator('[data-s11-face='+face+']');await view('overview');await b.focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id').then(s=>s.split('-')[0]),face);await svg('.stock-view[data-face-id='+face+'] svg','02-'+face);}
 pass('S20 30-source/3-face summary, three eaves, two free gable-side edges, one ridge/two hips; native keyboard face selection');
 for(const r of expected.schedule){await selectRoof(r.id);await view('cut');assert.equal(await p.locator('.s11-cut-panel').getAttribute('data-sheet-id'),r.id);assert.equal(await p.locator('#schedule tr[aria-selected=true]').getAttribute('data-sheet-id'),r.id);await svg('.s11-source-svg','03-'+r.id+'-source');await svg('.s11-detail-svg','03-'+r.id+'-detail');
  const charts=await p.locator('.s11-cut-svg').evaluateAll(es=>es.map(e=>({k:+e.dataset.scale,ox:+e.dataset.originX,oy:+e.dataset.originY,marks:[...e.querySelectorAll('[data-point-id]')].map(n=>({physical:[+n.dataset.u,+n.dataset.v],screen:[+n.getAttribute('cx'),+n.getAttribute('cy')]}))})));
  for(const c of charts)for(const m of c.marks){assert.ok(Math.abs((m.screen[0]-c.ox)/c.k-m.physical[0])<1e-8);assert.ok(Math.abs((c.oy-m.screen[1])/c.k-m.physical[1])<1e-8);}
 }
 assert.equal(await p.locator('#schedule tr').count(),30);pass('All 30 screen sheet/source/cut/schedule IDs agree; all 60 source/detail SVGs exported and inverse marking coordinates verified');
 for(const width of [1440,390,320])for(const id of ['F2-04','F1-11']){
  await p.setViewportSize({width,height:1000});await selectRoof(id);await view('overview');await shot(id+'-plan-'+width);await view('cut');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const text=await p.locator('.s11-marking p').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {text:e.textContent,left:r.left,right:r.right,font:parseFloat(getComputedStyle(e).fontSize)};}));for(const r of text){assert.ok(r.left>=0&&r.right<=width);assert.ok(r.font>=14);}report.viewports.push({width,id,noPageOverflow:true,marking:text});await shot(id+'-cut-'+width);
 }
 await p.setViewportSize({width:720,height:500});await selectRoof('F2-04');await view('cut');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await shot('desktop-200-percent-layout');report.zoom={mode:'200_PERCENT_LAYOUT_EQUIVALENT',physicalDesktopWidth:1440,cssViewportWidth:720,notNativeOSZoom:true};
 pass('1440/390/320 no page overflow, numeric marks outside SVG; 200% layout equivalent (720 CSS px on 1440 desktop)');
 await p.setViewportSize({width:1440,height:1000});await selectRoof('F2-04');await printDOM();assert.equal(await p.locator('[data-print-sheet]').count(),30);assert.equal(await p.locator('[data-print-technical]').count(),30);
 const printText=await p.locator('#cover-print-root').textContent();assert.ok(!/F4|P13-SRC|прокрутить/.test(printText));assert.match(printText,/30 исходных листов по 6000 мм/);const domIds=await p.locator('[id]').evaluateAll(es=>es.map(e=>e.id));assert.equal(domIds.length,new Set(domIds).size);
 await p.emulateMedia({media:'print'});await p.pdf({path:resolve(root,'S20-color.pdf'),preferCSSPageSize:true,printBackground:true});
 await p.addStyleTag({content:'@page{@top-left{color:#333}@bottom-right{color:#666}}'});await p.evaluate(()=>{window.qaGray=()=>{const root=document.querySelector('#cover-print-root');if(!root)return;for(const e of [root,...root.querySelectorAll('*')])for(const key of ['color','background-color','border-top-color','border-right-color','border-bottom-color','border-left-color','fill','stroke']){const m=getComputedStyle(e).getPropertyValue(key).match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);if(m){const g=Math.round(+m[1]*.2126 + +m[2]*.7152 + +m[3]*.0722);e.style.setProperty(key,`rgba(${g},${g},${g},${m[4]??1})`,'important');}}};addEventListener('beforeprint',qaGray);qaGray();});
 await p.pdf({path:resolve(root,'S20-grayscale.pdf'),preferCSSPageSize:true,printBackground:true});await p.evaluate(()=>{removeEventListener('beforeprint',qaGray);delete window.qaGray;});await p.emulateMedia({media:'screen'});
 pass('Color and grayscale print: 30 working sheet pages /30 technical ledgers; no F4, co-cut IDs or scrolling hints');
 await set('connected-L','12151');await noStale();await calc();await selectRoof('F1-12');await view('cut');assert.match(await p.locator('.s12-edge-risk').textContent(),/Возможность крепления не подтверждена/);await svg('.s11-source-svg','04-thin-F1-12-source');await svg('.s11-detail-svg','04-thin-F1-12-detail');await shot('thin-F1-12-1440');
 for(const [id,value,valid,max]of [['connected-L','12000',true,5000],['connected-h','4472',true,6000],['connected-h','4473',false,6010],['connected-h','3000',true,5000],['connected-c','5196',true,6000],['connected-c','5200',false,6010]]){await set(id,value);await noStale();await calc(valid);if(valid){const s=await p.evaluate(()=>window.physicalSnapshot);assert.equal(Math.max(...s.schedule.map(r=>r.lengthMm)),max);assert.equal(s.metrics.blankCount,30);}else{assert.match(await p.locator('#explanation').textContent(),/6010.*Общая закупка отклонена/);assert.equal(await p.locator('#supply-mode').inputValue(),'STANDARD_6000');await noStale();await shot('STOP-'+id+'-'+value);}}
 pass('Thin positive edge kept; h4472/c5196 fit, h4473/c5200 whole-roof STOP; stale SVG/PDF cleared, supply mode unchanged');
 await setup();await set('family','S19');await set('connected-W','9000');await calc();assert.equal((await p.evaluate(()=>window.physicalSnapshot)).metrics.blankCount,22);
 await set('shape','TRAPEZOID');for(const [id,value]of Object.entries({'trap-bottom':'6000','trap-top':'4500','trap-offset':'500','trap-height':'4000'}))await set(id,value);await calc();assert.equal((await p.evaluate(()=>window.physicalSnapshot)).metrics.blankCount,6);
 await setup();await set('supply-mode','CUT_TO_SIZE');await calc();assert.equal((await p.evaluate(()=>window.physicalSnapshot)).supply,undefined);assert.equal((await p.evaluate(()=>window.physicalSnapshot)).metrics.blankCount,30);
 pass('S19 22/T17 6 source browser regressions and S20 CUT_TO_SIZE preserved');
 await ready();report.indexedDB=await p.evaluate(async()=>{const m=await import('/qa/project-store.test.mjs');return {projects:await m.runProjectStoreChecks(),survey:await m.runSurveyStoreChecks()};});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack;await shot('failure').catch(()=>{});throw error;}
finally{await writeFile(resolve(root,'browser.json'),JSON.stringify(report,null,2));await ctx.close();await browser.close();await new Promise(r=>server.close(r));}
