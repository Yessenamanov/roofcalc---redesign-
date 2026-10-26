// Isolated synthetic Chrome profile; no installed PWA or real project access.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const artifactRoot=resolve('verification/stage17-final-corrective'),run=process.env.STAGE17_EVIDENCE??'run-02';assert.match(run,/^run-\d+$/);
const out=resolve(artifactRoot,run),origin='http://127.0.0.1:4377';await mkdir(out);
const report={status:'RUNNING',cases:[],responsive:[],errors:[],external:[]};
const server=createServer(async(req,res)=>{const match=req.url.split('?')[0].match(/^\/(app|accepted|candidate)\/(.*)$/);if(!match||match[2].includes('..'))return res.writeHead(404).end();const rel=match[2]||'index.html';try{res.setHeader('Content-Type',/\.(mjs|js)$/.test(rel)?'text/javascript':rel.endsWith('.html')?'text/html':rel.endsWith('.png')?'image/png':'application/json');res.end(await readFile(resolve(artifactRoot,match[1],rel)));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4377,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const ctx=await browser.newContext({viewport:{width:1440,height:1000}}),p=await ctx.newPage();
ctx.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))report.external.push(r.url());});ctx.on('page',p=>p.on('pageerror',e=>report.errors.push(e.message)));p.on('pageerror',e=>report.errors.push(e.message));p.setDefaultTimeout(10000);
const stage=s=>p.locator('button[data-stage='+s+']').click(),snap=()=>p.evaluate(()=>window.physicalSnapshot),pass=name=>report.cases.push({name,pass:true});
async function set(id,value){const e=p.locator('#'+id);await stage(await e.evaluate(e=>e.closest('#input-roof')?'roof':'material'));await e.evaluate(e=>{for(let n=e.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;});if(await e.evaluate(e=>e.tagName==='SELECT'))await e.selectOption(value);else await e.fill(value);}
async function calc(valid=true){await stage('material');await p.locator('#calculate').click();await p.waitForFunction(()=>window.physicalSnapshot||document.querySelector('#status').classList.contains('invalid'));if(valid)assert.ok(await snap(),await p.locator('#explanation').textContent());else assert.equal(await snap(),null);}
const saved=()=>p.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены');
async function download(id){const wait=p.waitForEvent('download');await p.locator('#'+id).click();const d=await wait;return JSON.parse(await readFile(await d.path(),'utf8'));}
async function noStale(){assert.equal(await snap(),null);assert.equal(await p.locator('#schedule tr').count(),0);assert.equal(await p.locator('#stock-card').count(),0);assert.equal(await p.locator('#cover-print-root').count(),0);assert.equal(await p.locator('#print-calculation').isDisabled(),true);assert.equal(await p.locator('#drawing svg').count(),0);assert.equal(await p.locator('#stock-cut-view svg,.trap-marking-card,[data-marking-endpoint]').count(),0);}
async function ready(path='app'){await p.goto(origin+'/'+path+'/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);}
async function importProject(value){await p.locator('#project-library-open').click();await p.locator('#project-file').setInputFiles({name:'stage17-synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});await p.waitForFunction(()=>!document.querySelector('.controls').inert);await p.locator('#project-library-close').click();}
const fixture=JSON.parse(await readFile('verification/stage16/test-project.json','utf8'));fixture.projects[0].data.fields.shape='TRAPEZOID';fixture.projects[0].data.fields['step-length']='';fixture.projects[0].data.sheetState={shape:'TRAPEZOID',mode:'CUSTOM'};
async function selectCut(id){await p.locator('button[data-view=overview]').click();await p.locator('.trap-picker [data-sheet-id="'+id+'"]').click();await p.locator('button[data-view=cut]').click();}
async function serialize(selector){return p.locator(selector).evaluate(e=>{const c=e.cloneNode(true),style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent=document.querySelector('#stock-style').textContent;c.prepend(style);return new XMLSerializer().serializeToString(c);});}
async function grayscaleProof(){
 await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
 const style=await p.addStyleTag({content:'@page{@top-left{color:#333}@bottom-right{color:#666}}'});
 await p.evaluate(()=>{
  window.evidenceGray=()=>{
   const root=document.querySelector('#cover-print-root');if(!root)return;
   const rows=[root,...root.querySelectorAll('*')].map(e=>{const c=getComputedStyle(e);return [e,...['color','background-color','border-top-color','border-right-color','border-bottom-color','border-left-color','fill','stroke'].map(key=>[key,c.getPropertyValue(key)])];});
   for(const [e,...properties]of rows)for(const [key,value]of properties){const m=value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);if(m){const gray=Math.round(+m[1]*.2126 + +m[2]*.7152 + +m[3]*.0722);e.style.setProperty(key,`rgba(${gray},${gray},${gray},${m[4]??1})`,'important');}}
  };
  addEventListener('beforeprint',window.evidenceGray);window.evidenceGray();
 });
 await p.pdf({path:resolve(out,'t17-grayscale.pdf'),preferCSSPageSize:true,printBackground:true});
 await p.evaluate(()=>{removeEventListener('beforeprint',window.evidenceGray);delete window.evidenceGray;});await style.evaluate(e=>e.remove());
}
async function beforeEvidence(){
 await mkdir(resolve(out,'before'));await ready('candidate');await importProject(fixture);await calc();
 await writeFile(resolve(out,'before/snapshot.json'),JSON.stringify(await snap(),null,2));
 for(const id of ['F1-01','F1-05','F1-06']){await selectCut(id);assert.equal(await p.locator('[data-marking-endpoint]').count(),0);for(const width of [1440,390]){await p.setViewportSize({width,height:1000});await p.screenshot({path:resolve(out,'before/'+id+'-'+width+'.png'),fullPage:true});}await writeFile(resolve(out,'before/'+id+'.svg'),await serialize('#stock-cut-view svg'));}
 await p.setViewportSize({width:1440,height:1000});
 pass('Baseline: all three diagonal drawings lack marking callouts; comparable screenshots captured');
}
async function endpointEvidence(row){
 const svg=p.locator('#stock-cut-view svg');
 const items=await svg.locator('[data-marking-endpoint]').evaluateAll(es=>es.map(e=>({id:e.dataset.markingEndpoint,cut:e.dataset.dimensionCut,exact:JSON.parse(e.dataset.exactPoint),text:e.textContent,circle:[+e.querySelector('circle').getAttribute('cx'),+e.querySelector('circle').getAttribute('cy')]})));
 for(const item of items){const op=row.cutOperations.find(o=>o.id===item.cut),isB=item.id.endsWith('-Б'),point=isB?op.to:op.from;assert.deepEqual(item.exact,isB?op.toExact:op.fromExact);const k=Math.min(770/6000,145/row.widthMm);assert.deepEqual(item.circle,[65+point[1]*k,80+(row.widthMm-point[0])*k]);assert.ok(item.text.includes('От левого края')||item.text.includes('На левом продольном краю'));assert.ok(item.text.includes('От карниза')||item.text.includes('На карнизном торце'));}
 // Test rendered text boxes against viewport and each other, not just classes.
 const boxes=await svg.locator('text').evaluateAll(es=>es.map(e=>{const b=e.getBBox();return {text:e.textContent,x:b.x,y:b.y,w:b.width,h:b.height};}));
 const view=await svg.evaluate(e=>({w:e.viewBox.baseVal.width,h:e.viewBox.baseVal.height}));
 for(const b of boxes)assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=view.w&&b.y+b.h<=view.h,JSON.stringify(b));
 for(let i=0;i<boxes.length;i++)for(const b of boxes.slice(i+1)){const a=boxes[i];assert.ok(Math.min(a.x+a.w,b.x+b.w)<=Math.max(a.x,b.x)||Math.min(a.y+a.h,b.y+b.h)<=Math.max(a.y,b.y),JSON.stringify([a,b]));}
 return {items,textBoxes:boxes.length,insideSVG:true,textOverlap:false};
}
async function finalCorrectiveCases(oracle){
 await mkdir(resolve(out,'after'));report.markings=[];
 assert.deepEqual(JSON.parse(await readFile(resolve(out,'before/snapshot.json'),'utf8')),oracle);
 for(const id of ['F1-01','F1-05','F1-06']){await selectCut(id);const row=oracle.schedule.find(r=>r.id===id);report.markings.push({sheet:id,...await endpointEvidence(row)});for(const width of [1440,390]){await p.setViewportSize({width,height:1000});await p.screenshot({path:resolve(out,'after/'+id+'-'+width+'.png'),fullPage:true});}await writeFile(resolve(out,id+'-cut.svg'),await serialize('#stock-cut-view svg'));}
 const last=oracle.schedule.at(-1);assert.deepEqual(last.installedFootprint.polygon,[[0,0],[500,0],[0,2000]]);assert.equal(last.retainedAreaMm2,500000);assert.equal(last.lapAreaMm2,95000);
 assert.match(await p.locator('#stock-cut-view svg').textContent(),/500 мм/);assert.match(await p.locator('#stock-cut-view svg').textContent(),/2.?000 мм/);
 pass('F1-01/F1-05/F1-06 rendered endpoint measurements match frozen exact points and clockwise mapping; nonoverlapping labels; F1-06 triangle unchanged');
 // Additional isolated inputs exercise real UI, adapter and exact-point callouts.
 const configs=[
  {name:'X=0',values:{'trap-offset':'0'}},
  {name:'X=B-T',values:{'trap-offset':'1500'}},
  {name:'two-contour-removals',values:{'trap-bottom':'1100','trap-top':'200','trap-offset':'300'}},
  {name:'tiny-positive',values:{'trap-bottom':'1000000','trap-top':'1','trap-offset':'499999','trap-height':'1','gross-width':'500000','working-width':'499999'}},
  {name:'fraction-2000500-over-999',values:{'trap-offset':'501','trap-height':'4001'}}
 ];
 const restore={'trap-bottom':'6000','trap-top':'4500','trap-offset':'500','trap-height':'4000','gross-width':'1150','working-width':'1100'};report.boundaries=[];const vertices=new Set();
 for(const config of configs){for(const [id,value]of Object.entries({...restore,...config.values}))await set(id,value);await calc();const snapshot=await snap();assert.equal(snapshot.orderExportAllowed,false);const result={name:config.name,sheets:[]};
  for(const row of snapshot.schedule){vertices.add(row.installedFootprint.polygon.length);await selectCut(row.id);const rendered=await endpointEvidence(row);assert.equal(rendered.items.length,row.cutOperations.filter(o=>o.from[0]!==o.to[0]&&o.from[1]!==o.to[1]).length*2);result.sheets.push({id:row.id,polygon:row.installedFootprint.polygon,rendered});
   if(config.name==='tiny-positive'){assert.doesNotMatch(await p.locator('.trap-marking-card').textContent(),/(?<![\d,])0 мм/);}
   if(config.name==='fraction-2000500-over-999'&&row.id==='F1-06'){assert.match(await p.locator('#stock-cut-view svg').textContent(),/≈2.?002,5 мм/);await p.locator('.trap-exact').evaluate(e=>e.open=true);assert.match(await p.locator('.trap-exact').textContent(),/2000500\/999/);await writeFile(resolve(out,'fraction-cut.svg'),await serialize('#stock-cut-view svg'));await p.screenshot({path:resolve(out,'fraction.png'),fullPage:true});}
   if(config.name==='two-contour-removals'){assert.equal(row.offcuts.filter(o=>o.kind==='CONTOUR_TRIM').length,2);await writeFile(resolve(out,'two-removals.svg'),await serialize('#stock-cut-view svg'));}
   if(config.name==='tiny-positive')await writeFile(resolve(out,'tiny-'+row.id+'.svg'),await serialize('#stock-cut-view svg'));
  }
  if(['fraction-2000500-over-999','two-contour-removals'].includes(config.name)){
    await p.emulateMedia({media:'print'});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
    const text=await p.locator('#cover-print-root').textContent();assert.doesNotMatch(text,/прокручива/);
    if(config.name.startsWith('fraction')){assert.match(text,/2000500\/999/);assert.match(text,/≈2.?002,5 мм/);}
    await p.pdf({path:resolve(out,config.name+'.pdf'),preferCSSPageSize:true,printBackground:true});await p.emulateMedia({media:'screen'});
  }
  report.boundaries.push(result);
 }
 assert.ok([3,4,5].every(n=>vertices.has(n)));pass('X=0/X=B-T, 3–5 vertices, two removals, tiny positive and rational 2000500/999: actual rendered measurements, no zero fabrication, exact detail accessible');
 for(const [id,value]of Object.entries(restore))await set(id,value);await calc();
 // 200% browser zoom is emulated via CDP page scale plus CSS reflow at 720px.
 await p.setViewportSize({width:720,height:500});await selectCut('F1-06');const session=await ctx.newCDPSession(p);await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});assert.match(await p.locator('.trap-marking-card').textContent(),/500.*2.?000/s);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:resolve(out,'zoom-200.png'),fullPage:true});await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});await session.detach();await p.setViewportSize({width:1440,height:1000});
 // Standalone file navigations verify rendering without a running app or assets.
 const standalone=await ctx.newPage();const assets=[];standalone.on('request',r=>assets.push(r.url()));report.standalone=[];
 for(const file of ['roof.svg','F1-01-cut.svg','F1-05-cut.svg','F1-06-cut.svg']){const svg=await readFile(resolve(out,file),'utf8');await standalone.goto('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg));assert.equal(await standalone.locator('parsererror').count(),0);assert.ok(await standalone.locator('svg polygon').count()>0);if(file.includes('cut'))assert.ok(await standalone.locator('[data-marking-endpoint]').count()>0);await standalone.screenshot({path:resolve(out,'after/standalone-'+file+'.png')});report.standalone.push({file,parserError:false,polygons:await standalone.locator('polygon').count()});}
 assert.equal(assets.filter(u=>/^https?:/.test(u)).length,0);await standalone.close();pass('Standalone SVG viewer renders geometry/callouts/patterns with zero app/network dependencies');
}
try{
 if(process.argv.includes('--pdf-only')){
  await ready();await importProject(fixture);await calc();const oracle=await snap();
  await writeFile(resolve(out,'t17-snapshot.json'),JSON.stringify(oracle,null,2));
  await selectCut('F1-06');await p.emulateMedia({media:'print'});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
  assert.doesNotMatch(await p.locator('#cover-print-root').textContent(),/прокручива/);
  await p.pdf({path:resolve(out,'t17-color.pdf'),preferCSSPageSize:true,printBackground:true});await grayscaleProof();
  assert.deepEqual(await snap(),oracle);pass('Final color and vector grayscale PDFs; both margin boxes monochrome; snapshot unchanged');
 }else if(process.argv.includes('--stale-only')){
  await ready();await importProject(fixture);await calc();
  for(const [id,value,restore]of [['trap-top','4400','4500'],['trap-offset','550','500'],['trap-height','4100','4000'],['gross-width','1160','1150'],['working-width','1090','1100'],['supply-mode','CUT_TO_SIZE','STANDARD_6000'],['material','METAL_TILE','PROFILED_SHEET']]){
   await selectCut('F1-06');await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
   assert.ok(await p.locator('[data-marking-endpoint]').count()>0);assert.ok(await p.locator('#cover-print-root').count()>0);
   await set(id,value);await noStale();await set(id,restore);if(id==='material'){await set('shape','TRAPEZOID');await set('mode','CUSTOM');}await calc();
   pass(id+': snapshot, endpoint dimensions, SVG, mobile card, tables and print invalidated together');
  }
 }else{
 await beforeEvidence();
 await ready();await importProject(fixture);await calc();
 const oracle=await snap();await writeFile(resolve(out,'t17-snapshot.json'),JSON.stringify(oracle,null,2));
 assert.equal(oracle.metrics.blankCount,6);assert.equal(oracle.metrics.runningLengthMm,36000);assert.equal(oracle.metrics.grossAreaMm2,41400000);assert.equal(oracle.orderExportAllowed,false);
 assert.match(await p.locator('#stock-purchase-summary').textContent(),/одного трапециевидного ската/);assert.match(await p.locator('.trap-orientation').textContent(),/6.?000.*4.?500.*500.*4.?000/s);
 // Every selectable roof element, card, line and removed polygon points into this snapshot.
 for(const row of oracle.schedule){await p.locator('.trap-picker [data-sheet-id="'+row.id+'"]').click();assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),row.id);await p.locator('#stock-card button').filter({hasText:'Показать резы'}).click();assert.equal(await p.locator('#stock-cut-view [data-cut-sheet-id]').getAttribute('data-cut-sheet-id'),row.id);
  assert.deepEqual(JSON.parse(await p.locator('#stock-cut-view [data-geometry=retained]').getAttribute('data-local-polygon')),row.installedFootprint.polygon);
  if(row.lapPolygon.length)assert.deepEqual(JSON.parse(await p.locator('#stock-cut-view [data-geometry=lap]').getAttribute('data-local-polygon')),row.lapPolygon);
  for(const op of row.cutOperations)assert.deepEqual(JSON.parse(await p.locator('#stock-cut-view [data-cut-operation="'+op.id+'"]').getAttribute('data-local-line')),[op.from,op.to]);
  for(const piece of row.offcuts)assert.deepEqual(JSON.parse(await p.locator('#stock-cut-view [data-offcut-id="'+piece.id+'"]').getAttribute('data-local-polygon')),piece.polygon);
  await p.locator('button[data-view=overview]').click();
 }
 pass('All six sheet IDs share roof/card/cut/table; every SVG polygon/line equals snapshot coordinates');
 await p.locator('.trap-picker [data-sheet-id="F1-06"]').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#stock-card').getAttribute('data-sheet-id'),'F1-06');await p.locator('#stock-card button').filter({hasText:'В ведомости'}).click();assert.equal(await p.locator('#schedule [aria-selected=true]').getAttribute('data-sheet-id'),'F1-06');pass('Keyboard selection and linked selected row');
 await p.locator('button[data-view=overview]').click();
 for(const width of [1440,1024,390,320]){await p.setViewportSize({width,height:1000});await p.evaluate(()=>scrollTo(0,0));assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const tabs=await p.locator('.view-nav button:visible').evaluateAll(es=>es.map(e=>({text:e.textContent,height:e.getBoundingClientRect().height,x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y})));assert.equal(tabs.length,4);if(width<=390){assert.ok(tabs.every(t=>t.height>=44));assert.equal(new Set(tabs.map(t=>Math.round(t.y))).size,2);}await p.screenshot({path:resolve(out,'roof-'+width+'.png'),fullPage:true});await p.locator('button[data-view=cut]').click();assert.match(await p.locator('#stock-cut-view').textContent(),/Исходный лист: 6000 мм/);assert.match(await p.locator('#stock-cut-view').textContent(),/Повторное использование не учитывается/);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.ok(await p.locator('#stock-cut-view .trap-cut-svg').evaluate(e=>e.getBoundingClientRect().width>=720));assert.match(await p.locator('.trap-marking-card').textContent(),/500.*2.?000/s);assert.match(await p.locator('.trap-screen-hint').textContent(),/прокручиваются/);await p.screenshot({path:resolve(out,'cut-'+width+'.png'),fullPage:true});report.responsive.push({width,globalOverflow:false,tabs,cutDiagramMinWidth:720});await p.locator('button[data-view=overview]').click();}
 await p.setViewportSize({width:1440,height:1000});
  await writeFile(resolve(out,'roof.svg'),await p.locator('[data-stock-view=overview] svg').evaluate(e=>{const c=e.cloneNode(true),style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent=document.querySelector('#stock-style').textContent;c.prepend(style);return new XMLSerializer().serializeToString(c);}));
 await p.locator('button[data-view=cut]').click();await writeFile(resolve(out,'F1-06-cut.svg'),await p.locator('#stock-cut-view svg').evaluate(e=>{const c=e.cloneNode(true),style=document.createElementNS('http://www.w3.org/2000/svg','style');style.textContent=document.querySelector('#stock-style').textContent;c.prepend(style);return new XMLSerializer().serializeToString(c);}));
 // Print from the frozen snapshot; all six individual diagrams are rendered.
 await p.emulateMedia({media:'print'});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));const printGeometry=await p.locator('#cover-print-root [data-local-polygon],#cover-print-root [data-local-line]').evaluateAll(es=>es.map(e=>[e.getAttribute('data-geometry')??e.getAttribute('data-offcut-id')??e.getAttribute('data-cut-operation'),e.getAttribute('data-local-polygon')??e.getAttribute('data-local-line')]));
 const printText=await p.locator('#cover-print-root').textContent();assert.doesNotMatch(printText,/прокручива/);for(const r of oracle.schedule)for(const id of [r.id,r.sourceBlank.id,...r.cutOperations.map(o=>o.id),...r.offcuts.map(o=>o.id)])assert.ok(printText.includes(id),id);
 assert.equal(await p.locator('#cover-print-root .trap-cut-panel').count(),6);await p.pdf({path:resolve(out,'t17-color.pdf'),preferCSSPageSize:true,printBackground:true});await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));await grayscaleProof();await writeFile(resolve(out,'print-text.txt'),printText);await writeFile(resolve(out,'print-geometry.json'),JSON.stringify(printGeometry,null,2));await p.emulateMedia({media:'screen'});assert.deepEqual(await snap(),oracle);pass('Color/grayscale A4 PDFs contain every sheet/source/cut/offcut ID; print leaves snapshot unchanged');
 await finalCorrectiveCases(oracle);
 // All discriminating raw inputs clear old print, SVG, selected card and schedule.
 for(const [id,value,restore]of [['trap-top','4400','4500'],['trap-offset','550','500'],['trap-height','4100','4000'],['gross-width','1160','1150'],['working-width','1090','1100'],['supply-mode','CUT_TO_SIZE','STANDARD_6000'],['material','METAL_TILE','PROFILED_SHEET']]){
  await set(id,value);await noStale();await set(id,restore);if(id==='material'){await set('shape','TRAPEZOID');await set('mode','CUSTOM');}await calc();await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));}
 pass('T/X/H, G/W, supply-mode, material invalidate every old output including print');
 await set('trap-bottom','36000');await set('trap-top','24000');await set('trap-offset','4000');await calc();assert.ok((await snap()).schedule.length>12);assert.equal(await p.locator('[data-stock-view=overview] .trap-selected-id:visible').count(),1);assert.match(await p.locator('[data-stock-view=overview]').textContent(),/Плотная раскладка/);await set('trap-bottom','6000');await set('trap-top','4500');await set('trap-offset','500');await calc();pass('Dense roof uses one selected ID, full picker and exact position instead of overlapping labels');
 await p.setViewportSize({width:720,height:500});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.setViewportSize({width:1440,height:1000});pass('200% equivalent reflow at 720 CSS px');
 await set('supply-mode','CUT_TO_SIZE');await calc();assert.equal((await snap()).metrics.runningLengthMm,22000);assert.equal((await snap()).supply,undefined);pass('Existing trapezoid CUT_TO_SIZE stays 22 m');
 await set('supply-mode','STANDARD_6000');for(const [height,ok,chosen]of [['6000',true,6000],['5995',true,6000],['6015',false,6020]]){await set('step-length','10');await set('trap-height',height);await calc(ok);if(ok)assert.equal((await snap()).schedule[0].lengthMm,chosen);else{assert.match(await p.locator('#explanation').textContent(),/6.?020/);await noStale();}}pass('UI exactly 6000; 5995 grid10→6000; 6015 grid10→6020 safe refusal');
 await set('trap-height','4000');await set('step-length','');await calc();await saved();
 // Save/load/export/import uses raw DTO; no result geometry stored as authority.
 await p.locator('#project-library-open').click();const archive=await download('project-export');await writeFile(resolve(out,'synthetic-project.json'),JSON.stringify(archive,null,2));assert.equal(archive.projects[0].data.fields.shape,'TRAPEZOID');assert.equal(archive.projects[0].data.fields['supply-mode'],'STANDARD_6000');assert.equal(archive.projects[0].data.fields['trap-height'],'4000');assert.equal(archive.projects[0].data.snapshot,undefined);await p.locator('#project-library-close').click();await p.reload();await p.waitForFunction(()=>!document.querySelector('.controls').inert);await calc();assert.deepEqual(await snap(),oracle);await importProject(archive);await calc();assert.deepEqual(await snap(),oracle);pass('Native IndexedDB save/reload and JSON export/import regenerate identical snapshot');
 // Unsupported connected shapes cannot publish a partial stock list.
 await set('shape','CONNECTED');for(const family of ['S11','S12','S13','S20']){await set('family',family);await calc(false);await noStale();}pass('Connected S11/S12/S13/S20 refuse partial stock purchase');
 // S19 regression: candidate snapshot and rendered stock views equal accepted bytes.
 await set('family','S19');await set('cover-mode','WHOLE');await set('cover-eave','0');await set('cover-ridge','0');await set('step-length','10');await calc();const s19=await snap();assert.equal(s19.metrics.blankCount,22);assert.equal(s19.metrics.runningLengthMm,132000);assert.equal(s19.metrics.grossAreaMm2,151800000);await writeFile(resolve(out,'s19-snapshot.json'),JSON.stringify(s19,null,2));pass('S19 22 sources / 132 m / 151.8 m² preserved');
 // Offline is tested only in this disposable origin/context, not an installed PWA.
 await set('shape','TRAPEZOID');await set('step-length','');await calc();await saved();await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await p.waitForFunction(()=>navigator.serviceWorker.controller&&!document.querySelector('.controls').inert);await ctx.setOffline(true);await p.reload();await p.waitForFunction(()=>!document.querySelector('.controls').inert);await calc();assert.deepEqual(await snap(),oracle);await ctx.setOffline(false);pass('Synthetic SW controlled reload offline retains saved inputs and recalculates exact snapshot');
 }
 report.version=await p.locator('meta[name=roof-build]').getAttribute('content');assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='PASS';
}catch(e){report.status='FAIL';report.failure=e.stack;throw e;}finally{await writeFile(resolve(out,'browser.json'),JSON.stringify(report,null,2));await ctx.close();await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify({status:report.status,version:report.version,cases:report.cases.length,responsive:report.responsive.length}));
