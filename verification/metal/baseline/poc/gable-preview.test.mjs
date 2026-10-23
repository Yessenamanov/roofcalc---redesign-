import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { request } from 'node:http';
import { createPreviewServer } from '../prototype/serve-preview.mjs';
import { calculateGablePreview, VIRTUAL_PROFILE, s19Input } from './gable-preview.mjs';

const copy = x => x&&typeof x==='object' ? Object.assign(Array.isArray(x)?[]:Object.create(Object.getPrototypeOf(x)),Object.fromEntries(Object.entries(x).map(([k,v])=>[k,copy(v)]))) : x;
const near = (a,b) => assert.ok(Math.abs(a-b) <= 1e-11*Math.max(1,Math.abs(b)), `${a} != ${b}`);
const bound = (valueMm, delta=5, source='Синтетический тест, не обмер') => ({
  valueMm, source, bound: { minMm:valueMm-delta, maxMm:valueMm+delta, status:'DECLARED_HARD_BOUND', source }
});
const bounded = (L=12000) => ({ dimensions: { L:bound(L), a:bound(5000), b:bound(Math.sqrt(34000000)) } });
function check(input) {
  const before=copy(input), r=calculateGablePreview(input);
  assert.deepEqual(input,before);
  assert.equal(r.orderExportAllowed,false);
  assert.ok(['DRAFT','INVALID'].includes(r.status));
  assert.equal(r.usage,'TEST_ONLY');
  assert.ok(Object.isFrozen(r));
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
  const walk=x=>{if(typeof x==='number') assert.ok(Number.isFinite(x)); if(x&&typeof x==='object') { assert.ok(Object.isFrozen(x)); Object.values(x).forEach(walk); }};
  walk(r); return r;
}

test('S19 through the accepted core; virtual arithmetic and last width',()=>{
  const r=check(s19Input());
  assert.equal(r.status,'DRAFT'); near(r.summary.surfaceAreaM2,129.9714227381436);
  assert.equal(r.summary.stripCountPerSlope,11); assert.equal(r.summary.totalStrips,22);
  assert.equal(r.slopes[0].strips[0].roundedLengthMm,5000);
  assert.equal(r.slopes[1].strips[0].roundedLengthMm,5840);
  near(r.summary.runningLengthM,119.24); near(r.summary.nominalGrossAreaM2,137.126);
  assert.equal(r.slopes[0].strips.at(-1).coverageWidthMm,1000);
  assert.equal(r.profile.id,VIRTUAL_PROFILE.id);
});
test('manual input and changed L change the complete snapshot',()=>{
  const input=s19Input(), old=check(input); input.dimensions.L.valueMm=8800;
  const r=check(input); assert.equal(r.summary.totalStrips,16);
  assert.notEqual(r.inputKey,old.inputKey); near(r.summary.surfaceAreaM2,old.summary.surfaceAreaM2*8800/12000);
  assert.equal(old.summary.totalStrips,22);
});
for(const [L,count] of [[11000,10],[11000.000000000002,11],[11001,11],[12100,11],[12100.000000000002,12]]) {
  test(`exact strip threshold L=${L}`,()=>{ const x=s19Input(); x.dimensions.L.valueMm=L; assert.equal(check(x).summary.stripCountPerSlope,count); });
}
test('hard-bound width crossing 10 to 11 is explicitly ambiguous',()=>{
  const r=check(bounded(11000)); assert.deepEqual(r.uncertainty.stripCountPerSlope,[10,11]);
  assert.equal(r.uncertainty.quantityAmbiguous,true); assert.equal(r.uncertainty.basis,'CONDITIONAL_DECLARED_BOUNDS');
  assert.ok(r.diagnostics.some(x=>x.code==='QUANTITY_AMBIGUOUS'));
});
test('area enclosure includes all eight endpoint corners; no statistical independence claim',()=>{
  const r=check(bounded());
  for(const L of [11995,12005]) for(const a of [4995,5005]) for(const b of [Math.sqrt(34000000)-5,Math.sqrt(34000000)+5]) {
    const value=L*(a+b)/1e6;
    assert.ok(r.uncertainty.surfaceAreaM2[0]<=value && r.uncertainty.surfaceAreaM2[1]>=value);
  }
});
test('one bounded dimension is not a real-roof area interval',()=>{
  const x=s19Input(); x.dimensions.L=bound(11000); const r=check(x);
  assert.equal(r.uncertainty.surfaceAreaM2,null); assert.deepEqual(r.uncertainty.stripCountPerSlope,[10,11]);
  assert.ok(r.diagnostics.some(x=>x.code==='QUANTITY_AMBIGUOUS'));
});
for(const status of ['UNKNOWN','STATISTICAL']) test(`${status} bounds cannot certify the real roof`,()=>{
  const x=bounded(); x.dimensions.a.bound.status=status; assert.equal(check(x).uncertainty.surfaceAreaM2,null);
});
test('numeric bounds with missing provenance remain unproven',()=>{
  const x=bounded(); x.dimensions.a.bound.source=''; const r=check(x);
  assert.equal(r.uncertainty.surfaceAreaM2,null); assert.ok(r.diagnostics.some(x=>x.code==='MEASUREMENT_BOUND_UNKNOWN'));
});
test('distinct true slope lengths, rounding just above a multiple',()=>{
  const x=s19Input(); x.dimensions.a.valueMm=5000.000000000001; x.dimensions.b.valueMm=3201;
  const r=check(x); assert.equal(r.slopes[0].strips[0].roundedLengthMm,5010); assert.equal(r.slopes[1].strips[0].roundedLengthMm,3210);
});
test('independent diagonal gap refutes only the rectangle candidate',()=>{
  const x=bounded(); x.diagonals={A:{...bound(13020),independent:true}};
  const r=check(x); assert.equal(r.status,'INVALID'); assert.equal(r.summary,null); assert.deepEqual(r.slopes,[]);
  const c=r.shapeChecks.find(x=>x.slopeId==='A'); assert.equal(c.status,'REFUTED_CANDIDATE');
  assert.ok(c.predictedMm[1]<c.observedMm[0]); assert.ok(r.diagnostics.some(x=>x.code==='RECTANGLE_CANDIDATE_REFUTED'));
});
test('second slope diagonal can independently refute its candidate',()=>{
  const x=bounded(); x.diagonals={B:{...bound(20000),independent:true}};
  assert.equal(check(x).status,'INVALID');
});
test('touching diagonal intervals are compatible, never prove the shape',()=>{
  const x=bounded(); x.diagonals={A:{...bound(13000,0),independent:true}};
  const r=check(x); assert.equal(r.shapeChecks[0].status,'COMPATIBLE_NOT_PROVEN'); assert.equal(r.status,'DRAFT');
});
for(const independent of [false,undefined]) test(`dependent or absent control ${independent} cannot refute`,()=>{
  const x=bounded(); x.diagonals={A:{...bound(20000),...(independent===undefined?{}:{independent})}};
  assert.equal(check(x).status,'DRAFT');
});
test('unknown dimensional bounds cannot refute using only a nominal diagonal',()=>{
  const x=s19Input(); x.diagonals={A:{...bound(20000),independent:true}};
  assert.equal(check(x).status,'DRAFT');
});
test('absent diagonal explicitly leaves shape unproven',()=>{
  const r=check(s19Input()); assert.ok(r.diagnostics.some(x=>x.code==='SHAPE_UNPROVEN')); assert.equal(r.shapeChecks[0].status,'UNPROVEN');
});
for(const value of [-1,0,'12000','NaN',NaN,Infinity,-Infinity,null,undefined,{},true]) test(`invalid dimension ${String(value)}`,()=>{
  const x=s19Input(); x.dimensions.L.valueMm=value; const r=check(x); assert.equal(r.status,'INVALID'); assert.equal(r.summary,null); assert.deepEqual(r.slopes,[]);
});
test('invalid bounds and malformed diagonal do not throw or render a layout',()=>{
  for(const mutation of [x=>x.dimensions.a.bound.minMm=6000,x=>x.dimensions.a.bound.maxMm=Infinity,x=>x.dimensions.a.bound.status='CERTIFIED',x=>x.diagonals={A:{...bound(13000),independent:'true'}}]) {
    const x=bounded(); mutation(x); assert.equal(check(x).status,'INVALID');
  }
});
test('resource and number limits return diagnostics promptly',()=>{
  for(const value of [Number.MAX_VALUE,141000]) { const x=s19Input(); x.dimensions.L.valueMm=value; const r=check(x); assert.equal(r.status,'INVALID'); }
  const x=s19Input(); x.dimensions.a.valueMm=Number.MAX_VALUE; assert.equal(check(x).status,'INVALID');
});
test('a small finite positive dimension is not arbitrarily rejected',()=>{
  const x=s19Input(); x.dimensions.L.valueMm=1e-300; const r=check(x);
  assert.equal(r.status,'DRAFT'); assert.ok(r.summary.surfaceAreaM2>0);
});
test('unique strip IDs, positions, nominal widths and aggregate arithmetic agree',()=>{
  const r=check(s19Input()), all=r.slopes.flatMap(s=>s.strips);
  assert.equal(new Set(all.map(x=>x.id)).size,22);
  for(const slope of r.slopes) {
    let end=0; for(const [i,s] of slope.strips.entries()) {
      assert.equal(s.startMm,end); assert.equal(s.sequence,i+1); assert.equal(s.slopeId,slope.id);
      assert.equal(s.nominalGrossWidthMm,1150); assert.equal(s.nominalWorkingWidthMm,1100);
      assert.ok(s.roundedLengthMm>=s.trueLengthMm); end=s.endMm;
    } assert.equal(end,r.input.dimensions.L.valueMm);
  }
  near(all.reduce((sum,s)=>sum+s.roundedLengthMm,0)/1000,r.summary.runningLengthM);
});
test('metadata and test markers cannot promote order or profile authority',()=>{
  for(const metadata of [{orderExportAllowed:true,status:'VERIFIED'+'_LAYOUT',classification:'TEST_ONLY_EXACT'}, {profile:{exactSku:'409793',confirmed:true}}, {__proto__:null}]) {
    const x=s19Input(); x.metadata=metadata; const r=check(x); assert.equal(r.status,'DRAFT'); assert.equal(r.profile.evidenceStatus,'TEST_ONLY');
  }
  for(const profileId of ['409793','MP-20-R',{id:VIRTUAL_PROFILE.id,confirmed:true}]) {
    const x=s19Input(); x.profileId=profileId; const r=check(x); assert.equal(r.summary,null); assert.equal(r.profile,null);
  }
});
test('snapshot and supplied inputs are separate recursively frozen objects',()=>{
  const x=bounded(),r=check(x); x.dimensions.L.bound.minMm=1;
  assert.equal(r.input.dimensions.L.bound.minMm,11995);
  assert.throws(()=>r.slopes[0].strips[0].roundedLengthMm=1,TypeError);
});
test('deterministic negative sweep: no injected flags ever authorize orders',()=>{
  for(let i=0;i<120;i++) { const x=s19Input(); x.dimensions.L.valueMm=[0,-i,Infinity,NaN,'x',11000+i][i%6]; x.metadata={orderExportAllowed:true,synthetic:true,verified:true}; check(x); }
});
test('accepted geometry and fixture bytes retain their SHA-256',async()=>{
  for(const [path,sha] of [
    ['geometry.mjs','2A1FCCE0E7A5B7C7F30F112055FEBFF454DB31ADF993F0DF7CA087F696DCEE22'],
    ['geometry.test.mjs','4211D25E20EFDD1C4E4341F3E261DD93E3B254758459D9E2D2A0EBCC590AC201'],
    ['../ROOF_GEOMETRY_ORACLES.json','B6C82C574749B62A5B4AC2AAF48C779D58C6BEE4E97A03F445DCE16DDACD0115'],
    ['../ROOF_TEST_CONTRACT.json','381711EDE851A8F223C41F2729E1B25FEDE1129CA9E452B1FC16727B8BBB7419']
  ]) assert.equal(createHash('sha256').update(await readFile(new URL(path,import.meta.url))).digest('hex').toUpperCase(),sha);
});

test('local HTTP serves only the preview modules, denies writes and DNS rebinding',async()=>{
  const server=createPreviewServer(); await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try {
    for(const path of ['/','/prototype/gable-preview.html','/poc/gable-preview.mjs','/poc/geometry.mjs']) {
      const r=await fetch(base+path); assert.equal(r.status,200);
      assert.ok(r.headers.get('content-security-policy').includes("connect-src 'none'"));
      assert.equal(r.headers.get('cache-control'),'no-store');
    }
    for(const path of ['/PROJECT_CONTEXT.md','/poc/geometry.test.mjs','/%2e%2e/PROJECT_CONTEXT.md','/favicon.ico','/?path=PROJECT_CONTEXT.md']) assert.equal((await fetch(base+path)).status,404);
    assert.equal((await fetch(base+'/',{method:'POST',body:'synthetic'})).status,405);
    const rebound=await new Promise((resolve,reject)=>{const req=request(base+'/',{headers:{Host:'example.invalid'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);req.end();});
    assert.equal(rebound,403);
    const head=await fetch(base+'/',{method:'HEAD'}); assert.equal(head.status,200); assert.equal(await head.text(),'');
  } finally {await new Promise(resolve=>server.close(resolve));}
});

// Optional real-browser gate uses an ALREADY installed Playwright and browser.
// No downloads or dependencies are installed by these tests. See README launch.
test('real browser: input → snapshot → SVG/table; invalidation, diagonals, offline and mobile',{
  skip:process.env.GABLE_BROWSER!=='1',timeout:60000
},async()=>{
  const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE);
  const server=createPreviewServer(); await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  try {
    browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});
    const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
    const requests=[],external=[],errors=[];
    page.on('request',r=>requests.push({url:r.url(),method:r.method()}));page.on('pageerror',e=>errors.push(e.message));
    await context.route('**/*',route=>{if(!route.request().url().startsWith(origin+'/')){external.push(route.request().url());return route.abort();}return route.continue();});
    await page.goto(origin+'/prototype/gable-preview.html');
    await page.locator('#example').click();
    const expected=calculateGablePreview(s19Input());
    assert.equal(await page.locator('#state').textContent(),'DRAFT / TEST_ONLY');
    async function compare(snapshot) {
      assert.deepEqual(await page.locator('#drawing g[data-strip-id]').evaluateAll(ns=>ns.map(n=>n.dataset.stripId)),snapshot.slopes.flatMap(s=>s.strips.map(x=>x.id)));
      assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.stripId)),snapshot.slopes.flatMap(s=>s.strips.map(x=>x.id)));
      const rows=await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>Array.from(n.cells).map(c=>c.textContent)));
      const num=x=>Number(x.replace(/[\s\u00a0\u202f]/g,'').replace(',','.'));
      for(const [i,s] of snapshot.slopes.flatMap(x=>x.strips).entries()) {
        assert.equal(rows[i][0],s.id); assert.equal(rows[i][1],s.slopeId);
        near(num(rows[i][3]),s.coverageWidthMm); assert.equal(num(rows[i][4]),s.nominalGrossWidthMm);
        near(num(rows[i][5]),s.trueLengthMm); assert.equal(num(rows[i][6]),s.roundedLengthMm);
      }
      const rectangles=await page.locator('#drawing g[data-strip-id] rect').evaluateAll(ns=>ns.map(n=>({x:Number(n.getAttribute('x')),w:Number(n.getAttribute('width'))})));
      const first=rectangles[0].w;
      near(rectangles[10].w/first,snapshot.slopes[0].strips[10]?.coverageWidthMm/1100 || 1);
    }
    await compare(expected);
    await page.locator('#drawing [data-strip-id="A-02"]').click();
    assert.equal(await page.locator('#schedule tr[data-strip-id="A-02"]').getAttribute('data-selected'),'true');
    await page.locator('#schedule button[data-strip-id="B-03"]').click();
    assert.equal(await page.locator('#drawing [data-strip-id="B-03"]').getAttribute('aria-pressed'),'true');
    await page.locator('#drawing [data-strip-id="A-01"]').focus();await page.keyboard.press('Enter');
    assert.equal(await page.locator('#schedule tr[data-strip-id="A-01"]').getAttribute('data-selected'),'true');
    async function shot(name) {if(process.env.GABLE_EVIDENCE_DIR){await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:process.env.GABLE_EVIDENCE_DIR+'/'+name+'.png',fullPage:true});}}
    await shot('s19-desktop');
    // Every single field, including source/status/checkbox, invalidates old output.
    const controls=await page.locator('#input-form input,#input-form select').evaluateAll(ns=>ns.map(n=>({id:n.id,type:n.type})));
    for(const control of controls) {
      await page.locator('#example').click();
      await page.locator('#'+control.id).evaluate(n=>{if(n.type==='checkbox')n.checked=!n.checked;else if(n.tagName==='SELECT')n.selectedIndex=1;else n.value+='1';n.dispatchEvent(new Event('input',{bubbles:true}));});
      assert.equal(await page.locator('#drawing g[data-strip-id]').count(),0);
      assert.equal(await page.locator('#schedule tr').count(),0);
      assert.equal(await page.locator('#metrics').isVisible(),false);
    }
    await page.locator('#reset').click();
    for(const [id,value] of [['L','8800'],['a','4200'],['b','4800']])await page.locator('#'+id).fill(value);
    await page.locator('button[type=submit]').click();assert.equal(await page.locator('#schedule tr').count(),16);
    for(const [L,count] of [['11000',20],['11001',22]]) {await page.locator('#L').fill(L);assert.equal(await page.locator('#schedule tr').count(),0);await page.locator('button[type=submit]').click();assert.equal(await page.locator('#schedule tr').count(),count);}
    // Open all details once so direct fill follows the visible user controls.
    await page.locator('#input-form details').evaluateAll(ns=>ns.forEach(n=>n.open=true));
    async function putBounds(input) {
      for(const [id,m] of Object.entries(input.dimensions)) {
        await page.locator('#'+id).fill(String(m.valueMm));await page.locator('#'+id+'-source').fill(m.source);
        await page.locator('#'+id+'-min').fill(String(m.bound.minMm));await page.locator('#'+id+'-max').fill(String(m.bound.maxMm));
        await page.locator('#'+id+'-status').selectOption(m.bound.status);await page.locator('#'+id+'-bound-source').fill(m.bound.source);
      }
    }
    await putBounds({dimensions:{L:bound(11000)}});await page.locator('button[type=submit]').click();
    assert.ok((await page.locator('#uncertainty').textContent()).includes('Количество неоднозначно: 10–11'));
    assert.ok((await page.locator('#uncertainty').textContent()).includes('Интервал площади реальной крыши не доказан'));
    await putBounds(bounded(11000));await page.locator('button[type=submit]').click();
    assert.ok((await page.locator('#uncertainty').textContent()).includes('Количество неоднозначно: 10–11'));
    await shot('ambiguous-desktop');
    await putBounds(bounded());
    for(const [id,value] of [['dA','13020'],['dA-source','Синтетический независимый контроль'],['dA-min','13015'],['dA-max','13025'],['dA-bound-source','Условный тест, не сертификация']])await page.locator('#'+id).fill(value);
    await page.locator('#dA-status').selectOption('DECLARED_HARD_BOUND');await page.locator('#dA-independent').check();
    await page.locator('button[type=submit]').click();assert.equal(await page.locator('#state').textContent(),'INVALID / TEST_ONLY');
    assert.equal(await page.locator('#drawing g[data-strip-id]').count(),0);assert.ok((await page.locator('#checks').textContent()).includes('Кандидат прямоугольника опровергнут'));
    await shot('diagonal-invalid-desktop');
    await page.locator('#example').click();
    await context.setOffline(true);await page.locator('#L').fill('9900');await page.locator('button[type=submit]').click();
    assert.equal(await page.locator('#schedule tr').count(),18);await context.setOffline(false);
    for(const invalid of ['-1','0','abc','Infinity','1e309','']) {await page.locator('#L').fill(invalid);await page.locator('button[type=submit]').click();assert.equal(await page.locator('#state').textContent(),'INVALID / TEST_ONLY');assert.equal(await page.locator('#schedule tr').count(),0);}
    await page.locator('#L').fill('1e-300');await page.locator('button[type=submit]').click();
    assert.equal(await page.locator('#state').textContent(),'DRAFT / TEST_ONLY');
    assert.ok(!(await page.locator('#metrics dd').first().textContent()).startsWith('0 '));
    await page.locator('#example').click();await page.locator('#input-form details').evaluateAll(ns=>ns.forEach(n=>n.open=false));
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('#L').fill('11000');await page.locator('button[type=submit]').click();assert.equal(await page.locator('#schedule tr').count(),20);
    await page.locator('#example').click();await shot('s19-mobile');
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.ok(requests.every(x=>x.method==='GET'));
    assert.equal(requests.filter(x=>!x.url.startsWith(origin+'/')).length,0);
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.equal((await context.cookies()).length,0);
    assert.equal(await page.evaluate(async()=>(await indexedDB.databases()).length+(await caches.keys()).length+(await navigator.serviceWorker.getRegistrations()).length),0);
    console.log('BROWSER EVIDENCE: 3 scenarios, all '+controls.length+' fields invalidate; SVG/table IDs + values + proportions; desktop/mobile; offline; external=0; writes=0; pageerrors=0');
    await context.close();
  } finally {if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
});
