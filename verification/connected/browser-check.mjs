// Real installed Chrome, desktop and mobile emulation; no downloads or services.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from '../../prototype/serve-preview.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE);
const output=fileURLToPath(new URL('./',import.meta.url));mkdirSync(output,{recursive:true});
const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,report={browser:'',cases:[],requests:[],external:[],errors:[]};let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});report.browser=browser.version();
  for(const [device,viewport]of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
    const context=await browser.newContext({viewport,isMobile:device==='mobile',hasTouch:device==='mobile'}),page=await context.newPage();
    page.on('pageerror',e=>report.errors.push({device,message:e.message}));
    page.on('console',m=>{if(m.type()==='error')report.errors.push({device,message:m.text()});});
    await context.route('**/*',route=>{const r=route.request();report.requests.push({device,url:r.url(),method:r.method()});
      if(new URL(r.url()).origin!==origin){report.external.push(r.url());return route.abort();}return route.continue();});
    async function stale(){assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);for(const selector of ['#drawing svg','#schedule tr','#metrics dd','#length-groups p'])assert.equal(await page.locator(selector).count(),0,selector);}
    async function compare(id){
      const r=await page.evaluate(()=>window.physicalSnapshot);assert.equal(r.kind,'CONNECTED_ROOF_DRAFT');assert.equal(r.input.template,id);assert.equal(r.orderExportAllowed,false);
      const ids=r.schedule.map(s=>s.id);assert.deepEqual(await page.locator('svg [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),ids);
      assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),ids);
      assert.equal(await page.locator('[data-plan-face]').count(),r.faces.length);assert.equal(await page.locator('[data-edge-id]').count(),r.edges.length);
      assert.equal(await page.locator('.cutline').count(),r.schedule.reduce((s,row)=>s+row.cuts.length,0));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'document overflow');
      const points=await page.locator('svg .metal').evaluateAll(ns=>ns.map(n=>n.getAttribute('points')));
      assert.deepEqual(points,r.drawings.flatMap(f=>f.sheets.map(s=>s.cut_contour.map(([x,y])=>x+','+(f.cover.height-y)).join(' '))));
      assert.equal(await page.locator('#drawing .drawing svg').evaluateAll(nodes=>nodes.every(svg=>{
        const b=svg.viewBox.baseVal;return [...svg.querySelectorAll('.removed,.metal,.blank-outline')].every(n=>{const r=n.getBBox();return r.x>=b.x-.001&&r.y>=b.y-.001&&r.x+r.width<=b.x+b.width+.001&&r.y+r.height<=b.y+b.height+.001;});
      })),true,'sheet geometry clipped by SVG viewBox');
      return r;
    }
    await page.goto(origin);await page.waitForFunction(()=>window.physicalSnapshot?.kind==='CONNECTED_ROOF_DRAFT');
    for(const id of ['S19','S20','S11','S12','S13']){
      await page.locator('#family').selectOption(id);await stale();await page.locator('#calculate').click();const r=await compare(id);
      const face=r.faces.at(-1).faceId,sheet=r.schedule.at(-1).id;
      await page.locator('[data-plan-face="'+face+'"]').focus();await page.keyboard.press('Enter');
      assert.equal(await page.locator('#unwrap-'+face).getAttribute('aria-current'),'true');
      await page.locator('svg [data-sheet-id="'+sheet+'"]').focus();await page.keyboard.press('Enter');
      assert.equal(await page.locator('#schedule tr[data-sheet-id="'+sheet+'"]').getAttribute('aria-selected'),'true');
      const first=r.schedule[0];await page.locator('#schedule tr[data-sheet-id="'+first.id+'"] button').click();
      assert.equal(await page.locator('[data-plan-face="'+first.faceId+'"]').getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('svg [data-sheet-id="'+first.id+'"]').getAttribute('aria-pressed'),'true');
      await page.evaluate(()=>{scrollTo(0,0);document.querySelectorAll('.drawing,.tablewrap').forEach(n=>{n.scrollLeft=0;n.scrollTop=0;});});
      await page.screenshot({path:output+device+'-'+id+'.png',fullPage:true});
      if(id!=='S12')await page.locator('#drawing').screenshot({path:output+device+'-'+id+'-drawing.png'});
      for(const [key,value]of [['L','14000'],['W','10000'],['h','3500']]){
        await page.locator('#connected-'+key).fill(value);await stale();await page.locator('#calculate').click();
        const changed=await compare(id);assert.notEqual(changed.metrics.roofAreaMm2,r.metrics.roofAreaMm2);assert.equal(changed.input.params[key],value);
      }
      if(id==='S12')for(const [key,value]of [['r','4200'],['a','2100'],['c','2600']]){
        await page.locator('#connected-'+key).fill(value);await stale();await page.locator('#calculate').click();await compare(id);
      }
      report.cases.push({device,template:id,passed:true,sheets:r.schedule.length,areaM2:r.metrics.roofAreaMm2/1e6,editedDimensionsChecked:true,linkedIdsAndSelectionChecked:true});
    }
    // Resource/schema errors and geometry that cannot form the requested family.
    await page.locator('#connected-L').fill('1');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#status').textContent(),/UNSUPPORTED/);
    await page.locator('#draft-reset').click();await compare('S19');
    await page.locator('#connected-h').fill('0');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#status').textContent(),/INVALID/);
    await page.locator('#draft-reset').click();
    for(const [key,value]of [['gross-width','1200'],['working-width','1000']]){
      await page.locator('#'+key).fill(value);await stale();await page.locator('#calculate').click();await compare('S19');
    }
    await page.locator('#mode').selectOption('MP20');await stale();await page.locator('#calculate').click();assert.equal((await compare('S19')).factoryStatus,'UNVERIFIED_PROFILE');
    assert.equal(await page.locator('#gross-width').getAttribute('readonly'),'');
    await page.locator('#draft-fields details summary').click();
    await page.locator('#min-length').fill('5001');await stale();await page.locator('#step-length').fill('10');await stale();
    await page.locator('#max-length').fill('5000');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#explanation').textContent(),/больше/);
    await page.locator('#max-length').fill('5500');await page.locator('#calculate').click();const maxResult=await compare('S19');
    assert.equal(maxResult.factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');assert.ok(maxResult.schedule.some(s=>s.exceedsMax));assert.match(await page.locator('#diagnostics').textContent(),/max/);
    await page.locator('#draft-reset').click();await context.setOffline(true);await page.locator('#connected-h').fill('3001');await page.locator('#calculate').click();await compare('S19');
    // Previous modes remain accessible on the same screen and run while offline.
    await page.locator('#shape').selectOption('RECTANGLE');await page.locator('#calculate').click();assert.equal(await page.evaluate(()=>window.physicalSnapshot.kind),'RECTANGULAR_DRAFT');
    await page.locator('#shape').selectOption('TRAPEZOID');await page.locator('#calculate').click();assert.equal(await page.evaluate(()=>window.physicalSnapshot.kind),'TRAPEZOID_DRAFT');
    await page.locator('#reset').click();assert.equal(await page.evaluate(()=>window.physicalSnapshot.simulationStatus),'SIMULATED_CANDIDATE_VALID');
    await page.locator('#mode').selectOption('REAL');await page.locator('#calculate').click();assert.equal(await page.locator('#schedule tr').count(),0);
    await page.locator('#mode').selectOption('CUSTOM');await page.locator('#shape').selectOption('CONNECTED');await page.locator('#calculate').click();await compare('S19');
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal((await context.cookies()).length,0);
    report.cases.push({device,negativeStaleMaxProfileOfflineAndLegacy:true,passed:true});await context.close();
  }
  assert.deepEqual(report.external,[]);assert.deepEqual(report.errors,[]);assert.ok(report.requests.every(r=>r.method==='GET'));
  report.allPassed=true;console.log('Chrome '+report.browser+': '+report.cases.length+' cases PASS, external requests 0, page errors 0.');
}finally{
  writeFileSync(output+'browser-results.json',JSON.stringify(report,null,2)+'\n');
  await browser?.close();await new Promise(resolve=>server.close(resolve));
}
