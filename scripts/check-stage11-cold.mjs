// Actual installed Windows Chrome PWA, separate test profile, server off before cold launch.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=resolve(process.argv[2]||'verification/stage11/cold');await mkdir(out,{recursive:true});
const profile=resolve(tmpdir(),'roof-stage11-'+Date.now().toString(36));
const origin='http://127.0.0.1:4198',manifestId=origin+'/app/';
const started=Date.now();const report={profile,manifestId,external:[],network:[],errors:[],cases:[]};
const server=createServer(async(req,res)=>{
 let path=req.url.split('?')[0].replace(/^\/app\//,'/');if(path==='/')path='/index.html';
 if(!/^\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..')){res.writeHead(404);res.end();return;}
 try{const body=await readFile(resolve('dist','.'+path));res.setHeader('Content-Type',path.endsWith('.html')?'text/html':path.endsWith('.mjs')||path.endsWith('.js')?'text/javascript':path.endsWith('.png')?'image/png':'application/json');res.end(body);}catch{res.writeHead(404);res.end();}
});
const exe=process.env.CHROME_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe';let ctx;
async function launch(cold=false){
 const context=await chromium.launchPersistentContext(profile,{headless:false,executablePath:exe,viewport:{width:1440,height:1000},args:['--no-first-run','--no-default-browser-check',...(cold?['--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>']:[])]});
 context.on('page',p=>p.on('pageerror',e=>report.errors.push(e.message)));context.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))report.external.push(r.url());});return context;
}
async function ready(p){await p.waitForFunction(()=>document.querySelector('#project-save-state')?.textContent==='Изменения сохранены');await p.waitForFunction(()=>!document.querySelector('.controls').inert);}
async function stage(p,s){if(await p.locator('#project-library').evaluate(n=>n.open))await p.locator('#project-library-close').click();await p.locator('button[data-stage="'+s+'"]').click();}
async function set(p,id,value){const n=p.locator('#'+id);await n.evaluate(n=>{for(let x=n.parentElement;x;x=x.parentElement)if(x.tagName==='DETAILS')x.open=true;});if(await n.evaluate(n=>n.tagName==='SELECT'))await n.selectOption(value);else await n.fill(value);assert.equal(await n.inputValue(),value);}
async function data(p){return p.evaluate(async()=>{const s=await (await import('./prototype/project-store.mjs')).openProjectStore();try{return await s.get(document.querySelector('#project-current').dataset.projectId);}finally{s.close();}});}
async function installed(context){const session=await context.browser().newBrowserCDPSession();const event=context.waitForEvent('page');await session.send('PWA.launch',{manifestId});const p=await event;await p.waitForURL(manifestId);await ready(p);assert.equal(await p.evaluate(()=>matchMedia('(display-mode: standalone)').matches),true);return p;}
try{
 await new Promise(r=>server.listen(4198,'127.0.0.1',r));ctx=await launch();report.browser=ctx.browser().version();
 const p=ctx.pages()[0];await p.goto(manifestId);await p.waitForFunction(()=>document.querySelector('#offline-state')?.textContent.includes('Готово'));await p.waitForFunction(()=>!document.querySelector('.controls').inert);await p.reload();await p.waitForFunction(()=>navigator.serviceWorker.controller);
 const expected=[];
 for(const [name,family,material]of [['Объект A','S11','PROFILED_SHEET'],['Объект B','S11','METAL_TILE'],['Объект C','S13','PROFILED_SHEET'],['Объект D','S13','METAL_TILE']]){
   if(!await p.locator('#project-library').evaluate(n=>n.open))await p.locator('#project-library-open').click();await p.locator('#project-new').click();await ready(p);await p.locator('#project-name').fill(name);await stage(p,'roof');await set(p,'family',family);await set(p,'connected-L',family==='S13'?'12001':'12000');await set(p,'connected-W','8001');await set(p,'connected-h','3000');if(family==='S11')await set(p,'connected-a','3000');await stage(p,'material');await set(p,'material',material);await set(p,'cover-eave','50');if(family==='S11')await set(p,'cover-ridge','15');
   await p.getByRole('button',{name:'Задать параметры каждого ската',exact:true}).click();await set(p,'cover-F1-eaveMm',await p.locator('#cover-F1-eaveMm').inputValue());
   await ready(p);await p.locator('#calculate').click();const snapshot=await p.evaluate(()=>window.physicalSnapshot);assert.ok(snapshot,await p.locator('#explanation').textContent());expected.push({project:await data(p),snapshot});
 }
 // Same library available at root; both mount points prepare their own offline resources.
 const root=await ctx.newPage();await root.goto(origin+'/');await root.waitForFunction(()=>document.querySelector('#offline-state')?.textContent.includes('Готово'));await ready(root);await root.reload();await root.waitForFunction(()=>navigator.serviceWorker.controller);await ready(root);
 const session=await ctx.browser().newBrowserCDPSession();await session.send('PWA.install',{manifestId,installUrlOrBundleUrl:manifestId});await session.send('PWA.changeAppUserSettings',{manifestId,displayMode:'standalone'});report.osAppState=await session.send('PWA.getOsAppState',{manifestId});
 const app=await installed(ctx);await app.screenshot({path:resolve(out,'projects-windows-installed.png')});
 await ctx.close();ctx=null;await new Promise(r=>server.close(r));
 try{await fetch(manifestId,{signal:AbortSignal.timeout(1200)});throw Error('SERVER_STILL_RUNNING');}catch(e){if(e.message==='SERVER_STILL_RUNNING')throw e;report.serverStopped=true;}
 ctx=await launch(true);await ctx.setOffline(true);ctx.on('response',r=>{if(/^https?:/.test(r.url())&&!r.fromServiceWorker())report.network.push(r.url());});
 const cold=await installed(ctx);report.offline=await cold.evaluate(()=>!navigator.onLine);assert.equal(report.offline,true);
 for(const {project,snapshot}of expected){
   await cold.locator('#project-library-open').click();await cold.locator('#project-list').selectOption(project.id);await cold.locator('#project-open').click();await cold.waitForFunction(id=>document.querySelector('#project-current').dataset.projectId===id&&!document.querySelector('.controls').inert,project.id);await ready(cold);
   assert.deepEqual((await data(cold)).data,project.data);assert.deepEqual(await cold.evaluate(()=>window.physicalSnapshot),snapshot);assert.equal(snapshot.orderExportAllowed,false);
   await cold.locator('#project-library-close').click();await cold.locator('button[data-stage="result"]').click();await cold.screenshot({path:resolve(out,'projects-cold-'+project.name.slice(-1)+'.png')});
   await cold.evaluate(async()=>{const {renderPrint}=await import('./prototype/cover-print.mjs');renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});assert.equal(await cold.locator('#cover-print-root .print-schedule tbody tr').count(),snapshot.schedule.length);
   report.cases.push({name:project.name,family:project.data.fields.family,material:project.data.fields.material,sheets:snapshot.schedule.length,fullRawInputAndSnapshotEqual:true,print:true});
 }
 const coldRoot=await ctx.newPage();await coldRoot.goto(origin+'/');await ready(coldRoot);assert.ok(await coldRoot.evaluate(()=>window.physicalSnapshot));report.rootCold=true;
 assert.deepEqual(report.network,[]);assert.deepEqual(report.external,[]);assert.deepEqual(report.errors,[]);
}finally{await ctx?.close();if(server.listening)await new Promise(r=>server.close(r));await writeFile(resolve(out,'cold-results.json'),JSON.stringify({...report,durationMs:Date.now()-started},null,2)+'\n');}
console.log(JSON.stringify({installed:true,cold:true,root:true,cases:report.cases.length,network:report.network}));
