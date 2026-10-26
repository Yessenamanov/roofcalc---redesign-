// Only synthetic inputs in a disposable Chrome context. No installed PWA/profile.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=resolve('verification/stage18c'),out=resolve(root,'browser');await mkdir(out,{recursive:true});
const build=JSON.parse(await readFile(resolve(root,'build.json'),'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
const report={cases:[],errors:[],external:[],routes:[],viewports:[],version:build.version},origin='http://127.0.0.1:4397';
const server=createServer(async(req,res)=>{const url=new URL(req.url,origin),rel=decodeURIComponent(url.pathname);let base=resolve(root,'app'),path=rel.startsWith('/app/')?rel.slice(4):rel;
 if(rel==='/qa/project-store.test.mjs'){res.setHeader('Content-Type','text/javascript');return res.end((await readFile(resolve('prototype/project-store.test.mjs'),'utf8')).replaceAll("from './","from '/prototype/"));}
 if(rel.startsWith('/evidence/')){base=out;path=rel.slice(9);}else if(rel.startsWith('/stale/')){base=resolve('dist');path=rel.slice(6);}
 const file=resolve(base,'.'+path+(path.endsWith('/')?'index.html':''));if(!file.startsWith(base+sep))return res.writeHead(403).end();
 try{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':'application/json');res.end(await readFile(file));}catch{res.writeHead(404).end();}});
await new Promise((r,j)=>{server.on('error',j);server.listen(4397,'127.0.0.1',r);});
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'}),p=await ctx.newPage();
p.setDefaultTimeout(15000);p.on('pageerror',e=>report.errors.push(e.message));ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))report.external.push(r.url());});
const pass=(name,evidence)=>{report.cases.push({name,pass:true,evidence});console.log('PASS',name);},snap=()=>p.evaluate(()=>window.physicalSnapshot),stage=s=>p.locator('button[data-stage='+s+']').click(),view=s=>p.locator('button[data-view='+s+']').click();
async function ready(path='/'){await p.goto(origin+path);await p.waitForFunction(()=>!document.querySelector('.controls').inert);assert.equal(await p.locator('meta[name=roof-build]').getAttribute('content'),build.version);}
async function set(id,value){const e=p.locator('#'+id);await stage(await e.evaluate(e=>e.closest('#input-roof')?'roof':'material'));await e.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});if(await e.evaluate(e=>e.tagName==='SELECT'))await e.selectOption(value);else await e.fill(value);}
async function setup(){for(const [id,value]of Object.entries({mode:'CUSTOM',shape:'CONNECTED',family:'S13','connected-L':'10000','connected-W':'8000','connected-h':'3000','gross-width':'1150','working-width':'1100','step-length':'10','supply-mode':'STANDARD_6000'}))await set(id,value);}
async function calc(valid=true){await stage('material');await p.locator('#calculate').click();await p.waitForFunction(()=>window.physicalSnapshot||document.querySelector('#status').classList.contains('invalid'));assert.equal(!!await snap(),valid,await p.locator('#explanation').textContent());}
async function select(id,keyboard=true){await view('overview');const e=p.locator('.s11-roof-svg [data-sheet-id="'+id+'"]');if(keyboard){await e.focus();await p.keyboard.press('Enter');}else await e.click();assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),id);}
async function noStale(){assert.equal(await snap(),null);assert.equal(await p.locator('#drawing svg,#stock-cut-view svg,#stock-card,#cover-print-root svg,[data-print-sheet],[data-print-technical]').count(),0);assert.equal(await p.locator('#schedule tr').count(),0);assert.ok(await p.locator('#print-calculation').isDisabled());if(await p.locator('#cover-print-root').count())assert.match(await p.locator('#cover-print-root').textContent(),/Актуального расчёта нет/);}
async function exportSVG(selector,name){await writeFile(resolve(out,name),await p.locator(selector).evaluate(e=>{const copy=e.cloneNode(true),style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent=document.querySelector('#stock-style').textContent;copy.prepend(style);return new XMLSerializer().serializeToString(copy);}));}
async function screenshot(name){await p.screenshot({path:resolve(out,name+'.png'),fullPage:true});}
async function printPDFs(){
 await p.emulateMedia({media:'print'});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
 assert.equal(await p.locator('[data-print-sheet]').first().getAttribute('data-print-sheet'),'F2-04');assert.equal(await p.locator('[data-print-sheet]').count(),36);assert.equal(await p.locator('[data-print-technical]').count(),36);
 assert.ok(await p.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size;}));
 assert.equal(await p.locator('#cover-print-root .s11-print-page').first().locator('.s11-roof-svg').count(),1);
 await p.pdf({path:resolve(root,'S13-color.pdf'),preferCSSPageSize:true,printBackground:true});
 await p.addStyleTag({content:'@page{@top-left{color:#333}@bottom-right{color:#666}}'});
 await p.evaluate(()=>{window.evidenceGray=()=>{const root=document.querySelector('#cover-print-root');if(!root)return;const rows=[root,...root.querySelectorAll('*')].map(e=>[e,...['color','background-color','border-top-color','border-right-color','border-bottom-color','border-left-color','fill','stroke'].map(k=>[k,getComputedStyle(e).getPropertyValue(k)])]);for(const [e,...props]of rows)for(const [key,value]of props){const m=value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);if(m){const g=Math.round(+m[1]*.2126 + +m[2]*.7152 + +m[3]*.0722);e.style.setProperty(key,`rgba(${g},${g},${g},${m[4]??1})`,'important');}}};addEventListener('beforeprint',window.evidenceGray);window.evidenceGray();});
 await p.pdf({path:resolve(root,'S13-grayscale.pdf'),preferCSSPageSize:true,printBackground:true});await p.evaluate(()=>{removeEventListener('beforeprint',window.evidenceGray);delete window.evidenceGray;});await p.emulateMedia({media:'screen'});
 pass('Color/grayscale PDFs: same snapshot, 36 working sheet pages and all 36 technical ledgers');
}
try{
 for(const route of ['/','/app/']){
  await ready(route);for(const file of build.files){const res=await ctx.request.get(origin+route+file.path);assert.equal(res.status(),200);assert.equal(sha(await res.body()),file.sha256,file.path);}
  await setup();await calc();const s=await snap();assert.deepEqual(s,JSON.parse(await readFile(resolve(root,'nominal-snapshot.json'),'utf8')));report.routes.push({route,build:build.version,verifiedHashes:build.files.length,blanks:s.metrics.blankCount});
 }
 await writeFile(resolve(out,'snapshot.json'),JSON.stringify(await snap(),null,2));pass('Exact candidate served at / and /app/: all resource hashes and Node/browser snapshot equality',report.routes);
 assert.match(await p.locator('#stock-purchase-summary').textContent(),/36 цельных деталей.*36 отдельных исходников.*Без совмещения деталей.*не глобальный минимум/);
 assert.match(await p.locator('.s11-legend').textContent(),/вершина A; конька нет/);assert.equal(await p.locator('[data-edge-kind=RIDGE]').count(),0);assert.equal(await p.locator('[data-edge-kind=HIP]').count(),4);
 await view('overview');await exportSVG('.s11-roof-svg','01-S13-plan.svg');await screenshot('01-S13-plan-1440');
 for(const face of ['F1','F2','F3','F4']){await view('layout');await p.locator('[data-face-choice='+face+']').click();const svg='.stock-view[data-face-id='+face+'] svg';await exportSVG(svg,'02-'+face+'.svg');await p.locator('.stock-view[data-face-id='+face+']').screenshot({path:resolve(out,'face-'+face+'.png')});}
 for(const id of ['F2-04','F1-05','F1-10','F3-10','F2-08','F4-08']){
  await select(id,true);await view('cut');assert.equal(await p.locator('.s11-cut-panel').getAttribute('data-sheet-id'),id);
  if(['F1-10','F3-10','F2-08','F4-08'].includes(id))assert.ok(await p.locator('.s12-edge-risk').isVisible());
  await exportSVG('.s11-source-svg','03-'+id+'-source.svg');await exportSVG('.s11-detail-svg','03-'+id+'-detail.svg');await p.locator('#stock-cut-view').screenshot({path:resolve(out,id+'-cut.png')});
  const transforms=await p.locator('.s11-cut-panel').evaluate(panel=>[...panel.querySelectorAll('svg')].map(svg=>({kind:svg.classList.contains('s11-detail-svg')?'detail':'source',points:[...svg.querySelectorAll('[data-point-id]')].map(e=>({id:e.dataset.pointId,physical:[+e.dataset.u,+e.dataset.v],rendered:[(+e.getAttribute('cx')-+svg.dataset.originX)/+svg.dataset.scale,(+svg.dataset.originY-+e.getAttribute('cy'))/+svg.dataset.scale]}))})));
  for(const a of transforms)for(const m of a.points)for(let i=0;i<2;i++)assert.ok(Math.abs(m.physical[i]-m.rendered[i])<1e-8);assert.deepEqual(transforms[0].points.map(m=>m.physical),transforms[1].points.map(m=>m.physical));report[id]=transforms;
 }
 pass('Apex F2-04/F1-05, tiny terminal triangles and opposite faces: keyboard selection and inverse SVG coordinates');
 await select('F2-04');await view('cut');await p.locator('.s11-cut-panel summary').click();assert.ok(await p.locator('.s11-technical').isVisible());assert.match(await p.locator('.s11-technical').textContent(),/F2-04-C4/);await p.locator('.s11-cut-panel summary').click();
 for(const face of ['F1','F3','F4','F2']){await view('layout');await p.locator('[data-face-choice='+face+']').click();}assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),'F2-04');
 await view('cut');await p.locator('.s11-cut-actions button').last().click();assert.equal(await p.locator('#schedule tr[aria-selected=true]').getAttribute('data-sheet-id'),'F2-04');assert.ok(await p.locator('#stock-table-details').evaluate(e=>e.open));
 await p.locator('#sheet-search').fill('F2-04');assert.ok(await p.locator('#schedule tr[data-sheet-id="F2-04"]').isVisible());await p.locator('#clear-sheet-search').click();
 pass('Shared face/sheet/schedule state, per-face recall and exact ID search');
 for(const id of ['F2-04','F1-10'])for(const width of [1440,1024,390,320]){
  await p.setViewportSize({width,height:1000});await select(id);await view('cut');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const boxes=await p.locator('.s11-marking').evaluate(e=>[...e.querySelectorAll('p')].map(p=>{const r=p.getBoundingClientRect();return {text:p.textContent,left:r.left,right:r.right,font:parseFloat(getComputedStyle(p).fontSize)};}));for(const b of boxes){assert.ok(b.left>=0&&b.right<=width);assert.ok(b.font>=14);}report.viewports.push({id,width,noOverflow:true,boxes});await screenshot(id+'-cut-'+width);await view('overview');await screenshot(id+'-plan-'+width);
 }
 await view('cut');const region=p.locator('.s11-figure-scroll').last();await region.focus();await p.keyboard.press('End');await p.keyboard.press('ArrowRight');await p.waitForFunction(()=>[...document.querySelectorAll('.s11-figure-scroll')].at(-1).scrollLeft>0);
 await p.keyboard.press('Tab');await p.keyboard.press('Escape');assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),'F1-10');
 await p.setViewportSize({width:720,height:500});const cdp=await ctx.newCDPSession(p);await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await screenshot('zoom-200-reflow');await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});await cdp.detach();
 pass('1440/1024/390/320, external marking text, keyboard scroll/Tab/Escape and emulated 200% CSS reflow (720px + CDP pinch)');
 await p.setViewportSize({width:1440,height:1000});await select('F2-04');await view('cut');
 await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));assert.doesNotMatch(await p.locator('#cover-print-root').textContent(),/R0|R1/);assert.match(await p.locator('#cover-print-root').textContent(),/конька нет/);await printPDFs();
 for(const [id,value,restore]of [['gross-width','1160','1150'],['working-width','1090','1100'],['connected-L','9950','10000'],['connected-W','7999','8000'],['connected-h','2999','3000'],['step-length','20','10'],['supply-mode','CUT_TO_SIZE','STANDARD_6000']]){
  await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));await set(id,value);await noStale();await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));await noStale();await set(id,restore);await calc();
 }
 pass('Input/width/grid/supply changes clear the frozen snapshot, IDs, charts and beforeprint; no stale PDF');
 for(const [L,count]of [['9950',34],['9951',36]]){await set('connected-L',L);await calc();assert.equal((await snap()).metrics.blankCount,count);await screenshot('count-'+L);}await set('connected-L','10000');
 await set('connected-h','3316');await calc();assert.equal(Math.max(...(await snap()).schedule.map(r=>r.lengthMm)),6000);
 await set('connected-h','3317');await calc(false);await noStale();assert.match(await p.locator('#explanation').textContent(),/S13.*6010/);await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));await noStale();await screenshot('height-3317-full-safe-stop');await set('connected-h','3000');
 await set('connected-L','12000');await calc(false);await noStale();assert.match(await p.locator('#explanation').textContent(),/S13.*6710/);await screenshot('N13-6710-full-safe-stop');
 await set('supply-mode','CUT_TO_SIZE');await calc();assert.equal(Math.max(...(await snap()).schedule.map(r=>r.lengthMm)),6710);await setup();await calc();
 pass('34/36 discontinuity, h3316/3317 full roof failure and N13 6710 failure; N13 CUT_TO_SIZE preserved');
 assert.ok(await p.locator('#cover-ridge').isHidden());
 for(const [id,value,restore]of [['cover-eave','1','0'],['cover-endLapMm','150','']]){await set(id,value);await calc(false);await noStale();await set(id,restore);}await calc();
 await set('family','S20');await calc(false);await noStale();assert.match(await p.locator('#explanation').textContent(),/UNSUPPORTED/);
 await setup();await set('family','S11');await set('connected-L','12000');await set('connected-a','3000');await calc();assert.equal((await snap()).metrics.blankCount,38);assert.match(await p.locator('.s11-legend').textContent(),/R0–R1/);await screenshot('regression-S11');
 await set('family','S12');for(const [id,value]of Object.entries({'connected-r':'3500','connected-a':'2000','connected-c':'2400','connected-h':'2800'}))await set(id,value);await calc();assert.equal((await snap()).metrics.blankCount,38);assert.match(await p.locator('.s11-legend').textContent(),/R0–R1/);await screenshot('regression-S12');
 await set('family','S19');await set('connected-W','9000');await set('connected-r','4000');await set('connected-h','3000');await calc();assert.equal((await snap()).metrics.blankCount,22);
 await set('shape','TRAPEZOID');for(const [id,value]of Object.entries({'trap-bottom':'6000','trap-top':'4500','trap-offset':'500','trap-height':'4000'}))await set(id,value);await calc();assert.equal((await snap()).metrics.blankCount,6);
 await setup();await set('material','METAL_TILE');await calc(false);await noStale();await set('material','PROFILED_SHEET');await setup();await calc();
 pass('Nonzero boundaries, compound mode and metal safe refusal; S20 still unsupported; S11/S12/S19/T17 regressions');
 report.syntheticStorage=await p.evaluate(async()=>{const tests=await import('/qa/project-store.test.mjs');return tests.runProjectStoreChecks();});assert.ok(report.syntheticStorage.every(r=>r.passed));pass('Real IndexedDB in disposable synthetic database: existing CAS, import/export, conflict and future-schema preservation tests',report.syntheticStorage);
 const standalone=await ctx.newPage();for(const file of await (await import('node:fs/promises')).readdir(out)){if(!file.endsWith('.svg'))continue;await standalone.goto(origin+'/evidence/'+file);assert.equal(await standalone.locator('parsererror').count(),0);}await standalone.close();
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='PASS';
}catch(e){report.status='FAIL';report.failure=e.stack;await screenshot('failure').catch(()=>{});throw e;}
finally{await writeFile(resolve(out,'results.json'),JSON.stringify(report,null,2));await browser.close();await new Promise(r=>server.close(r));}
