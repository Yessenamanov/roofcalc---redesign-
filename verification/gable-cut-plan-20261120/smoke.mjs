import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from '../../prototype/serve-preview.mjs';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const out=fileURLToPath(new URL('./',import.meta.url));
await mkdir(out,{recursive:true});
const server=createPreviewServer();await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});
const origin='http://127.0.0.1:'+server.address().port;
const report={checks:[],errors:[],failedResponses:[]};
let browser;
try{
  browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  report.browser=browser.version();
  for(const width of [1440,390,320]){
    const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'});
    const page=await context.newPage();page.setDefaultTimeout(7000);
    page.on('pageerror',e=>report.errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)report.failedResponses.push({url:r.url(),status:r.status()});});
    await page.goto(origin+'/lab/');
    await page.locator('#gable-cut-plan').click();
    assert.match(page.url(),/\/lab\/gable-6m\.html$/);
    assert.equal(await page.locator('#eave').inputValue(),'');
    assert.ok(await page.locator('#result').isHidden());
    await page.locator('#example').click();
    assert.equal(await page.locator('#conservative').innerText(),'29 листов по 6 м');
    assert.equal(await page.locator('#economic').innerText(),'28 листов по 6 м');
    assert.match(await page.locator('#sources').innerText(),/25.*3.*28.*168/);
    assert.match(await page.locator('#width-cut').innerText(),/400 мм.*300 мм/);
    assert.deepEqual(await page.locator('#upper-cuts li').allTextContents(),[
      'Лист для доборов 1: 11 × 500 мм; резы 33 мм; остаток 467 мм.',
      'Лист для доборов 2: 11 × 500 мм; резы 33 мм; остаток 467 мм.',
      'Лист для доборов 3: 4 × 500 мм; резы 12 мм; остаток 3 988 мм.'
    ]);
    assert.equal(await page.locator('#slope-drawing .strip').count(),13);
    assert.deepEqual(await page.locator('#paired-bar .paired-edge').allTextContents(),['Скат 1: 400 мм','Скат 2: 400 мм']);
    const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,unlabelled:[...document.querySelectorAll('input')].filter(e=>!e.labels.length).map(e=>e.id)}));
    assert.ok(layout.scroll<=layout.width+1,JSON.stringify(layout));assert.deepEqual(layout.unlabelled,[]);
    await page.screenshot({path:out+'example-'+width+'.png',fullPage:true});
    await page.locator('#eave').fill('12600');
    assert.ok(await page.locator('#result').isHidden());assert.ok(await page.locator('#stale').isVisible());
    await page.getByRole('button',{name:'Рассчитать раскрой',exact:true}).click();
    assert.equal(await page.locator('#economic').innerText(),'29 листов по 6 м');
    assert.match(await page.locator('#condition').innerText(),/Экономии.*нет/);
    assert.ok(await page.locator('#paired-drawing').isHidden());
    await page.locator('#slope').fill('11900');
    await page.getByRole('button',{name:'Рассчитать раскрой',exact:true}).click();
    assert.ok((await page.locator('#upper-cuts li').allTextContents()).every(t=>/остаток 0 мм/.test(t)));
    await page.locator('#slope').fill('11999');
    await page.getByRole('button',{name:'Рассчитать раскрой',exact:true}).click();
    assert.ok(await page.locator('#result').isHidden());assert.match(await page.locator('#error').innerText(),/больше одного/);
    report.checks.push(width+'px: main link, 29/28, conditional wording, 25+3 sources, 11+11+4 cuts, diagram, labels/no overflow, stale, no-fit 29, exact-fit zero leftovers, invalid input');
    if(width===1440){
      await page.getByRole('link',{name:'Вернуться в основной калькулятор'}).click();
      await page.waitForFunction(()=>!document.querySelector('.controls').inert);
      await page.getByRole('button',{name:'Проверить на примере',exact:true}).click();
      assert.equal(await page.evaluate(()=>window.physicalSnapshot.metrics.blankCount),22);
      report.checks.push('Existing S19 example remains 22 sheets; clean context only');
    }
    await context.close();
  }
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.failedResponses,[]);
  report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack;process.exitCode=1;}
finally{await browser?.close();await new Promise(done=>server.close(done));await writeFile(out+'smoke.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
