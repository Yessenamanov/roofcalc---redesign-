import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('C:/Users/ASUS/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=dirname(fileURLToPath(import.meta.url));
const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),results=[];
try{for(const width of [1440,390]){
 const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await context.newPage();
 await page.goto('https://roofcalc-web-test-20261120.pages.dev/lab/',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>document.querySelector('#project-current')&&!document.querySelector('.controls').inert);
 const images=await page.evaluate(async()=>{await Promise.all([...document.images].map(i=>i.decode()));return [...document.images].filter(i=>i.getClientRects().length).map(i=>({src:i.getAttribute('src'),width:i.naturalWidth,complete:i.complete}))});
 assert.ok(images.length>0);assert.ok(images.every(i=>i.complete&&i.width>0));
 await page.screenshot({path:resolve(root,'live-'+width+'.jpg'),type:'jpeg',quality:85});results.push({width,images});await context.close();
}await writeFile(resolve(root,'live-visual.json'),JSON.stringify(results,null,2));console.log('PASS all visible SVG images decoded before final desktop/mobile screenshots')}
finally{await browser.close()}
