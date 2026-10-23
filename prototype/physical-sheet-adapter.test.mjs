import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {calculatePhysicalPrototype,createPhysicalSession,controlsDefault,PhysicalInputError} from './physical-sheet-adapter.mjs';
import {createPreviewServer} from './serve-preview.mjs';

const controls = patch => ({...controlsDefault,...patch});
const scalar = q => Number(q.a)+Number(q.b)*Math.sqrt(34);

test('S19 adapter calls POC06: independently fixed §43 schedule and metal ledger',()=>{
  const r=calculatePhysicalPrototype(controls()), m=r.validation.metrics;
  assert.equal(r.simulationStatus,'SIMULATED_CANDIDATE_VALID');
  assert.equal(r.status,'DRAFT');assert.equal(r.usage,'TEST_ONLY');assert.equal(r.orderExportAllowed,false);
  assert.equal(m.blankCount,22);assert.equal(r.schedule.filter(s=>s.faceId==='F1'&&s.lengthMm===5000).length,11);
  assert.equal(r.schedule.filter(s=>s.faceId==='F2'&&s.lengthMm===5840).length,11);
  for(const [key,expected] of Object.entries({runningLengthMm:119240,grossAreaMm2:137126000,
    coverAreaMm2:129971422.7381436,retainedAreaMm2:135386898.685566,
    lapAreaMm2:5415475.947423,removedAreaMm2:1739101.314434})) {
    assert.ok(Math.abs(scalar(m[key])-expected)<0.00001,key);
  }
  assert.deepEqual(m.coverAreaMm2,{a:'60000000',b:'12000000'});
  assert.deepEqual(m.removedAreaMm2,{a:'74626000',b:'-12500000'});
  assert.ok(Object.isFrozen(r));assert.ok(Object.isFrozen(r.input.model.vertices.R0));
  assert.equal(r.drawings.flatMap(f=>f.sheets).length,22);
  assert.deepEqual(r.drawings.flatMap(f=>f.sheets.map(s=>s.id)),r.schedule.map(s=>s.id));
});

test('accepted width boundaries use the existing baseline and physical validator',()=>{
  for(const [widthMm,count] of [[1,2],[1100,2],[1150,2],[1151,4],[2200,4],[12000,22],[12151,24],[140800,256]]){
    const r=calculatePhysicalPrototype(controls({widthMm:String(widthMm)}));
    assert.equal(r.simulationStatus,'SIMULATED_CANDIDATE_VALID',JSON.stringify(r.validation.diagnostics));
    assert.equal(r.schedule.length,count);assert.equal(r.orderExportAllowed,false);
    assert.equal(r.input.model.vertices.E2[0],widthMm);assert.deepEqual(r.input.model.vertices.R0,[0,4000,3000]);
    assert.deepEqual(r.input.model.vertices.E3,[0,9000,0]);
  }
});

test('corrupt, noninteger, excessive and expanded input fails closed before calculation',()=>{
  for(const widthMm of ['', ' ', 'abc', '1.5', '1e4', 'Infinity', '-1', '0', '140801', '9999999999',null,NaN,{},true]){
    assert.throws(()=>calculatePhysicalPrototype(controls({widthMm})),PhysicalInputError);
  }
  for(const raw of [null,[],{},controls({profile:'NEW_SKU'}),controls({rule:'NEW'}),controls({fault:'NEW'}),
    controls({rise:3001}),controls({orderExportAllowed:true}),controls({model:{}})]) {
    assert.throws(()=>calculatePhysicalPrototype(raw),PhysicalInputError);
  }
  const accessor=controls();Object.defineProperty(accessor,'widthMm',{get(){throw Error('Getter must not execute');}});
  assert.throws(()=>calculatePhysicalPrototype(accessor),PhysicalInputError);
});

test('edited or failed session never exposes a prior result and does not borrow mutable controls',()=>{
  const s=createPhysicalSession(),first=s.calculate(),raw=controls({widthMm:'12151'});
  s.update(raw);assert.equal(s.result,null);raw.widthMm='0';
  const next=s.calculate();assert.equal(next.schedule.length,24);assert.notEqual(next,first);
  s.update(controls({widthMm:'140801'}));assert.equal(s.result,null);
  assert.throws(()=>s.calculate(),PhysicalInputError);assert.equal(s.result,null);
  s.update(null);assert.throws(()=>s.calculate(),PhysicalInputError);assert.equal(s.result,null);
  assert.equal(first.schedule.length,22);assert.equal(first.input.model.vertices.E1[0],12000);
});

test('original negative controls and unconfirmed real profile never obtain order rights',()=>{
  for(const patch of [{fault:'MISSING'},{fault:'SHIFT'},{fault:'LOCK'},{fault:'CUT'},
    {rule:'NO5840'},{rule:'UNKNOWN_LOCK'},{rule:'NO_TRIM'},{rule:'CONFLICT'},{profile:'REAL'}]){
    const r=calculatePhysicalPrototype(controls(patch));
    assert.notEqual(r.simulationStatus,'SIMULATED_CANDIDATE_VALID');
    assert.ok(r.validation.diagnostics.length);assert.equal(r.orderExportAllowed,false);
    if(patch.profile){assert.equal(r.status,'UNVERIFIED_PROFILE');assert.equal(r.schedule.length,0);assert.equal(r.drawings.length,0);}
  }
});

test('local entry point is the physical UI; only allowlisted modules and read-only HTTP',async()=>{
  const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const page=await fetch(base+'/');assert.equal(page.status,200);assert.match(await page.text(),/physical-sheet-adapter/);
    const adapter=await fetch(base+'/prototype/physical-sheet-adapter.mjs');assert.equal(adapter.status,200);
    assert.match(adapter.headers.get('content-security-policy'),/connect-src 'none'/);
    for(const path of ['/export','/PROJECT_CONTEXT.md','/ROOF_GEOMETRY_ORACLES.json','/prototype/physical-sheet-adapter.test.mjs','/../PROJECT_CONTEXT.md']){
      assert.equal((await fetch(base+path)).status,404,path);
    }
    assert.equal((await fetch(base+'/',{method:'POST',body:'synthetic'})).status,405);
  }finally{await new Promise(resolve=>server.close(resolve));}
});

test('Chrome desktop/mobile: real UI, stale/error safety, offline, zero external requests',{
  skip:process.env.PROTOTYPE_BROWSER!=='1',timeout:60000
},async()=>{
  const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE);
  const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
  const evidence=process.env.PROTOTYPE_EVIDENCE_DIR;
  if(evidence)mkdirSync(evidence,{recursive:true});
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});
    const origin='http://127.0.0.1:'+server.address().port;
    for(const [name,viewport] of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
      const context=await browser.newContext({viewport,isMobile:name==='mobile',hasTouch:name==='mobile'});
      const page=await context.newPage(),errors=[],requests=[],external=[];
      page.on('pageerror',e=>errors.push(e.message));
      await context.route('**/*',route=>{
        const req=route.request();requests.push({url:req.url(),method:req.method()});
        if(new URL(req.url()).origin!==origin){external.push(req.url());return route.abort();}
        return route.continue();
      });
      async function shot(suffix){if(evidence)await page.screenshot({path:evidence+'/'+name+suffix+'.png',fullPage:true});}
      async function empty(){
        assert.equal(await page.locator('#schedule tr').count(),0);
        assert.equal(await page.locator('#drawing svg').count(),0);
        assert.equal(await page.locator('#metrics dd').count(),0);
        assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);
      }
      await page.goto(origin+'/');await page.locator('#reset').click();await page.waitForFunction(()=>window.physicalSnapshot?.simulationStatus==='SIMULATED_CANDIDATE_VALID');
      assert.equal(await page.locator('#schedule tr').count(),22);assert.equal(await page.locator('svg [data-sheet-id]').count(),22);
      assert.equal(await page.locator('.roof-plan polygon').count(),2);
      assert.equal(await page.locator('.cutline').count(),13);assert.equal(await page.locator('.overlap').count(),20);
      const lastRect=await page.locator('[data-sheet-id="F2-11"] .metal').evaluate(n=>
        ['x','y','width','height'].map(k=>Number(n.getAttribute(k))));
      assert.deepEqual(lastRect.slice(0,3),[11000,0,1000]);assert.ok(Math.abs(lastRect[3]-5830.951894845301)<1e-9);
      assert.equal(await page.locator('svg [data-sheet-id="F1-11"] .cutline').getAttribute('x1'),'12000');
      assert.match(await page.locator('#metrics').textContent(),/129,971/);
      assert.equal(await page.evaluate(()=>window.physicalSnapshot.orderExportAllowed),false);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.locator('svg [data-sheet-id="F1-01"]').focus();await page.keyboard.press('Enter');
      assert.equal(await page.locator('tr[data-sheet-id="F1-01"]').getAttribute('aria-selected'),'true');
      await page.evaluate(()=>scrollTo(0,0));await shot('');
      // Every physical row and position comes from the same snapshot used by SVG.
      const rows=await page.locator('#schedule tr').allTextContents();
      assert.match(rows[0],/F1-01/);assert.match(rows[21],/F2-11/);assert.match(rows[21],/11000 \/ 0/);
      assert.deepEqual(await page.locator('#schedule tr').evaluateAll(nodes=>nodes.map(n=>n.dataset.sheetId)),
        await page.evaluate(()=>window.physicalSnapshot.schedule.map(r=>r.id)));
      await page.locator('#width').fill('12151');await empty();assert.match(await page.locator('#status').textContent(),/устарел/);
      await shot('-stale');await page.locator('#width').press('Enter');
      assert.equal(await page.locator('#schedule tr').count(),24);assert.equal(await page.evaluate(()=>window.physicalSnapshot.input.model.vertices.R1[0]),12151);
      for(const width of ['abc','0','1.5','140801','']){
        await page.locator('#width').fill(width);await empty();await page.locator('#calculate').click();await empty();
        assert.match(await page.locator('#status').textContent(),/INVALID/);assert.match(await page.locator('#explanation').textContent(),/мм|миллиметров/);
      }
      await shot('-invalid');await page.locator('#reset').click();
      await page.locator('.test-options summary').click();await page.locator('#fault').selectOption('MISSING');await empty();
      await page.locator('#calculate').click();assert.match(await page.locator('#diagnostics').textContent(),/COVERAGE_GAP/);
      assert.equal(await page.locator('#drawing svg').count(),0);assert.equal(await page.locator('#schedule tr').count(),0);
      await page.locator('#reset').click();await page.locator('#rule').selectOption('UNKNOWN_LOCK');await empty();
      await page.locator('#calculate').click();assert.match(await page.locator('#diagnostics').textContent(),/RULE_UNKNOWN/);
      await page.locator('#mode').selectOption('REAL');await empty();await page.locator('#calculate').click();
      assert.match(await page.locator('#status').textContent(),/UNVERIFIED_PROFILE/);assert.equal(await page.locator('#schedule tr').count(),0);
      assert.equal(await page.locator('#drawing svg').count(),0);assert.equal(await page.evaluate(()=>window.physicalSnapshot.orderExportAllowed),false);
      await shot('-real');await page.locator('#reset').click();await context.setOffline(true);
      await page.locator('#width').fill('1151');await page.locator('#calculate').click();assert.equal(await page.locator('#schedule tr').count(),4);
      await context.setOffline(false);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
      assert.ok(requests.every(r=>['GET','HEAD'].includes(r.method)));
      assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
      assert.equal((await context.cookies()).length,0);
      if(evidence)writeFileSync(evidence+'/'+name+'-network.json',JSON.stringify({requests,external,pageErrors:errors},null,2));
      console.log(name+': S19, resize, stale, corrupt, scope, damaged candidate, rules, real profile, offline PASS; external=0 writes=0 pageerrors=0');
      await context.close();
    }
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
