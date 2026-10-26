// Genuine full Chrome process restart, synthetic profile, HTTP process stopped.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage15-1'),app=resolve(out,'app'),origin='http://127.0.0.1:4333',profile=resolve(tmpdir(),'roof-stage15-cold-'+Date.now().toString(36)),report={status:'RUNNING',errors:[]};
const server=createServer(async(req,res)=>{let path=req.url;if(path==='/app/')path='/app/index.html';if(!/^\/app\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();try{res.setHeader('Content-Type',path.endsWith('.html')?'text/html':/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.png')?'image/png':'application/json');res.end(await readFile(resolve(app,path.slice(5))));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4333,'127.0.0.1',r));let ctx,closed=false;
const launch=()=>chromium.launchPersistentContext(profile,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',viewport:{width:390,height:844}});
const ready=p=>p.waitForFunction(()=>document.querySelector('#project-save-state')&&!document.querySelector('.controls').inert);
const record=p=>p.evaluate(async()=>{const s=await(await import('./prototype/project-store.mjs')).openProjectStore();try{return await s.get(await s.getLastId());}finally{s.close();}});
try{
 ctx=await launch();let p=ctx.pages()[0];p.on('pageerror',e=>report.errors.push(e.message));await p.goto(origin+'/app/');await ready(p);await p.locator('#project-library-open').click();await p.locator('#project-file').setInputFiles(resolve(out,'stock-project.json'));await p.waitForFunction(()=>window.physicalSnapshot?.supply);await ready(p);await p.locator('#project-library-close').click();const before=await p.evaluate(()=>window.physicalSnapshot),raw=await record(p);
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await p.waitForFunction(()=>navigator.serviceWorker.controller);await ctx.close();ctx=null;await new Promise(r=>server.close(r));closed=true;
 ctx=await launch();await ctx.setOffline(true);p=ctx.pages()[0];p.on('pageerror',e=>report.errors.push(e.message));await p.goto(origin+'/app/');await ready(p);assert.deepEqual(await record(p),raw);assert.deepEqual(await p.evaluate(()=>window.physicalSnapshot),before);await p.locator('button[data-stage=material]').click();await p.locator('#calculate').click();assert.deepEqual(await p.evaluate(()=>window.physicalSnapshot),before);
 assert.equal(await p.locator('meta[name="roof-build"]').getAttribute('content'),JSON.parse(await readFile(resolve(out,'build.json'),'utf8')).version);await p.screenshot({path:resolve(out,'cold-process-offline.png'),fullPage:true});assert.deepEqual(report.errors,[]);
 Object.assign(report,{status:'PASS',fullProcessRestart:true,httpProcessStopped:true,offline:true,rawRecordEqual:true,snapshotEqual:true,profileSynthetic:true,version:await p.locator('meta[name="roof-build"]').getAttribute('content')});
}catch(e){report.status='FAIL';report.failure=e.stack;throw e;}
finally{if(ctx)await ctx.close();if(!closed)await new Promise(r=>server.close(r));await writeFile(resolve(out,'cold.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify(report));
