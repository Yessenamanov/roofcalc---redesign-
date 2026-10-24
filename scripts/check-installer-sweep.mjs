// Deterministic browser state sweep. Uses isolated Chrome contexts and synthetic
// objects only; no real user profile, framework, dependencies or runtime hooks.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {templateDefinitions} from '../poc/multi-slope-preview.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve(process.argv[2]||'verification/installer');await mkdir(out,{recursive:true});
const seeds=[104729,130363,155921],materials=['PROFILED_SHEET','METAL_TILE'];
const report={status:'RUNNING',seeds,actionCount:0,scenarios:[],externalRequests:[],pageErrors:[]};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const server=createServer(async(req,res)=>{
  let path=req.url.split('?')[0].replace(/^\/app\//,'/');if(path==='/')path='/index.html';
  if(!/^\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..')){res.writeHead(404).end();return;}
  try{const body=await readFile(resolve('dist','.'+path));res.setHeader('Content-Type',path.endsWith('.html')?'text/html':/\.(?:mjs|js)$/.test(path)?'text/javascript':path.endsWith('.png')?'image/png':'application/json');res.end(body);}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
report.browser=browser.version();report.build=(await readFile('dist/index.html','utf8')).match(/name="roof-build" content="([^"]+)"/)?.[1]??null;
let current=null,page=null;
function random(seed){let x=seed>>>0;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296;};}
async function act(kind,target,value,fn){
  const entry={index:++report.actionCount,kind,target,...(value===undefined?{}:{value})};current.actions.push(entry);
  await fn();entry.completed=true;
}
async function click(selector){await act('click',selector,undefined,()=>page.locator(selector).click());}
async function closeLibrary(){if(await page.locator('#project-library').evaluate(n=>n.open))await click('#project-library-close');}
async function library(){if(!await page.locator('#project-library').evaluate(n=>n.open))await click('#project-library-open');await page.waitForFunction(()=>document.querySelector('#project-library').open);}
async function stage(name){await closeLibrary();await click('button[data-stage="'+name+'"]');assert.equal(await page.locator('body').getAttribute('data-stage'),name);}
async function set(id,value){
  const target='#'+id;
  await page.locator(target).evaluate(n=>{for(let p=n.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
  const tag=await page.locator(target).evaluate(n=>n.tagName);
  await act(tag==='SELECT'?'select':'fill',target,value,()=>tag==='SELECT'?page.locator(target).selectOption(value):page.locator(target).fill(value));
  assert.equal(await page.locator(target).inputValue(),value);
}
async function ready(){await page.waitForFunction(()=>document.querySelector('#project-save-state')?.textContent!=='Открытие хранилища…'&&!document.querySelector('.controls').inert);}
async function saved(){await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Изменения сохранены',null,{timeout:10000});}
async function raw(){return page.evaluate(async()=>{const s=await(await import('./prototype/project-store.mjs')).openProjectStore();try{return await s.get(await s.getLastId());}finally{s.close();}});}
async function snapshot(){return page.evaluate(()=>window.physicalSnapshot);}
async function calculate(){await click('#calculate');return snapshot();}
function near(a,b,bound,label){assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=bound,label+': '+a+' != '+b+' (bound '+bound+')');}
function polygonArea(p){return Math.abs(p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length];return sum+a[0]*b[1]-a[1]*b[0];},0))/2;}
function spatialArea(model){
  return model.faces.reduce((sum,face)=>{
    const a=model.vertices[face[0]];let area=0;
    for(let i=1;i<face.length-1;i++){
      const b=model.vertices[face[i]].map((x,k)=>x-a[k]),c=model.vertices[face[i+1]].map((x,k)=>x-a[k]);
      area+=Math.hypot(b[1]*c[2]-b[2]*c[1],b[2]*c[0]-b[0]*c[2],b[0]*c[1]-b[1]*c[0])/2;
    }
    return sum+area;
  },0);
}
function verifyNumbers(s,{family,material,params}={}){
  assert.ok(s,'Expected current calculation');assert.equal(s.orderExportAllowed,false);assert.equal(s.status,'DRAFT');
  assert.equal(s.validation.coverageProven,true);assert.equal(s.validation.materialBalanceProven,true);
  if(family)assert.equal(s.calculationInput.roof.template,family);
  if(material)assert.equal(s.material,material);
  if(params)assert.deepEqual(s.calculationInput.roof.params,params);
  const bound=s.validation.numericAreaErrorBoundMm2,rows=s.schedule,m=s.metrics;
  assert.ok(bound>0&&Number.isFinite(bound));assert.ok(rows.length>0);assert.equal(m.blankCount,rows.length);
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  near(spatialArea(s.geometryInput.model),m.roofAreaMm2,bound,'Independent spatial triangle areas');
  near(s.requiredCover.drawings.reduce((sum,d)=>sum+polygonArea(d.coverPolygon),0),m.coverAreaMm2,bound,'Cover polygon areas');
  near(rows.reduce((sum,r)=>sum+r.lengthMm,0),m.runningLengthMm,8*Number.EPSILON*Math.max(1,m.runningLengthMm)*rows.length,'Schedule running length');
  near(rows.reduce((sum,r)=>sum+r.lengthMm*r.widthMm,0),m.grossAreaMm2,bound,'Schedule blank area');
  near(rows.reduce((sum,r)=>sum+polygonArea(r.cut_contour),0),m.retainedAreaMm2,bound,'Independent retained polygon areas');
  near(m.grossAreaMm2,m.retainedAreaMm2+m.removedAreaMm2,bound,'Gross = retained + removed');
  near(m.retainedAreaMm2,m.coverAreaMm2+m.sideLapAreaMm2+m.endLapAreaMm2,bound,'Retained = cover + laps');
  assert.equal(m.jointCount,s.joints.length);
  const byId=new Map(rows.map(r=>[r.id,r]));
  for(const row of rows){assert.ok(row.lengthMm>0&&row.widthMm>0);assert.equal(row.exceedsMax,false);assert.equal(row.lengthRulesPassed,true);}
  for(const joint of s.joints){assert.ok(byId.has(joint.lowerSheetId)&&byId.has(joint.upperSheetId));assert.ok(joint.endLapMm>0);}
  for(const d of s.drawings)for(const sheet of d.sheets){const r=byId.get(sheet.id);assert.ok(r);assert.equal(sheet.lengthMm,r.lengthMm);assert.equal(sheet.faceId,r.faceId);assert.deepEqual(sheet.cut_contour,r.cut_contour);}
  return {snapshotSha256:hash(s),sheets:rows.length,joints:s.joints.length,diagonalCuts:rows.reduce((sum,r)=>sum+r.cuts.filter(c=>c.edge==='DIAGONAL').length,0),metrics:m,numericChecks:true};
}
async function verifyViews(s){
  await stage('result');
  for(const view of ['layout','schedule']){
    await click('button[data-view="'+view+'"]');assert.equal(await page.locator('.results').getAttribute('data-view'),view);
  }
  const ids=s.schedule.map(r=>r.id).sort();
  assert.deepEqual((await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),ids);
  assert.deepEqual((await page.locator('#drawing [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),ids);
  assert.deepEqual(await snapshot(),s,'Views must preserve the calculation snapshot');
}
async function stale(){assert.equal(await snapshot(),null);assert.equal(await page.locator('#print-calculation').isDisabled(),true);assert.equal(await page.locator('#cover-print-root .print-schedule tr').count(),0);}
async function download(button){
  const pending=page.waitForEvent('download');await click('#'+button);const file=await pending;return JSON.parse(await readFile(await file.path(),'utf8'));
}
async function selectObject(id){
  await library();await set('project-list',id);await click('#project-open');
  await page.waitForFunction(id=>document.querySelector('#project-current').dataset.projectId===id&&!document.querySelector('.controls').inert,id);
  await saved();assert.equal((await raw()).id,id);
}
async function begin(seed,name){current={seed,name,actions:[],status:'RUNNING'};report.scenarios.push(current);}
function finish(result){current.result=result;current.status='PASS';}
try{
  for(const [seedIndex,seed]of seeds.entries()){
    const rng=random(seed),ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:true});
    ctx.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==origin)report.externalRequests.push({seed,url:r.url()});});
    ctx.on('page',p=>p.on('pageerror',e=>report.pageErrors.push({seed,error:e.message})));
    page=await ctx.newPage();await page.goto(origin+'/app/');await ready();
    await begin(seed,'synthetic project creation');await library();await click('#project-new');await saved();await set('project-name','Sweep '+seed);await saved();finish({created:(await raw()).id});
    const combinations=templateDefinitions.flatMap(def=>materials.map(material=>({def,material}))).map(value=>({value,sort:rng()})).sort((a,b)=>a.sort-b.sort).map(x=>x.value);
    for(const {def,material}of combinations){
      const family=def.id;await begin(seed,family+' / '+material+' / ±1mm');
      await stage('roof');await set('family',family);for(const [key,value]of Object.entries(def.defaults))await set('connected-'+key,String(value));
      const key=(family==='S11'||family==='S13')&&seedIndex<2?(family==='S13'&&seedIndex===1?'L':'W'):'h';
      const delta=rng()<.5?-1:1,value=String(def.defaults[key]+delta);
      await set('connected-'+key,value);await stage('material');await set('material',material);await set('cover-eave',String(20+Math.floor(rng()*61)));
      const params=Object.fromEntries(Object.entries(def.defaults).map(([k,v])=>[k,k===key?value:String(v)]));
      current.input={family,material,params:structuredClone(params),dimension:key,delta,eave:await page.locator('#cover-eave').inputValue()};
      let s=await calculate(),rejection=null;
      const odd=((family==='S11'||family==='S13')&&Number(params.W)%2)||(family==='S13'&&Number(params.L)%2);
      if(odd){
        await stale();rejection={expected:true,message:await page.locator('#explanation').textContent(),diagnostic:await page.locator('#explanation').getAttribute('data-diagnostic')};
        assert.match(rejection.message,/ограничение .*модели|ограничение .*шаблона/i);assert.match(rejection.message,/без округления/i);
        assert.equal(await page.locator('#connected-'+key).inputValue(),value,'Rejected input must not be rounded');
        await stage('roof');params[key]=String(def.defaults[key]);await set('connected-'+key,params[key]);s=await calculate();
      }
      const numeric=verifyNumbers(s,{family,material,params});await verifyViews(s);
      // A print model exists before mutation: stale input must actually remove it.
      if(seedIndex===0&&family==='S19'&&material==='PROFILED_SHEET'){
        await page.evaluate(async()=>{const {renderPrint}=await import('./prototype/cover-print.mjs');renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
        assert.equal(await page.locator('#cover-print-root .print-schedule tbody tr').count(),s.schedule.length);
      }
      await stage('roof');const h=await page.locator('#connected-h').inputValue();await set('connected-h',String(Number(h)+1));await stale();
      await set('connected-h',h);const repeated=await calculate();assert.deepEqual(repeated,s,'Identical inputs must reproduce the full snapshot');
      finish({...numeric,rejection,viewsAndScheduleChecked:true,stalePrintBlocked:true,repeatedSnapshotEqual:true});
    }
    await begin(seed,'raw JSON round-trip, duplicate, new, reopen');await saved();const original=await raw(),originalSnapshot=await snapshot();
    await library();const archive=await download('project-export');assert.deepEqual(archive.projects[0].data,original.data);
    await act('import','#project-file','valid JSON',()=>page.locator('#project-file').setInputFiles({name:'seed-'+seed+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(archive))}));
    await page.waitForFunction(id=>document.querySelector('#project-current').dataset.projectId!==id&&!document.querySelector('.controls').inert,original.id);await saved();
    const imported=await raw();assert.notEqual(imported.id,original.id);assert.deepEqual(imported.data,original.data);assert.deepEqual(await snapshot(),originalSnapshot);
    await click('#project-copy');await page.waitForFunction(id=>document.querySelector('#project-current').dataset.projectId!==id&&!document.querySelector('.controls').inert,imported.id);await saved();
    const copied=await raw();assert.deepEqual(copied.data,original.data);assert.deepEqual(await snapshot(),originalSnapshot);
    await click('#project-new');await page.waitForFunction(id=>document.querySelector('#project-current').dataset.projectId!==id&&!document.querySelector('.controls').inert,copied.id);await saved();
    assert.notEqual((await raw()).id,copied.id);await selectObject(original.id);assert.deepEqual((await raw()).data,original.data);assert.deepEqual(await snapshot(),originalSnapshot);
    await selectObject(copied.id);assert.deepEqual((await raw()).data,original.data);assert.deepEqual(await snapshot(),originalSnapshot);
    const count=await page.locator('#project-list option').count();
    await act('import','#project-file','invalid JSON',()=>page.locator('#project-file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{')}));
    await page.waitForFunction(()=>!document.querySelector('#project-error').hidden);assert.equal(await page.locator('#project-list option').count(),count);assert.deepEqual((await raw()).data,original.data);
    finish({originalId:original.id,importedId:imported.id,copiedId:copied.id,rawSha256:hash(original.data),snapshotSha256:hash(originalSnapshot),rawRoundTripEqual:true,copyEqual:true,reopenEqual:true,invalidImportRetainedData:true});
    await closeLibrary();await ctx.close();
  }
  assert.deepEqual(report.externalRequests,[]);assert.deepEqual(report.pageErrors,[]);
  for(const def of templateDefinitions)for(const material of materials)assert.ok(report.scenarios.some(c=>c.status==='PASS'&&c.input?.family===def.id&&c.input?.material===material));
  assert.ok(report.actionCount>=300,'Sweep must execute hundreds of verified actions');report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack;if(current)current.status='FAIL';if(page&&!page.isClosed()){report.lastState=await page.evaluate(()=>({status:document.querySelector('#status')?.textContent,explanation:document.querySelector('#explanation')?.textContent,save:document.querySelector('#project-save-state')?.textContent})).catch(()=>null);await page.screenshot({path:resolve(out,'sweep-failure.png'),fullPage:true}).catch(()=>{});}throw error;}
finally{await writeFile(resolve(out,'sweep-results.json'),JSON.stringify(report,null,2)+'\n');await browser.close();await new Promise(r=>server.close(r));console.log(JSON.stringify({status:report.status,seeds,actions:report.actionCount,scenarios:report.scenarios.length,external:report.externalRequests.length,pageErrors:report.pageErrors.length,failure:report.failure}));}
