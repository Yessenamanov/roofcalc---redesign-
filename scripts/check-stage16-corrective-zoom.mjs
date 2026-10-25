// Native 200% Chrome zoom: inspect every text fragment and hit target, not only overflow.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=resolve('verification/stage16-main-corrective'),app=resolve(process.argv[2]||'verification/stage16/app'),phase=process.argv[3]||'before',origin='http://127.0.0.1:4360';
const server=createServer(async(req,res)=>{let path=req.url.split('?')[0];if(path==='/app/')path='/app/index.html';if(!/^\/app\/[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();try{res.setHeader('Content-Type',/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.html')?'text/html':path.endsWith('.png')?'image/png':'application/json');res.end(await readFile(resolve(app,path.slice(5))));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4360,'127.0.0.1',r));
const profile=await mkdtemp(resolve(tmpdir(),'roof-stage16-corrective-zoom-'));await mkdir(resolve(profile,'Default'));await writeFile(resolve(profile,'Default/Preferences'),JSON.stringify({partition:{default_zoom_level:{x:Math.log(2)/Math.log(1.2)}}}));
const ctx=await chromium.launchPersistentContext(profile,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',viewport:null,args:['--window-size=1440,1000']});const p=await ctx.newPage();
const report={status:'RUNNING',phase,checks:[],errors:[]};p.on('pageerror',e=>report.errors.push(e.message));
async function inspect(label,selector){
 const result=await p.locator(selector).evaluateAll(es=>es.filter(e=>e.getClientRects().length&&!e.hidden).map(e=>{
  const box=r=>({x:r.x,y:r.y,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height});const rect=e.getBoundingClientRect(),walk=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),fragments=[];let n;
  while(n=walk.nextNode()){if(!n.textContent.trim())continue;const range=document.createRange();range.selectNodeContents(n);for(const r of range.getClientRects()){if(r.width&&r.height)fragments.push({text:n.textContent,rect:box(r)});}}
  const clips=[];for(let a=e;a;a=a.parentElement){const s=getComputedStyle(a);if(/hidden|clip|auto|scroll/.test(s.overflowX+s.overflowY)){const r=a.getBoundingClientRect();clips.push({tag:a.tagName,cls:a.className,overflowX:s.overflowX,overflowY:s.overflowY,rect:box(r)});}}
  const right=innerWidth,left=0;const clipped=fragments.filter(f=>f.rect.left<left-.5||f.rect.right>right+.5||clips.some(c=>c.overflowX!=='visible'&&(f.rect.left<c.rect.left-.5||f.rect.right>c.rect.right+.5)));
  const style=getComputedStyle(e);return{text:e.textContent.trim(),rect:box(rect),fragments,clips,clipped,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,font:style.fontSize,whiteSpace:style.whiteSpace};
 }));report.checks.push({label,result});return result;
}
try{
 await p.goto(origin+'/app/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);await p.locator('#project-library-open').click();await p.locator('#project-file').setInputFiles(resolve('verification/stage16/test-project.json'));await p.waitForFunction(()=>!document.querySelector('.controls').inert);await p.locator('#project-library-close').click();await p.locator('button[data-stage=result]').click();await p.evaluate(()=>scrollTo(0,0));
 report.viewport=await p.evaluate(()=>({innerWidth,outerWidth,dpr:devicePixelRatio,scrollWidth:document.documentElement.scrollWidth,visual:{width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale}}));assert.equal(report.viewport.dpr,2);
 await inspect('warning','.banner');await inspect('steps','.stage-nav button');await inspect('header','.app-header button,.app-header h1,.project-current');await inspect('views','.view-nav button,.edit-links button');
 const cdp=await ctx.newCDPSession(p);report.cdp=await cdp.send('Page.getLayoutMetrics');await p.screenshot({path:resolve(out,phase+'-zoom-200-playwright.png'),fullPage:true});
 // CDP without a CSS clip captures the entire physical viewport at native browser zoom.
 const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});await writeFile(resolve(out,phase+'-zoom-200-viewport.png'),Buffer.from(shot.data,'base64'));
 const interactive=await p.locator('.stage-nav button,.view-nav button,#project-library-open,#print-calculation').evaluateAll(es=>es.filter(e=>e.getClientRects().length&&!e.hidden).map(e=>{const r=e.getBoundingClientRect();return{text:e.textContent.trim(),withinWidth:r.left>=0&&r.right<=innerWidth+.5,w:r.width,h:r.height};}));report.interactive=interactive;
 report.hitTargets=[];for(const control of await p.locator('.view-nav button,.edit-links button,#project-library-open,#print-calculation').all()){if(!await control.isVisible())continue;await control.scrollIntoViewIfNeeded();const hit=await control.evaluate(e=>{const r=e.getBoundingClientRect(),target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{text:e.textContent.trim(),visible:r.left>=0&&r.right<=innerWidth+.5&&r.top>=0&&r.bottom<=innerHeight+.5,receivesPointer:!!target&&(e===target||e.contains(target))};});report.hitTargets.push(hit);assert.ok(hit.visible&&hit.receivesPointer,JSON.stringify(hit));}
 await p.locator('.view-nav').scrollIntoViewIfNeeded();const controlsShot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});await writeFile(resolve(out,phase+'-zoom-200-controls.png'),Buffer.from(controlsShot.data,'base64'));
 for(const stage of ['roof','material']){await p.locator('button[data-stage='+stage+']').click();await p.evaluate(()=>scrollTo(0,0));await inspect(stage+' inputs','.controls h2,.controls .action button');}report.clipping=report.checks.flatMap(c=>c.result).filter(r=>r.clipped.length);report.status=report.clipping.length?'CLIPPING_REPRODUCED':'NO_DOM_CLIPPING';if(phase==='after'){assert.equal(report.status,'NO_DOM_CLIPPING');assert.ok(interactive.every(e=>e.withinWidth));}assert.deepEqual(report.errors,[]);
}finally{await writeFile(resolve(out,phase+'-zoom.json'),JSON.stringify(report,null,2));await ctx.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify({status:report.status,viewport:report.viewport,clipped:report.clipping?.map(x=>x.text),interactive:report.interactive}));
