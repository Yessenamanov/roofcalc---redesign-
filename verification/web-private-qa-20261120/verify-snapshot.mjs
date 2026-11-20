import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=dirname(fileURLToPath(import.meta.url));
const manifest=JSON.parse(await readFile(resolve(root,'snapshot-manifest.json'),'utf8'));
const files=new Map();
for(const item of manifest.files){const bytes=await readFile(resolve(root,'https-preview',item.file));assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);files.set(item.route,{bytes,file:item.file})}
const server=createServer((req,res)=>{
 const entry=files.get(req.url);if(!entry){res.writeHead(404);res.end();return}
 res.writeHead(200,{'Content-Type':entry.file.endsWith('.html')?'text/html; charset=utf-8':entry.file.endsWith('.css')?'text/css':entry.file.endsWith('.svg')?'image/svg+xml':'text/javascript','Content-Security-Policy':manifest.headers,'Cache-Control':'no-store'});res.end(entry.bytes);
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
try{
 browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
 await page.goto('http://127.0.0.1:'+server.address().port+'/lab/');await page.locator('[data-roof=S20]').click();
 for(const [key,value]of Object.entries({L:12000,W:8000,r:4000,h:3000,c:3000}))await page.locator('#connected-'+key).fill(String(value));
 await page.locator('#mode').selectOption('MP20');await page.locator('#supply-mode').selectOption('STANDARD_6000');await page.locator('#calculate').click();
 assert.deepEqual(await page.evaluate(()=>[physicalSnapshot.metrics.blankCount,physicalSnapshot.metrics.runningLengthMm,physicalSnapshot.metrics.grossAreaMm2,physicalSnapshot.orderExportAllowed]),[30,180000,207000000,false]);
 await page.getByRole('button',{name:'Схема',exact:true}).click();await page.locator('#drawing svg [role=button][data-sheet-id="F1-02"]').first().tap();
 assert.equal(await page.locator('#schedule [aria-selected=true]').getAttribute('data-sheet-id'),'F1-02');
 assert.deepEqual(errors,[]);
 const result={filesVerified:files.size,cspApplied:true,generatedHtmlRunsAsStatic:true,mobileS20:true,synthesizedTouchSelection:true,errors,uploaded:false};
 await writeFile(resolve(root,'snapshot-smoke.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));await context.close();
}finally{await browser?.close();await new Promise(ok=>server.close(ok))}
