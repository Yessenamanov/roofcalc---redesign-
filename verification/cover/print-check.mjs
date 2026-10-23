import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const runtime='C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE??runtime);
const dir=fileURLToPath(new URL('./',import.meta.url));
const browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE??'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4174/');
  await page.waitForFunction(()=>window.physicalSnapshot?.stage==='REQUIRED_COVER_COMPOUND');
  await page.locator('#family').selectOption('S11');
  await page.locator('#cover-eave').fill('100');await page.locator('#cover-endLapMm').fill('200');
  await page.locator('#min-length').evaluate(n=>n.closest('details').open=true);
  await page.locator('#min-length').fill('500');await page.locator('#max-length').fill('3000');await page.locator('#step-length').fill('10');await page.locator('#calculate').click();
  const expected=await page.evaluate(()=>({sheets:window.physicalSnapshot.schedule.map(s=>s.id),joints:window.physicalSnapshot.joints.map(j=>j.id)}));
  await page.emulateMedia({media:'print'});
  await page.evaluate(async()=>{const m=await import('/prototype/cover-print.mjs');m.renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
  assert.deepEqual(await page.locator('#cover-print-root .print-schedule tbody tr').evaluateAll(ns=>ns.map(n=>n.cells[0].textContent.split(' / ')[0])),expected.sheets);
  const sections=await page.locator('#cover-print-root .print-page').evaluateAll(ns=>ns.map(n=>({heightMm:n.getBoundingClientRect().height*25.4/96,widthMm:n.getBoundingClientRect().width*25.4/96,title:n.querySelector('.print-page-head')?.textContent,warning:n.querySelector('.print-warning')?.getBoundingClientRect().height>0})));
  assert.ok(sections.every(s=>s.heightMm<=180),JSON.stringify(sections.filter(s=>s.heightMm>180)));
  assert.ok(sections.every(s=>Math.abs(s.widthMm-273)<0.02&&s.warning));
  await page.pdf({path:dir+'preliminary-S11.pdf',preferCSSPageSize:true,printBackground:true});
  // The print lifecycle clears the print DOM after PDF generation.
  await page.evaluate(async()=>{const m=await import('/prototype/cover-print.mjs');m.renderPrint(window.physicalSnapshot,document.querySelector('#drawing'));});
  await page.locator('#cover-print-root .print-page').nth(0).screenshot({path:dir+'print-summary.png'});
  await page.locator('#cover-print-root .print-page').filter({hasText:'Развёртка ската F1'}).screenshot({path:dir+'print-F1.png'});
  const pdf=JSON.parse(execFileSync(process.env.GABLE_PYTHON_EXE??'C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe',['-c',
    `from pypdf import PdfReader
import json,sys
expected=json.load(sys.stdin)
pages=PdfReader(sys.argv[1]).pages
texts=[page.extract_text() or '' for page in pages]
joined='\\n'.join(texts)
print(json.dumps({'physicalPages':len(pages),'pagesMissingWarning':[i+1 for i,t in enumerate(texts) if 'ПРЕДВАРИТЕЛЬНЫЙ РАСЧЁТ' not in t or 'НЕ ПРОВЕРЕНО ДЛЯ ЗАКАЗА' not in t],'missingSheets':[x for x in expected['sheets'] if x not in joined],'missingJoints':[x for x in expected['joints'] if x not in joined]}))`,dir+'preliminary-S11.pdf'],{input:JSON.stringify(expected),encoding:'utf8'}));
  const report={sections,expected,errors,pdf};writeFileSync(dir+'print-results.json',JSON.stringify(report,null,2));
  assert.equal(pdf.physicalPages,sections.length);assert.deepEqual(pdf.pagesMissingWarning,[]);assert.deepEqual(pdf.missingSheets,[]);assert.deepEqual(pdf.missingJoints,[]);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({sections:sections.length,maxHeightMm:Math.max(...sections.map(s=>s.heightMm)),sheets:expected.sheets.length,joints:expected.joints.length,pdf}));
}finally{await browser.close();}
