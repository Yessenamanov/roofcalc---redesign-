import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from '../../prototype/serve-preview.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE);
const dir=fileURLToPath(new URL('./',import.meta.url)),server=createPreviewServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,report={cases:[],errors:[],external:[],print:[]};let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});report.browser=browser.version();
  for(const [device,viewport]of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
    const ctx=await browser.newContext({viewport,isMobile:device==='mobile',hasTouch:device==='mobile'}),page=await ctx.newPage();
    page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
    await ctx.route('**/*',route=>{if(new URL(route.request().url()).origin!==origin){report.external.push(route.request().url());return route.abort();}return route.continue();});
    await page.goto(origin);await page.waitForFunction(()=>window.physicalSnapshot?.stage==='REQUIRED_COVER_COMPOUND');
    const stale=async()=>{assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);assert.equal(await page.locator('#schedule tr,#drawing svg,#cover-print-root').count(),0);assert.equal(await page.locator('#print-calculation').isDisabled(),true);};
    const compare=async()=>{const r=await page.evaluate(()=>window.physicalSnapshot);assert.ok(r);assert.equal(r.orderExportAllowed,false);
      assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),r.schedule.map(s=>s.id));
      assert.deepEqual((await page.locator('#drawing svg [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId))).sort(),r.schedule.map(s=>s.id).sort());
      assert.equal(await page.locator('#drawing .cutline').count(),r.schedule.reduce((s,x)=>s+x.cuts.length,0));
      assert.equal(await page.locator('#drawing [data-joint-id]').count(),r.joints.length);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.equal(await page.locator('#print-calculation').isDisabled(),false);return r;};
    for(const id of ['S19','S20','S11','S12','S13']){
      await page.locator('#family').selectOption(id);await stale();await page.locator('#cover-eave').fill('100');await page.locator('#cover-endLapMm').fill('200');
      await page.locator('#min-length').evaluate(n=>n.closest('details').open=true);await page.locator('#min-length').fill('500');await page.locator('#max-length').fill('3000');await page.locator('#step-length').fill('10');await page.locator('#calculate').click();
      const r=await compare();assert.ok(r.joints.length);assert.ok(r.schedule.every(s=>s.lengthMm<=3000));
      await page.evaluate(()=>{scrollTo(0,0);document.querySelectorAll('.drawing,.tablewrap').forEach(n=>{n.scrollLeft=0;n.scrollTop=0;});});
      await page.screenshot({path:dir+device+'-'+id+'.png',fullPage:true});
      await page.locator('#drawing').screenshot({path:dir+device+'-'+id+'-drawing.png'});
      report.cases.push({device,id,sheets:r.schedule.length,joints:r.joints.length,coverage:r.validation.coverageProven});
      if(device==='desktop'&&id==='S11'){
        await page.evaluate(async()=>{const m=await import('/prototype/cover-print.mjs');m.renderPrint(window.physicalSnapshot,document.getElementById('drawing'));});
        assert.deepEqual(await page.locator('#cover-print-root .print-schedule tbody tr').evaluateAll(ns=>ns.map(n=>n.cells[0].textContent.split(' / ')[0])),r.schedule.map(s=>s.id));
        await page.emulateMedia({media:'print'});
        const sizes=await page.locator('#cover-print-root .print-page').evaluateAll(ns=>ns.map(n=>({height:n.getBoundingClientRect().height,title:n.querySelector('.print-page-head')?.textContent,warning:!!n.querySelector('.print-warning')})));
        report.print=sizes;await page.pdf({path:dir+'preliminary-S11.pdf',preferCSSPageSize:true,printBackground:true});
        await page.evaluate(async()=>{const m=await import('/prototype/cover-print.mjs');m.renderPrint(window.physicalSnapshot,document.getElementById('drawing'));});
        await page.locator('#cover-print-root .print-page').nth(0).screenshot({path:dir+'print-summary.png'});
        await page.locator('#cover-print-root .print-page').filter({hasText:'Развёртка ската F1'}).screenshot({path:dir+'print-F1.png'});
        await page.emulateMedia({media:'screen'});
        await page.locator('#cover-eave').fill('101');await stale();await page.locator('#cover-eave').fill('100');await page.locator('#calculate').click();await compare();
      }
    }
    await page.locator('#family').selectOption('S19');await page.locator('#cover-mode').selectOption('WHOLE');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#explanation').textContent(),/нет полного покрытия/);
    await page.locator('#cover-mode').selectOption('AUTO');await page.locator('#cover-endLapMm').fill('');await page.locator('#calculate').click();await stale();assert.match(await page.locator('#explanation').textContent(),/положительный торцевой нахлёст/);
    await page.locator('#cover-endLapMm').fill('200');await page.locator('#calculate').click();await compare();
    // Individually incompatible hip ends fail without retaining stale documents.
    await page.locator('#family').selectOption('S11');await page.locator('#cover-fields button[aria-controls="cover-individual"]').click();
    for(const id of ['F1','F2','F3','F4'])await page.locator('#cover-'+id+'-eaveMm').fill('100');
    await page.locator('#calculate').click();await stale();assert.match(await page.locator('#explanation').textContent(),/разные общие 3D/);
    await page.locator('#draft-reset').click();await compare();
    await page.locator('#material').selectOption('METAL_TILE');await stale();
    await page.locator('#metal-maxMm').evaluate(n=>n.closest('details').open=true);await page.locator('#metal-maxMm').fill('3000');await page.locator('#cover-endLapMm').fill('200');await page.locator('#calculate').click();const metal=await compare();assert.ok(metal.joints.length);assert.ok(metal.diagnostics.some(d=>d.code==='METAL_JOINT_GEOMETRY_ONLY'));
    await page.locator('#metal-lowerEndPhaseMm').evaluate(n=>n.closest('details').open=true);await page.locator('#metal-lowerEndPhaseMm').fill('0');await page.locator('#metal-allowLowerTrim').selectOption('NO');await page.locator('#calculate').click();await stale();
    await page.locator('#draft-reset').click();await compare();await page.locator('#material').selectOption('PROFILED_SHEET');await page.locator('#draft-reset').click();
    for(const shape of ['RECTANGLE','TRAPEZOID']){await page.locator('#shape').selectOption(shape);await page.locator('#calculate').click();const r=await page.evaluate(()=>window.physicalSnapshot);assert.ok(r.schedule.length);assert.equal(r.kind,shape==='RECTANGLE'?'RECTANGULAR_DRAFT':'TRAPEZOID_DRAFT');}
    await page.locator('#shape').selectOption('CONNECTED');await page.locator('#calculate').click();await compare();await ctx.setOffline(true);await page.locator('#connected-h').fill('3001');await page.locator('#calculate').click();await compare();await ctx.setOffline(false);
    report.cases.push({device,negativeMaxMissingLapHipMetal:true,legacyRectangleTrapezoid:true,offline:true});await ctx.close();
  }
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);console.log(JSON.stringify({cases:report.cases.length,printSections:report.print.length,maxPrintHeight:Math.max(...report.print.map(p=>p.height)),errors:report.errors,external:report.external}));
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));writeFileSync(dir+'browser-results.json',JSON.stringify(report,null,2));}
