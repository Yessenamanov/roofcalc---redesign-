// Real Chrome, disposable context and synthetic inputs only. No PWA registration.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=resolve('verification/stage18d'),out=resolve(root,'browser');await mkdir(out,{recursive:true});
const report={cases:[],errors:[],external:[],viewports:[]},origin='http://127.0.0.1:4398',sha=b=>createHash('sha256').update(b).digest('hex');
const server=createServer(async(req,res)=>{
  const u=new URL(req.url,origin);let rel=decodeURIComponent(u.pathname),base=resolve(root,'app');
  if(rel==='/qa/project-store.test.mjs'){res.setHeader('Content-Type','text/javascript');return res.end((await readFile('prototype/project-store.test.mjs','utf8')).replaceAll("from './","from '/prototype/"));}
  if(rel.startsWith('/baseline/')){base=resolve(root,'baseline');rel=rel.slice(9);}
  else if(rel.startsWith('/app/'))rel=rel.slice(4);
  const file=resolve(base,'.'+rel+(rel.endsWith('/')?'index.html':''));if(!file.startsWith(base+sep))return res.writeHead(403).end();
  try{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.png')?'image/png':'application/json');res.end(await readFile(file));}catch{res.writeHead(404).end();}
});await new Promise((r,j)=>{server.on('error',j);server.listen(4398,'127.0.0.1',r);});
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'}),p=await ctx.newPage();
p.setDefaultTimeout(15000);p.on('pageerror',e=>report.errors.push(e.message));ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))report.external.push(r.url());});
const pass=name=>{report.cases.push({name,pass:true});console.log('PASS',name);},stage=s=>p.locator('button[data-stage='+s+']').click(),view=s=>p.locator('button[data-view='+s+']').click();
async function ready(route='/'){await p.goto(origin+route);await p.waitForFunction(()=>!document.querySelector('.controls').inert);}
async function set(id,value){const e=p.locator('#'+id);await stage(await e.evaluate(e=>e.closest('#input-roof')?'roof':'material'));await e.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});if(await e.evaluate(e=>e.tagName==='SELECT'))await e.selectOption(value);else await e.fill(value);}
async function setup(){for(const [id,value]of Object.entries({mode:'CUSTOM',shape:'CONNECTED',family:'S13','connected-L':'10000','connected-W':'8000','connected-h':'3000','gross-width':'1150','working-width':'1100','step-length':'10','supply-mode':'STANDARD_6000'}))await set(id,value);}
async function calc(valid=true){await stage('material');await p.locator('#calculate').click();await p.waitForFunction(()=>window.physicalSnapshot||document.querySelector('#status').classList.contains('invalid'));assert.equal(!!await p.evaluate(()=>window.physicalSnapshot),valid);}
async function selectRoof(id){await view('overview');const e=p.locator('.s11-roof-svg [data-sheet-id="'+id+'"]');await e.focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),id);}
async function printDOM(){await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));return p.locator('#cover-print-root').innerHTML();}
let acceptedPrint;
try{
  await ready('/baseline/');await setup();await calc();await selectRoof('F2-04');acceptedPrint=await printDOM();
  pass('Accepted Stage18C print DOM captured from exact baseline ZIP');
  const build=JSON.parse(await readFile(resolve(root,'build.json'),'utf8'));
  for(const route of ['/','/app/']){await ready(route);assert.equal(await p.locator('meta[name=roof-build]').getAttribute('content'),build.version);for(const f of build.files){const r=await ctx.request.get(origin+route+f.path);assert.equal(r.status(),200);assert.equal(sha(await r.body()),f.sha256,f.path);}}
  await setup();await calc();assert.deepEqual(await p.evaluate(()=>window.physicalSnapshot),JSON.parse(await readFile(resolve(root,'snapshot.json'),'utf8')));
  const s=JSON.parse(await readFile(resolve(root,'snapshot.json'),'utf8')),allocation=JSON.parse(await readFile(resolve(root,'allocation.json'),'utf8'));
  assert.equal(await p.locator('#cocut-comparison').getAttribute('data-status'),'AVAILABLE_TEST_ONLY');assert.equal(await p.locator('#cocut-comparison').evaluate(e=>e.open),false);
  const purchase=await p.locator('#stock-purchase-summary').textContent(),table=await p.locator('#schedule').innerHTML();assert.match(purchase,/36 цельных деталей.*36 отдельных исходников/);assert.match(purchase,/216 м.*248,4 м²/);assert.ok(!purchase.includes('20 исходников'));
  pass('Final candidate at / and /app/: every resource SHA, browser/Node snapshot equality and primary 36 sources');
  await p.locator('#cocut-comparison>summary').click();
  for(const src of allocation.sources){
    await p.locator('#cocut-source').selectOption(src.plannedSourceId);assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),src.pieces[0].sheetId);
    for(const piece of src.pieces){await p.locator('#cocut-selected-source [data-cocut-sheet="'+piece.sheetId+'"]').click();assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),piece.sheetId);assert.equal(await p.locator('#stock-cut-view .s11-cut-panel').getAttribute('data-sheet-id'),piece.sheetId);assert.equal(await p.locator('#schedule tr[aria-selected=true]').getAttribute('data-sheet-id'),piece.sheetId);}
  }
  assert.equal(await p.locator('#stock-purchase-summary').textContent(),purchase);assert.equal(await p.locator('#schedule tr').count(),36);
  // Main table values remain equal; selection-only aria state is normalized.
  assert.equal((await p.locator('#schedule').innerHTML()).replaceAll('aria-selected="true"','aria-selected="false"'),table.replaceAll('aria-selected="true"','aria-selected="false"'));
  assert.deepEqual(await p.evaluate(()=>window.physicalSnapshot),s);
  await selectRoof('F1-10');assert.equal(await p.locator('#cocut-source').inputValue(),'P13-SRC-01');assert.match(await p.locator('#cocut-selected-source').textContent(),/F1-10.*возможность крепления не подтверждена/);
  pass('All 20 sources /36 sheet IDs: selector, source buttons, roof keyboard selection, physical cut card and schedule share IDs; purchase unchanged');
  const svgRows=await p.locator('#cocut-all-sources svg').evaluateAll(es=>es.map(e=>({id:e.dataset.plannedSourceId,xml:new XMLSerializer().serializeToString(e),k:+e.dataset.scale,ox:+e.dataset.originX,oy:+e.dataset.originY,polygons:[...e.querySelectorAll('[data-retained-sheet]')].map(p=>({id:p.dataset.retainedSheet,points:p.getAttribute('points').split(' ').map(s=>s.split(',').map(Number))}))})));
  for(const row of svgRows){await writeFile(resolve(out,row.id+'.svg'),row.xml);const src=allocation.sources.find(s=>s.plannedSourceId===row.id);for(const poly of row.polygons){const real=src.pieces.find(p=>p.sheetId===poly.id).retainedPolygon;for(const [i,[x,y]]of poly.points.entries()){assert.ok(Math.abs((row.oy-y)/row.k-real[i][0])<1e-8);assert.ok(Math.abs((x-row.ox)/row.k-real[i][1])<1e-8);}}}
  const ids=await p.locator('[id]').evaluateAll(es=>es.map(e=>e.id));assert.equal(ids.length,new Set(ids).size);
  pass('20 standalone SVGs: all 36 true contours inverse-transform to runtime polygons; unique DOM IDs');
  await view('overview');await writeFile(resolve(out,'roof-plan.svg'),await p.locator('.s11-roof-svg').evaluate(e=>new XMLSerializer().serializeToString(e)));
  for(const width of [1440,390,320]){
    await p.setViewportSize({width,height:1000});await selectRoof('F1-10');
    await p.locator('#cocut-comparison').evaluate(e=>e.open=false);await p.screenshot({path:resolve(out,'collapsed-'+width+'.png'),fullPage:true});
    await p.locator('#cocut-comparison>summary').click();await p.locator('#cocut-selected-source').scrollIntoViewIfNeeded();
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const boxes=await p.locator('#cocut-comparison p,#cocut-comparison>summary,#cocut-source').evaluateAll(es=>es.filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,font:parseFloat(getComputedStyle(e).fontSize)};}));for(const b of boxes){assert.ok(b.left>=0&&b.right<=width);assert.ok(b.font>=14);}
    await p.locator('#cocut-comparison').screenshot({path:resolve(out,'comparison-'+width+'.png')});
    report.viewports.push({width,noOverflow:true,textFontAtLeast14:true});
  }
  pass('Desktop 1440 /mobile 390 and 320: collapsed/expanded comparison, numbers outside SVG, no page overflow');
  await p.setViewportSize({width:1440,height:1000});await selectRoof('F2-04');
  assert.equal(await printDOM(),acceptedPrint);assert.equal(await p.locator('#cover-print-root [data-print-sheet]').count(),36);assert.ok(!(await p.locator('#cover-print-root').textContent()).includes('P13-SRC'));
  await p.emulateMedia({media:'print'});assert.ok(await p.locator('#cocut-comparison').isHidden());
  await p.pdf({path:resolve(root,'S13-color.pdf'),preferCSSPageSize:true,printBackground:true});
  await p.addStyleTag({content:'@page{@top-left{color:#333}@bottom-right{color:#666}}'});
  await p.evaluate(()=>{window.evidenceGray=()=>{const root=document.querySelector('#cover-print-root');if(!root)return;for(const e of [root,...root.querySelectorAll('*')])for(const key of ['color','background-color','border-top-color','border-right-color','border-bottom-color','border-left-color','fill','stroke']){const value=getComputedStyle(e).getPropertyValue(key),m=value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);if(m){const g=Math.round(+m[1]*.2126 + +m[2]*.7152 + +m[3]*.0722);e.style.setProperty(key,`rgba(${g},${g},${g},${m[4]??1})`,'important');}}};addEventListener('beforeprint',window.evidenceGray);window.evidenceGray();});
  await p.pdf({path:resolve(root,'S13-grayscale.pdf'),preferCSSPageSize:true,printBackground:true});
  await p.evaluate(()=>{removeEventListener('beforeprint',window.evidenceGray);delete window.evidenceGray;});await p.emulateMedia({media:'screen'});
  pass('Active print DOM byte-equal accepted baseline: 36 sources, 36 working diagrams; experimental allocation excluded from color and grayscale PDF');
  await set('connected-L','10001');assert.equal(await p.locator('#cocut-comparison').count(),0);assert.equal(await p.locator('#cover-print-root svg').count(),0);assert.equal(await p.evaluate(()=>window.physicalSnapshot),null);assert.ok(await p.locator('#print-calculation').isDisabled());
  await calc();assert.equal(await p.locator('#cocut-comparison').getAttribute('data-status'),'UNAVAILABLE');assert.equal(await p.locator('#cocut-comparison svg').count(),0);
  await set('connected-L','10000');await calc();assert.equal(await p.locator('#cocut-comparison').evaluate(e=>e.open),false);assert.equal(await p.locator('#cocut-comparison').getAttribute('data-status'),'AVAILABLE_TEST_ONLY');
  await set('connected-h','3317');await calc(false);assert.equal(await p.locator('#cocut-comparison').count(),0);assert.equal(await p.locator('#schedule tr').count(),0);
  pass('Input mutation clears comparison, SVGs and print immediately; changed-valid P13 unsupported, return requires recalculation, >6000 whole-roof STOP');
  await ready();
  const stored=await p.evaluate(async()=>{const {runProjectStoreChecks,runSurveyStoreChecks}=await import('/qa/project-store.test.mjs');return {projects:await runProjectStoreChecks(),survey:await runSurveyStoreChecks()};});report.indexedDB=stored;
  pass('Existing real-browser IndexedDB/JSON/CAS suite in isolated synthetic database');
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='PASS';await writeFile(resolve(root,'browser.json'),JSON.stringify(report,null,2));
}catch(error){report.status='FAIL';report.failure=error.stack;await writeFile(resolve(root,'browser.json'),JSON.stringify(report,null,2));await p.screenshot({path:resolve(out,'failure.png'),fullPage:true});throw error;}
finally{await ctx.close();await browser.close();await new Promise(r=>server.close(r));}
