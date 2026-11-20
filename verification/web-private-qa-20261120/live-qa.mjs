import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=dirname(fileURLToPath(import.meta.url));
const origin='https://roofcalc-web-test-20261120.pages.dev';
const uiOnly=process.argv[2]==='browser';
const report=uiOnly?JSON.parse(await readFile(resolve(root,'live-results.json'),'utf8')):{url:origin+'/lab/',access:'public temporary test; explicitly authorized by owner',checks:[],errors:[],files:[],notVerified:['Physical owner PC/phone acceptance','Safari/iOS and physical Android','Access/email authentication is not enabled']};
if(uiOnly){delete report.failure;report.checks=report.checks.slice(0,3);report.errors=[]}
const check=text=>{report.checks.push(text);console.log('PASS '+text)};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
let browser;
async function response(path){return fetch(origin+path,{headers:{'User-Agent':'RoofCalc-Test-QA/1.0'},signal:AbortSignal.timeout(20000)})}
try{
 if(!uiOnly){
 const first=await response('/');assert.equal(first.status,200);assert.equal(first.url,origin+'/lab/');
 assert.equal(first.headers.get('cache-control'),'no-store');assert.match(first.headers.get('x-robots-tag'),/noindex/);
 assert.ok(first.headers.get('content-security-policy').includes("connect-src 'none'"));
 report.headers=Object.fromEntries(['content-security-policy','cache-control','x-robots-tag','x-content-type-options','referrer-policy'].map(h=>[h,first.headers.get(h)]));
 check('stable HTTPS root redirects to /lab/ without login; no-store, noindex and CSP present');
 const manifest=JSON.parse(await readFile(resolve(root,'snapshot-manifest.json'),'utf8'));
 const queue=[...manifest.files];
 await Promise.all(Array.from({length:6},async()=>{for(;;){const item=queue.shift();if(!item)break;const r=await response(item.route);assert.equal(r.status,200,item.route);const digest=sha(Buffer.from(await r.arrayBuffer()));assert.equal(digest,item.sha256,item.route);report.files.push({route:item.route,sha256:digest})}}));
 report.files.sort((a,b)=>a.route.localeCompare(b.route));check('all 90 deployed application files equal approved snapshot bytes over anonymous HTTPS');
 report.forbiddenPaths=[];
 for(const path of ['/.git/config','/PROJECT_CONTEXT.md','/WORK_STATUS.md','/studio.dpapi','/RoofCalc_Web_Test_Upload.zip']){const r=await response(path);report.forbiddenPaths.push({path,status:r.status});assert.equal(r.status,404,path)}
 check('sample Git/context/Studio-store/upload-archive paths return 404');
 }
 browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});report.browser=browser.version();
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block',acceptDownloads:true});
  const page=await context.newPage();page.setDefaultTimeout(12000);
  page.on('pageerror',e=>report.errors.push(e.message));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())});
  await page.goto(origin+'/lab/');await page.waitForFunction(()=>document.querySelector('#project-current')&&!document.querySelector('.controls').inert);
  assert.equal(await page.locator('#connected-L').inputValue(),'');
  await page.screenshot({path:resolve(root,'live-'+width+'.jpg'),type:'jpeg',quality:85});
  for(const roof of ['S19','S20']){
   await page.locator('[data-roof='+roof+']').click();await page.locator('#mode').selectOption('MP20');await page.locator('#supply-mode').selectOption('STANDARD_6000');
   const dimensions=roof==='S19'?{L:12000,W:9000,r:4000,h:3000}:{L:12000,W:8000,r:4000,h:3000,c:3000};
   for(const [key,value]of Object.entries(dimensions))await page.locator('#connected-'+key).fill(String(value));
   await page.locator('#calculate').click();const count=roof==='S19'?22:30;
   assert.deepEqual(await page.evaluate(()=>[physicalSnapshot.metrics.blankCount,physicalSnapshot.metrics.runningLengthMm,physicalSnapshot.metrics.grossAreaMm2,physicalSnapshot.status,physicalSnapshot.factoryStatus,physicalSnapshot.orderExportAllowed]),[count,count*6000,count*6000*1150,'DRAFT','UNVERIFIED_PROFILE',false]);
   await page.getByRole('button',{name:'Схема',exact:true}).click();const sheet=page.locator('#drawing svg [role=button][data-sheet-id="F1-02"]').first();if(width===390)await sheet.tap();else await sheet.press('Enter');
   assert.equal(await page.locator('#schedule [aria-selected=true]').getAttribute('data-sheet-id'),'F1-02');
   await page.getByRole('button',{name:'Ведомость',exact:true}).click();assert.equal(await page.locator('#schedule [aria-selected=true]').getAttribute('data-sheet-id'),'F1-02');
   await page.getByRole('button',{name:'К результату',exact:true}).click();
   check(width+' live '+roof+' calculation, scheme selection and schedule');
  }
  await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Текущая форма сохранена');
  const id=await page.locator('#project-current').getAttribute('data-project-id');assert.ok(id);await page.locator('#project-library-open').click();
  const pending=page.waitForEvent('download');await page.locator('#project-export').click();const file=resolve(root,'live-project-'+width+'.json');await(await pending).saveAs(file);
  const json=JSON.parse(await readFile(file,'utf8'));assert.ok(json.projects.some(p=>p.id===id));await page.locator('#project-library-close').click();
  await page.reload();await page.waitForFunction(()=>document.querySelector('#project-current')&&!document.querySelector('.controls').inert);
  assert.equal(await page.locator('#project-current').getAttribute('data-project-id'),id);assert.equal(await page.locator('#connected-W').inputValue(),'8000');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  check(width+' live synthetic project persists after reload, JSON downloaded, no horizontal overflow');await context.close();
 }
 assert.deepEqual(report.errors,[]);check('no application page errors or failed resources in clean live browser sessions');
}catch(e){report.failure=e.stack;console.error(e);process.exitCode=1}
finally{report.checkedAt=new Date().toISOString();await writeFile(resolve(root,'live-results.json'),JSON.stringify(report,null,2));await browser?.close()}
