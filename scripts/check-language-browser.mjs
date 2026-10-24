// Local real-browser language/visual evidence. Not part of the static runtime.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=resolve(process.argv[2]),origin=process.env.STATIC_TEST_ORIGIN||'http://127.0.0.1:4188';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXE||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'}),page=await context.newPage();
const report={browser:browser.version(),origin,cases:[],errors:[],screenshots:[],pageErrors:[],externalRequests:[]};
page.on('pageerror',e=>report.pageErrors.push(e.message));context.on('request',r=>{if(new URL(r.url()).origin!==origin)report.externalRequests.push(r.url());});
const raw=/UNVERIFIED_PROFILE|DRAFT|TEST_ONLY|EXPLICIT_LENGTH_RULES_FAILED|(?:modulePitch|grossWidth|workingWidth|eave|ridge|endLap)Mm|Cannot read|undefined|\bDTO\b|\bJSON\b/;
async function textCheck(label){const text=await page.locator('body').innerText();assert.doesNotMatch(text,raw,label);assert.match(text,/Предварительный расчёт — не проверено для заказа/);return text;}
async function stage(name){await page.locator('button[data-stage="'+name+'"]').click();}
async function fill(id,value){await page.locator('#'+id).evaluate(n=>{for(let p=n.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});await page.locator('#'+id).fill(value);}
async function fresh(family='S19',material='PROFILED_SHEET'){
  await page.goto(origin+'/');await page.waitForFunction(()=>window.physicalSnapshot);
  await stage('roof');await page.locator('#family').selectOption(family);await stage('material');await page.locator('#material').selectOption(material);
}
async function calculate(){await page.locator('#calculate').click();}
async function valid(family,material){
  await fresh(family,material);await fill('cover-endLapMm','200');
  if(material==='METAL_TILE'){
    for(const [id,v]of [['metal-minMm','500'],['metal-maxMm','3000'],['metal-orderLengthStepMm','10'],['metal-orderLengthOriginMm','0']])await fill(id,v);
    for(const id of ['metal-allowLowerTrim','metal-allowUpperTrim']){await page.locator('#'+id).evaluate(n=>n.closest('details').open=true);await page.locator('#'+id).selectOption('YES');}
    await page.locator('#cover-metalJoint').evaluate(n=>n.closest('details').open=true);await page.locator('#cover-metalJoint').selectOption('ALIGNED_MODULE_STARTS');
  }else for(const [id,v]of [['min-length','500'],['max-length','3000'],['step-length','10']])await fill(id,v);
  await calculate();const s=await page.evaluate(()=>window.physicalSnapshot);assert.ok(s,await page.locator('#explanation').textContent());assert.equal(s.orderExportAllowed,false);assert.ok(s.joints.length>0);
  await stage('result');await page.locator('.limitations').evaluate(n=>n.open=true);await textCheck(family+'/'+material);
  const ids=s.schedule.map(r=>r.id).sort(),jointIds=s.joints.map(r=>r.id).sort();
  assert.deepEqual((await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),ids);
  assert.deepEqual((await page.locator('#drawing svg [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),ids);
  assert.deepEqual((await page.locator('#drawing [data-joint-id]').evaluateAll(ns=>ns.map(n=>n.dataset.jointId))).sort(),jointIds);
  const before=JSON.stringify(s);
  await page.evaluate(async()=>{const {renderPrint}=await import('./prototype/cover-print.mjs');renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
  const printText=await page.locator('#cover-print-root').textContent();assert.doesNotMatch(printText,raw);assert.match(printText,/Предварительный расчёт — не проверено для заказа/);
  assert.equal(await page.locator('#cover-print-root .print-schedule tbody tr').count(),ids.length);
  assert.deepEqual((await page.locator('#cover-print-root [data-joint-id]').evaluateAll(ns=>ns.map(n=>n.dataset.jointId))).sort(),jointIds);
  for(const id of ids)assert.ok(printText.includes(id),'Missing printed sheet '+id);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.physicalSnapshot)),before);
  report.cases.push({family,material,sheets:ids.length,joints:jointIds.length,screenSvgPrintIdentity:true,warning:true,rawCodesAbsent:true});
}
async function shot(name,{fullPage=false,at}={}){
  if(at)await page.locator(at).evaluate(n=>n.scrollIntoView({block:'start'}));else await page.evaluate(()=>scrollTo(0,0));
  if(/-(?:roof|material)$/.test(name))await page.locator('.controls').evaluate(n=>n.scrollTop=0);
  const path=resolve(out,name+'.png');await page.screenshot({path,fullPage});report.screenshots.push(path);
  const dimensions=await page.evaluate(()=>({viewport:innerWidth,page:document.documentElement.scrollWidth}));assert.ok(dimensions.page<=dimensions.viewport+1,JSON.stringify({name,...dimensions}));
}
async function failure(name,setup,expected){
  await fresh();await setup();await calculate();assert.equal(await page.evaluate(()=>window.physicalSnapshot),null,name);
  const explanation=await page.locator('#explanation').textContent();assert.match(explanation,expected);await textCheck(name);
  assert.equal(await page.locator('#print-calculation').isDisabled(),true);report.errors.push({name,explanation,printDisabled:true});
}
try{
  if(!process.env.LANGUAGE_SCREENSHOTS_ONLY)for(const material of ['PROFILED_SHEET','METAL_TILE'])for(const family of ['S19','S20','S11','S12','S13'])await valid(family,material);
  // One shared finished S11 calculation is captured in all three viewport sizes.
  await valid('S11','PROFILED_SHEET');await page.locator('.limitations').evaluate(n=>n.open=false);
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:1000});
    await stage('roof');await shot('language-'+width+'-roof');
    await stage('material');await shot('language-'+width+'-material');
    await shot('language-'+width+'-material-overlaps',{at:'#cover-endLapMm'});
    await stage('result');await page.locator('button[data-view="overview"]').click();await shot('language-'+width+'-overview');
    await page.locator('button[data-view="layout"]').click();await shot('language-'+width+'-layout',{at:'.drawing-panel .face:not([hidden])'});
    await page.locator('button[data-view="schedule"]').click();await shot('language-'+width+'-schedule',{at:'.schedule-panel .tablewrap'});
  }
  await page.setViewportSize({width:1440,height:1000});
  if(!process.env.LANGUAGE_SCREENSHOTS_ONLY){
  await failure('missing-dimension',async()=>{await stage('roof');await fill('connected-L','');},/Длина крыши в плане L.*введите/);
  await failure('invalid-dimension',async()=>{await stage('roof');await fill('connected-W','abc');},/Ширина крыши в плане W.*введите/);
  await failure('unsupported-symmetric-plan',async()=>{await stage('roof');await page.locator('#family').selectOption('S11');await fill('connected-W','8001');},/чётные размеры|симметрич/);
  await failure('impossible-whole-length',async()=>{await fill('max-length','100');await page.locator('#cover-mode').selectOption('WHOLE');},/полного покрытия|длин/);
  await failure('incompatible-individual-eaves',async()=>{await stage('roof');await page.locator('#family').selectOption('S11');await stage('material');await page.getByRole('button',{name:'Задать параметры каждого ската',exact:true}).click();await fill('cover-F2-eaveMm','100');},/Общий выпуск по карнизам/);
  await failure('invalid-metal-module',async()=>{await page.locator('#material').selectOption('METAL_TILE');await fill('metal-modulePitchMm','abc');},/Шаг модуля.*целые миллиметры/);
  await failure('metal-module-required-for-split',async()=>{await page.locator('#material').selectOption('METAL_TILE');await fill('metal-modulePitchMm','');await fill('metal-maxMm','3000');await fill('cover-endLapMm','200');await page.locator('#cover-metalJoint').evaluate(n=>n.closest('details').open=true);await page.locator('#cover-metalJoint').selectOption('ALIGNED_MODULE_STARTS');},/шаг модуля/);
  await shot('language-error-metal-module');
  }
  await valid('S11','METAL_TILE');await page.setViewportSize({width:390,height:1000});await stage('material');await shot('language-390-metal-material');
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);
  report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack;await page.screenshot({path:resolve(out,'language-failure.png'),fullPage:true});throw error;}
finally{await writeFile(resolve(out,process.env.LANGUAGE_SCREENSHOTS_ONLY?'language-screenshots-report.json':'language-browser-report.json'),JSON.stringify(report,null,2));await browser.close();console.log(JSON.stringify({status:report.status,cases:report.cases.length,errors:report.errors.length,screenshots:report.screenshots.length,failure:report.failure}));}
