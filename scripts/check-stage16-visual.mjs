// Bounded final visual/state inspection. Source edits require a new build.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'),out=resolve('verification/stage16'),origin='http://127.0.0.1:4353';
const server=createServer(async(req,res)=>{const match=req.url.split('?')[0].match(/^\/(before|after)\/(.*)$/);if(!match||match[2].includes('..'))return res.writeHead(404).end();const rel=match[2]||'index.html';try{res.setHeader('Content-Type',/\.(mjs|js)$/.test(rel)?'text/javascript':rel.endsWith('.html')?'text/html':rel.endsWith('.png')?'image/png':'application/json');res.end(await readFile(resolve(match[1]==='before'?'verification/stage15-1-corrective/app':out+'/app',rel)));}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(4353,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),report={status:'RUNNING',contrast:[],layouts:[],errors:[]};
const linear=n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;},lum=a=>.2126*linear(a[0])+.7152*linear(a[1])+.0722*linear(a[2]);
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
try{
 for(const version of ['before','after']){
  const ctx=await browser.newContext({viewport:{width:1440,height:1000}}),p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(origin+'/'+version+'/');await p.waitForFunction(()=>!document.querySelector('.controls').inert);await p.locator('#project-library-open').click();await p.locator('#project-file').setInputFiles(resolve(out,'test-project.json'));await p.waitForFunction(()=>!document.querySelector('.controls').inert);await p.locator('#project-library-close').click();await p.locator('button[data-stage=result]').click();assert.deepEqual(await p.evaluate(()=>window.physicalSnapshot),JSON.parse(await readFile(resolve(out,'before.json'),'utf8')).snapshot);await p.locator('[data-stock-view=overview] [data-sheet-id="F2-11"]').click();
  for(const width of [1440,390,320]){await p.setViewportSize({width,height:1000});await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:resolve(out,version+'-'+width+'.png'),fullPage:true});if(version==='after'){assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));for(const stage of ['roof','material']){await p.locator('button[data-stage='+stage+']').click();await p.screenshot({path:resolve(out,'after-'+stage+'-'+width+'.png'),fullPage:true});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}await p.locator('button[data-stage=result]').click();}}
  if(version==='after'){
   await p.setViewportSize({width:1440,height:1000});
   async function measure(name,selector,pseudo=null){const e=p.locator(selector).first();const colors=await e.evaluate((e,pseudo)=>{const rgb=c=>(c.match(/[\d.]+/g)||[]).map(Number),style=getComputedStyle(e,pseudo);let bg=style.backgroundColor,n=e;while((rgb(bg)[3]??1)===0&&n.parentElement){n=n.parentElement;bg=getComputedStyle(n).backgroundColor;}return{fg:rgb(style.color),bg:rgb(bg),font:style.fontSize};},pseudo);const ratio=contrast(colors.fg,colors.bg);report.contrast.push({name,...colors,ratio});}
   await measure('body','body');await measure('hint','.result-heading .hint');await measure('selected tab','.view-nav [aria-pressed=true]');await measure('unselected tab','.view-nav [aria-pressed=false]');await measure('metric label','#metrics dt');assert.equal(await p.locator('#stock-card .stock-retained').evaluate(e=>getComputedStyle(e).fontSize),'16px');assert.equal(await p.locator('#stock-card .stock-steps li').first().evaluate(e=>getComputedStyle(e).fontSize),'16px');await measure('edit link','#result-edit-roof');await measure('selected sheet text','[data-stock-view=overview] [aria-pressed=true] text');
   await p.locator('button[data-view=schedule]').click();await measure('search placeholder','#sheet-search','::placeholder');await p.locator('#result-edit-material').click();await p.locator('#step-length').evaluate(e=>e.closest('details').open=true);await p.locator('#step-length').fill('11');await measure('disabled print','#print-calculation');await measure('primary action','#calculate');await measure('input label','label[for=step-length]');
   // Keyboard input invokes the same calculation and predictable result focus.
   await p.locator('#step-length').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('body').getAttribute('data-stage'),'result');assert.equal(await p.locator('#result-title').evaluate(e=>document.activeElement===e),true);
   report.layouts.push({inputEnterCalculates:true,keyboardFocusResult:true});
  }await ctx.close();
 }
 assert.deepEqual(report.errors,[]);report.status=report.contrast.every(r=>r.ratio>=4.5)?'PASS':'CONTRAST_DEFECT';
}finally{await writeFile(resolve(out,'visual.json'),JSON.stringify(report,null,2));await browser.close();await new Promise(r=>server.close(r));}
console.log(JSON.stringify(report));
