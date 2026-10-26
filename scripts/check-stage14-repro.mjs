// Known presentation defects against the unmodified packaged baseline.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fixed=process.argv.includes('--fixed'),root=resolve('verification/stage14'),app=resolve(root,fixed?'app':'baseline-app');
const server=createServer(async(req,res)=>{let path=req.url==='/'?'index.html':req.url.slice(1);if(!/^[a-zA-Z0-9_./-]+$/.test(path)||path.includes('..'))return res.writeHead(404).end();try{res.setHeader('Content-Type',/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.html')?'text/html':'application/json');res.end(await readFile(resolve(app,path)));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4316,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),p=await browser.newPage({viewport:{width:1440,height:1000}}),findings=[];
try{
 await p.goto('http://127.0.0.1:4316/');await p.waitForFunction(()=>document.querySelector('#project-current')&&!document.querySelector('.controls').inert);
 const set=async(id,v)=>{const n=p.locator('#'+id);await n.evaluate(n=>{for(let e=n.parentElement;e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;});if(await n.evaluate(n=>n.tagName==='SELECT'))await n.selectOption(v);else await n.fill(v);};
 await p.locator('button[data-stage="roof"]').click();await set('shape','CONNECTED');await set('family','S11');
 findings.push({name:'Obsolete parity in current S11 help',defect:/чётн|четн/.test(await p.locator('#connected-help').textContent()),actual:await p.locator('#connected-help').textContent()});
 await p.locator('button[data-stage="material"]').click();await set('max-length','12000');await p.locator('#calculate').click();
 findings.push({name:'Face IDs in face summary',defect:/\bF[1-4]\b/.test(await p.locator('#draft-summary').textContent()),actual:await p.locator('#draft-summary').textContent()});
 findings.push({name:'Face IDs in schedule position (not sheet IDs)',defect:/\bF[1-4]\b/.test((await p.locator('#schedule tr td:nth-child(3)').allTextContents()).join(' ')),actual:await p.locator('#schedule tr td:nth-child(3)').first().textContent()});
 await p.locator('button[data-stage="roof"]').click();await set('shape','RECTANGLE');await p.locator('button[data-stage="material"]').click();await set('mode','MP20');await p.locator('#calculate').click();
 findings.push({name:'Obsolete v3.2 user source',defect:/v3\.2/.test(await p.locator('#profile').textContent()),actual:await p.locator('#profile').textContent()});
 await p.locator('button[data-stage="roof"]').click();await set('shape','CONNECTED');await set('family','S11');await p.locator('button[data-stage="material"]').click();await set('cover-mode','AUTO');await set('cover-endLapMm','200');await set('max-length','3000');await p.locator('#calculate').click();
 const joints=await p.evaluate(()=>window.physicalSnapshot?.diagnostics.filter(d=>/JOINT/.test(d.code)));
 findings.push({name:'Unconfirmed compound joints have prominent restriction',defect:!!joints?.length&&!/опир|стык|соединен/i.test(await p.locator('#critical-warnings').textContent()),diagnostics:joints,visible:await p.locator('#critical-warnings').textContent()});
 await p.screenshot({path:resolve(root,fixed?'repro-green.png':'repro-red.png'),fullPage:true});
 await writeFile(resolve(root,fixed?'repro-green.json':'repro-red.json'),JSON.stringify({expected:fixed?'NO_DEFECTS':'REPRODUCED',findings},null,2)+'\n');
 const expected=[true,false,false,true,true];
 if(findings.some((f,i)=>f.defect!==(fixed?false:expected[i])))throw Error('Unexpected repro verdict: '+JSON.stringify(findings));
 console.log(JSON.stringify({status:fixed?'GREEN':'RED_REPRODUCED',findings:findings.length}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
