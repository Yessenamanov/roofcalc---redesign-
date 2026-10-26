// Reproduce against exact packaged bytes in fresh Chrome contexts, never a real PWA.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=resolve('verification/stage18a-ux-corrective'),out=resolve(root,'browser');await mkdir(out,{recursive:true});
const report={cases:[],errors:[],external:[],viewports:[]},origin='http://127.0.0.1:4394';
const server=createServer(async(req,res)=>{const rel=decodeURIComponent(req.url.split('?')[0]),file=resolve(root,'.'+rel+(rel.endsWith('/')?'index.html':''));if(!file.startsWith(root+sep))return res.writeHead(403).end();try{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',/\.(mjs|js)$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.png')?'image/png':'application/json');res.end(await readFile(file));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4394,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'}),p=await ctx.newPage();
p.setDefaultTimeout(15000);p.on('pageerror',e=>report.errors.push(e.message));ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))report.external.push(r.url());});
const pass=(name,evidence)=>{report.cases.push({name,pass:true,evidence});console.log('PASS',name);},snap=()=>p.evaluate(()=>window.physicalSnapshot),stage=s=>p.locator('button[data-stage='+s+']').click(),view=s=>p.locator('button[data-view='+s+']').click();
async function ready(path='app'){await p.goto(origin+'/'+path+'/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);}
async function set(id,value){const e=p.locator('#'+id);await stage(await e.evaluate(e=>e.closest('#input-roof')?'roof':'material'));await e.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});if(await e.evaluate(e=>e.tagName==='SELECT'))await e.selectOption(value);else await e.fill(value);}
async function setup(){for(const [id,value]of Object.entries({mode:'CUSTOM',shape:'CONNECTED',family:'S11','connected-L':'12000','connected-W':'8000','connected-a':'3000','connected-h':'3000','gross-width':'1150','working-width':'1100','step-length':'10','supply-mode':'STANDARD_6000'}))await set(id,value);}
async function calc(valid=true){await stage('material');await p.locator('#calculate').click();await p.waitForFunction(()=>window.physicalSnapshot||document.querySelector('#status').classList.contains('invalid'));assert.equal(!!await snap(),valid,await p.locator('#explanation').textContent());}
async function selectF204(){await view('overview');await p.locator('.s11-roof-svg [data-sheet-id="F2-04"]').click();assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),'F2-04');}
async function noStale(){assert.equal(await snap(),null);assert.equal(await p.locator('#drawing svg,#stock-cut-view svg,#stock-card,#cover-print-root').count(),0);assert.equal(await p.locator('#schedule tr').count(),0);assert.ok(await p.locator('#print-calculation').isDisabled());}
async function exportSVG(selector,name){await writeFile(resolve(out,name),await p.locator(selector).evaluate(e=>{const copy=e.cloneNode(true),style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent=document.querySelector('#stock-style').textContent;copy.prepend(style);return new XMLSerializer().serializeToString(copy);}));}
async function savePanel(name){await p.locator('#stock-cut-view').screenshot({path:resolve(out,name)});}
async function printPDFs(){

    await p.emulateMedia({media:'print'});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
    assert.equal(await p.locator('[data-print-sheet]').first().getAttribute('data-print-sheet'),'F2-04');assert.equal(await p.locator('[data-print-sheet]').count(),38);assert.equal(await p.locator('[data-print-technical]').count(),38);
    assert.ok(await p.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size;}));
    assert.equal(await p.locator('#cover-print-root .s11-roof-svg [aria-pressed=true]').getAttribute('data-sheet-id'),'F2-04');
    assert.equal(await p.locator('#cover-print-root .s11-face-svg [aria-pressed=true]').getAttribute('data-sheet-id'),'F2-04');
    await p.pdf({path:resolve(root,'S11-color.pdf'),preferCSSPageSize:true,printBackground:true});
    // Convert computed colors only. Same DOM, same vector geometry and text.
    await p.addStyleTag({content:'@page{@top-left{color:#333}@bottom-right{color:#666}}'});
    await p.evaluate(()=>{window.evidenceGray=()=>{const root=document.querySelector('#cover-print-root');if(!root)return;const rows=[root,...root.querySelectorAll('*')].map(e=>[e,...['color','background-color','border-top-color','border-right-color','border-bottom-color','border-left-color','fill','stroke'].map(k=>[k,getComputedStyle(e).getPropertyValue(k)])]);for(const [e,...props]of rows)for(const [key,value]of props){const m=value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);if(m){const g=Math.round(+m[1]*.2126 + +m[2]*.7152 + +m[3]*.0722);e.style.setProperty(key,`rgba(${g},${g},${g},${m[4]??1})`,'important');}}};addEventListener('beforeprint',window.evidenceGray);window.evidenceGray();});
    await p.pdf({path:resolve(root,'S11-grayscale.pdf'),preferCSSPageSize:true,printBackground:true});await p.evaluate(()=>{removeEventListener('beforeprint',window.evidenceGray);delete window.evidenceGray;});await p.emulateMedia({media:'screen'});
    pass('Color/grayscale PDF from same snapshot; print plan highlights F2-04, 38 diagrams + complete technical section');
  
}
try{
 if(process.argv.includes('--final-visual')){
  await ready();await setup();await calc();await selectF204();await view('cut');
  const crops=await p.evaluate(async()=>{const {connectedCutSVG}=await import('./prototype/connected-stock-ui.mjs');return window.physicalSnapshot.schedule.map(r=>{const svg=connectedCutSVG(r,{detail:true});return {id:r.id,marks:r.markingPoints,low:+svg.dataset.detailLow,high:+svg.dataset.detailHigh};});});
  for(const r of crops){if(r.marks.length===1)assert.equal(r.low,0);for(const m of r.marks)assert.ok(m.point[1]>=r.low&&m.point[1]<=r.high);}
  report.crops=crops;
  for(const width of [1440,1024,390,320]){await p.setViewportSize({width,height:1000});await view('cut');await savePanel('after-F2-04-'+width+'.png');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:resolve(out,'screen-cut-'+width+'.png'),fullPage:true});}
  await p.setViewportSize({width:320,height:844});const region=p.locator('.s11-figure-scroll').last();await region.focus();await p.keyboard.press('End');await p.keyboard.press('ArrowRight');await p.waitForFunction(()=>[...document.querySelectorAll('.s11-figure-scroll')].at(-1).scrollLeft>0);assert.ok(await region.evaluate(e=>e.scrollLeft>0));await region.screenshot({path:resolve(out,'mobile-320-detail-scrolled.png')});
  await p.setViewportSize({width:1440,height:1000});await selectF204();await view('cut');await exportSVG('.s11-source-svg','03-F2-04-source.svg');await exportSVG('.s11-detail-svg','03-F2-04-detail.svg');await printPDFs();pass('All38 crop bounds; boundary triangles include eave; mobile keyboard scrolling works');report.status='PASS';
 }
 else if(process.argv.includes('--pdf-only')){await ready();await setup();await calc();await selectF204();await view('cut');await printPDFs();report.status='PASS';}
 else{
  await ready('baseline-app');await setup();await calc();await selectF204();await view('cut');const before=await snap();await savePanel('before-F2-04-1440.png');await writeFile(resolve(out,'before-snapshot.json'),JSON.stringify(before,null,2));
  await ready();await setup();await calc();await selectF204();await view('cut');const s=await snap();assert.deepEqual(s,before);await writeFile(resolve(out,'snapshot.json'),JSON.stringify(s,null,2));
  pass('Same input, byte-equivalent snapshot before/after; 38 sources, unchanged IDs and metrics');
  const geometry=await p.locator('#stock-cut-view').evaluate(panel=>[...panel.querySelectorAll('svg')].map(svg=>{const scale=+svg.dataset.scale,ox=+svg.dataset.originX,oy=+svg.dataset.originY;return {scale,kind:svg.classList.contains('s11-detail-svg')?'detail':'source',points:[...svg.querySelectorAll('[data-point-id]')].map(e=>({id:e.dataset.pointId,physical:[+e.dataset.u,+e.dataset.v],rendered:[(+e.getAttribute('cx')-ox)/scale,(oy-+e.getAttribute('cy'))/scale]})),retained:svg.querySelector('[data-retained-sheet]').getAttribute('points')};}));
  for(const g of geometry)for(const mark of g.points)for(let i=0;i<2;i++)assert.ok(Math.abs(mark.physical[i]-mark.rendered[i])<1e-8);
  assert.deepEqual(geometry[0].points.map(p=>p.physical),geometry[1].points.map(p=>p.physical));assert.ok(geometry[1].scale>geometry[0].scale*3);report.geometry=geometry;
  assert.ok(await p.locator('.s11-cut-panel details').evaluate(e=>!e.open));assert.equal(await p.locator('.s11-cut-panel>.s11-ledger').count(),0);
  await p.locator('.s11-cut-panel summary').click();assert.ok(await p.locator('.s11-technical').isVisible());assert.match(await p.locator('.s11-technical').textContent(),/F2-04-C4/);await p.locator('.s11-cut-panel summary').click();
  pass('Inverse SVG transforms reproduce physical A/B/C in both views, positive x right / y up; technical detail reachable');
  await exportSVG('.s11-source-svg','03-F2-04-source.svg');await exportSVG('.s11-detail-svg','03-F2-04-detail.svg');
  await view('overview');await exportSVG('.s11-roof-svg','01-S11-plan.svg');
  await view('layout');
  for(const face of ['F1','F3','F4','F2']){await p.locator('[data-face-choice='+face+']').click();assert.ok(await p.locator('.stock-view[data-face-id='+face+']').isVisible());await exportSVG('.stock-view[data-face-id='+face+'] svg','02-'+face+'.svg');await p.locator('.stock-view[data-face-id='+face+']').screenshot({path:resolve(out,'face-'+face+'.png')});}
  assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),'F2-04');await view('cut');assert.equal(await p.locator('.s11-cut-panel').getAttribute('data-sheet-id'),'F2-04');
  for(const face of ['F1','F3','F4','F2'])await p.locator('.s11-face-picker [data-s11-face='+face+']').click();assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),'F2-04');
  await view('overview');await p.locator('.s11-roof-svg [data-sheet-id="F2-04"]').focus();await p.keyboard.press('Enter');await view('cut');
  const back=p.locator('.s11-cut-actions button').first();await back.focus();await p.keyboard.press('Enter');assert.ok(await p.locator('.s11-roof-svg').isVisible());assert.equal(await p.locator('.s11-sheet[aria-pressed=true]').first().getAttribute('data-sheet-id'),'F2-04');
  await view('cut');await p.locator('.s11-cut-actions button').last().focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#schedule tr[aria-selected=true]').getAttribute('data-sheet-id'),'F2-04');assert.ok(await p.locator('#stock-table-details').evaluate(e=>e.open));
  pass('F2-04 → F1 → F3 → F4 → F2 restores F2-04 via both face controls; keyboard plan/cut/schedule same ID');
  for(const width of [1440,1024,390,320]){await p.setViewportSize({width,height:1000});await view('cut');await savePanel('after-F2-04-'+width+'.png');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const accessible=await p.locator('.s11-marking').evaluate(e=>[...e.querySelectorAll('p')].map(p=>{const r=p.getBoundingClientRect();return {text:p.textContent,left:r.left,right:r.right,font:parseFloat(getComputedStyle(p).fontSize)};}));
    for(const r of accessible){assert.ok(r.left>=0&&r.right<=width);assert.ok(r.font>=14);}
    assert.match(await p.locator('.s11-source-status').textContent(),/6\s*000 × 1\s*150.*DRAFT/);assert.equal(await p.locator('.s11-cut-actions button:visible').count(),2);
    report.viewports.push({width,noDocumentOverflow:true,dimensions:accessible});await p.screenshot({path:resolve(out,'screen-cut-'+width+'.png'),fullPage:true});await view('overview');await p.screenshot({path:resolve(out,'screen-plan-'+width+'.png'),fullPage:true});
  }
  await p.setViewportSize({width:720,height:500});await view('cut');const cdp=await ctx.newCDPSession(p);await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:resolve(out,'zoom-200.png'),fullPage:true});await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});await cdp.detach();
  pass('1440/1024/390/320 CSS and 200% scale + reflow: actual text boxes within viewport, readable external dimensions/actions');
  await p.setViewportSize({width:1440,height:1000});await selectF204();await view('cut');
  assert.equal(await p.locator('#stock-purchase-summary .s11-contour-note').count(),1);
  if(!process.argv.includes('--no-pdf'))await printPDFs();
  for(const [id,value,restore]of [['gross-width','1160','1150'],['connected-h','3100','3000'],['supply-mode','CUT_TO_SIZE','STANDARD_6000']]){await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));await set(id,value);await noStale();await set(id,restore);await calc();}pass('Changed source/input/supply invalidates snapshot, labels, source and detail SVG, print and schedule');
  await set('connected-h','4492');await calc(false);await noStale();assert.match(await p.locator('#explanation').textContent(),/6020/);await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));assert.equal(await p.locator('[data-print-sheet],.s11-contour-note').count(),0);await p.screenshot({path:resolve(out,'refusal-6020.png'),fullPage:true});pass('6020 > 6000 rejects entire roof; beforeprint cannot create partial successful purchase');
  await set('connected-h','3000');await set('cover-eave','10');await calc(false);await noStale();await set('cover-eave','0');await calc();
  for(const [id,value]of Object.entries({'connected-W':'2','connected-a':'5501','connected-h':'1','gross-width':'1101'}))await set(id,value);await calc();const tiny=await snap(),r=tiny.schedule.find(r=>r.markingPoints.some((m,i,a)=>i&&Math.abs(m.point[1]-a[i-1].point[1])>0&&Math.abs(m.point[1]-a[i-1].point[1])<.001));assert.ok(r,'real near-zero diagonal height fixture');await view('overview');await p.locator('.s11-face-picker [data-s11-face='+r.faceId+']').click();await p.locator('.s11-picker [data-sheet-id="'+r.id+'"]').click();await view('cut');assert.ok(await p.locator('.s11-short-segment').isVisible());assert.match(await p.locator('.s11-short-segment').textContent(),/0,000/);await savePanel('near-zero-diagonal.png');pass('Real 1 mm diagonal with near-zero height retains positive delta in external dimensions',r.id);
  for(const [id,value]of Object.entries({'gross-width':'1150','connected-a':'3000','connected-h':'3000',family:'S19','connected-W':'9000'}))await set(id,value);await calc();assert.equal((await snap()).schedule.length,22);assert.equal(await p.locator('.s11-contour-note').count(),0);await view('overview');await p.screenshot({path:resolve(out,'regression-S19.png'),fullPage:true});
  await set('shape','TRAPEZOID');for(const [id,value]of Object.entries({'trap-bottom':'6000','trap-top':'4500','trap-offset':'500','trap-height':'4000'}))await set(id,value);await calc();assert.equal((await snap()).metrics.blankCount,6);assert.equal(await p.locator('.s11-contour-note').count(),0);
  await set('shape','CONNECTED');await set('family','S11');await set('connected-W','8000');await set('supply-mode','CUT_TO_SIZE');await calc();assert.equal((await snap()).supply,undefined);assert.equal(await p.locator('.s11-contour-note').count(),0);
  pass('Contour warning derives from S11 validated stock adapter only; absent S19/T17/CUT_TO_SIZE; nonzero overhang refused');
  const standalone=await ctx.newPage();for(const name of ['01-S11-plan.svg','02-F1.svg','02-F2.svg','02-F3.svg','02-F4.svg','03-F2-04-source.svg','03-F2-04-detail.svg']){await standalone.goto(origin+'/browser/'+name);assert.equal(await standalone.locator('parsererror').count(),0);}await standalone.close();
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='PASS';
 }
}catch(e){report.status='FAIL';report.failure=e.stack;await p.screenshot({path:resolve(out,'failure.png'),fullPage:true}).catch(()=>{});throw e;}
finally{await writeFile(resolve(out,process.argv.includes('--final-visual')?'results-final-visual.json':process.argv.includes('--pdf-only')?'results-print-final.json':'results.json'),JSON.stringify(report,null,2));await browser.close();await new Promise(r=>server.close(r));}
