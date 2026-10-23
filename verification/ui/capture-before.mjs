import {createRequire} from 'node:module';
import {writeFileSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from '../../prototype/serve-preview.mjs';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const server=createPreviewServer(),handler=server.listeners('request')[0];server.removeAllListeners('request');
server.on('request',(req,res)=>{
 const file=req.url==='/'||req.url==='/prototype/physical-sheet-sim.html'?'physical-sheet-sim.html':req.url==='/prototype/cover-print.mjs'?'cover-print.mjs':null;
 if(file){res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');res.end(readFileSync(new URL('./baseline/'+file,import.meta.url)));}else handler(req,res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.physicalSnapshot);
 await page.locator('#family').selectOption('S11');await page.locator('#cover-eave').fill('100');await page.locator('#cover-endLapMm').fill('200');
 await page.locator('#min-length').evaluate(n=>n.closest('details').open=true);
 for(const [id,v]of [['min-length','500'],['max-length','3000'],['step-length','10']])await page.locator('#'+id).fill(v);
 await page.locator('#calculate').click();
 const snapshot=await page.evaluate(()=>window.physicalSnapshot);writeFileSync(new URL('./S11-before.json',import.meta.url),JSON.stringify(snapshot));
 if(snapshot.schedule.length!==62||snapshot.joints.length!==24)throw Error('Wrong baseline');
 await page.screenshot({path:fileURLToPath(new URL('./before-desktop.png',import.meta.url)),fullPage:true});
 await page.emulateMedia({media:'print'});await page.evaluate(async()=>{(await import('/prototype/cover-print.mjs')).renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
 await page.pdf({path:fileURLToPath(new URL('./S11-before.pdf',import.meta.url)),preferCSSPageSize:true,printBackground:true});
 console.log(JSON.stringify({sheets:snapshot.schedule.length,joints:snapshot.joints.length}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
