import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {calculateTrapezoidDraft as calculate,trapezoidDefaults,createTrapezoidSession,TrapezoidInputError} from './trapezoid-draft.mjs';
import {createPreviewServer} from './serve-preview.mjs';
const raw=patch=>({...trapezoidDefaults,...patch});
const near=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(1e-7,Math.abs(b)*2e-12),`${a} != ${b}`);
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1];},0))/2;

// Independent oracle over OUTPUT polygons: vertical scan-line intervals, union
// and multiplicity. No generator helper or protected intersection function used.
function audit(r){
  const f=r.drawings[0],polys=f.sheets.map(s=>s.keptPolygon),xs=[...new Set(polys.flatMap(p=>p.map(v=>v[0])))].sort((a,b)=>a-b);
  let union=0,lap=0,gross=0,removed=0,retained=0;
  for(let i=1;i<xs.length;i++){
    const x=(xs[i-1]+xs[i])/2,intervals=[];
    for(const p of polys){const ys=[];for(let j=0;j<p.length;j++){const a=p[j],b=p[(j+1)%p.length];
      if(x>Math.min(a[0],b[0])&&x<Math.max(a[0],b[0]))ys.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
    }if(ys.length)intervals.push([Math.min(...ys),Math.max(...ys)]);}
    intervals.sort((a,b)=>a[0]-b[0]);let end=-Infinity,total=0,covered=0;
    for(const [a,b]of intervals){total+=b-a;covered+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);}
    union+=(xs[i]-xs[i-1])*covered;lap+=(xs[i]-xs[i-1])*(total-covered);
  }
  const B=Number(r.input.bottomMm),T=Number(r.input.topMm),X=Number(r.input.offsetMm),H=Number(r.input.heightMm);
  for(const s of f.sheets){
    const a=area(s.keptPolygon);retained+=a;gross+=s.blank.width*s.blank.height;
    const waste=s.removedPolygons.reduce((sum,p)=>sum+area(p),0);removed+=waste;
    near(s.blank.width*s.blank.height,a+waste);near(a,s.retainedAreaMm2);
    near(s.overlapPolygons.reduce((sum,p)=>sum+area(p),0),s.lapAreaMm2);
    for(const [x,y]of s.keptPolygon){assert.ok(y>=0&&y<=s.blank.height);assert.ok(x>=s.blank.x&&x<=s.blank.x+s.blank.width);
      assert.ok(y<=H&&x>=X*y/H-1e-7&&x<=B-(B-X-T)*y/H+1e-7);
    }
    assert.deepEqual(s.cut_contour,s.keptPolygon);
    assert.ok(s.lengthMm>=s.requiredLengthMm);assert.ok(s.cutAreaMm2>=0&&s.roundingAreaMm2>=0);
  }
  const m=r.metrics;near(union,(B+T)*H/2);near(union,m.coverAreaMm2);near(lap,m.lapAreaMm2);
  near(gross,m.grossAreaMm2);near(retained,m.retainedAreaMm2);near(removed,m.removedAreaMm2);
  near(gross,union+lap+m.geometricCutAreaMm2+m.roundingAreaMm2);
  assert.deepEqual(r.schedule.map(s=>[s.id,s.lengthMm]),f.sheets.map(s=>[s.id,s.blank.height]));
}

test('S04 fixture and independent analytic physical-sheet oracle',()=>{
  const fixture=JSON.parse(readFileSync(new URL('../ROOF_GEOMETRY_ORACLES.json',import.meta.url))).positives.find(x=>x.id==='S04');
  const r=calculate(raw());assert.deepEqual(r.drawings[0].coverPolygon,fixture.input.verticesUvMm);
  assert.deepEqual(r.schedule.map(s=>s.lengthMm),[4000,4000,4000,4000,4000,2000]);
  assert.deepEqual(r.schedule.map(s=>s.retainedAreaMm2),[3600000,4600000,4600000,4600000,3995000,500000]);
  for(const [k,v]of Object.entries({blankCount:6,runningLengthMm:22000,roofAreaMm2:21000000,grossAreaMm2:25300000,
    retainedAreaMm2:21895000,lapAreaMm2:895000,geometricCutAreaMm2:3405000,roundingAreaMm2:0}))near(r.metrics[k],v);
  assert.deepEqual(r.schedule[0].cut_contour,[[0,0],[1150,0],[1150,4000],[500,4000]]);
  assert.deepEqual(r.schedule[5].cut_contour,[[5500,0],[6000,0],[5500,2000]]);
  assert.deepEqual(r.schedule[5].cuts,[{edge:'DIAGONAL',x1:5500,y1:2000,x2:6000,y2:0}]);
  audit(r);
});
test('center-line lengths leave a positive diagonal coverage gap',()=>{
  // Last physical strip [5500,6650]; its center 6075 lies outside the roof.
  // Even the center of its roof intersection [5500,6000] requires only1000.
  const r=calculate(raw()),last=r.schedule.at(-1),centerLength=1000;
  assert.equal(last.requiredLengthMm,2000);assert.ok(last.lengthMm>centerLength);
  // Independent horizontal section: width at y is (2000-y)/4 on that strip.
  // The lost top triangle has height1000, base250 =>125000 mm².
  assert.equal((2000-centerLength)*(2000-centerLength)/8,125000);
});
test('each geometry/width changes concrete lengths, polygons, coverage and waste',()=>{
  const r=calculate(raw());for(const patch of [{bottomMm:'6001'},{topMm:'4000'},{heightMm:'4001'},{offsetMm:'700'},
    {grossWidthMm:'1200'},{workingWidthMm:'1000'}]){
    const n=calculate(raw(patch));assert.notDeepEqual(n.drawings,r.drawings);assert.notDeepEqual(n.metrics,r.metrics);audit(n);
  }
});
test('vertical left/right sides, rectangular limit, one blank, no lap and multiple overlap',()=>{
  for(const patch of [{offsetMm:'0'},{offsetMm:'1500'},{topMm:'6000',offsetMm:'0'},
    {grossWidthMm:'7000'},{grossWidthMm:'1100'},{grossWidthMm:'3100',workingWidthMm:'100'},
    {bottomMm:'1',topMm:'1',offsetMm:'0',heightMm:'1'},
    {bottomMm:'1000000',topMm:'1',offsetMm:'999999',heightMm:'1000000',grossWidthMm:'1000000'}])audit(calculate(raw(patch)));
});
test('exact rational lengths; optional minimum/grid from zero; max diagnostic cannot authorize production',()=>{
  const r=calculate(raw({offsetMm:'1500'}));assert.deepEqual(r.schedule[0].requiredLengthExact,{n:'9200',d:'3'});audit(r);
  for(const [patch,last]of [[{stepMm:'300'},2100],[{minMm:'2501',stepMm:'10'},2510],[{minMm:'4500'},4500]]){
    const n=calculate(raw(patch));assert.equal(n.schedule.at(-1).lengthMm,last);assert.ok(n.metrics.roundingAreaMm2>0);audit(n);
  }
  const n=calculate(raw({maxMm:'3999'}));assert.equal(n.factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');assert.equal(n.diagnostics.length,5);
  assert.equal(n.orderExportAllowed,false);audit(n);
});
test('unsupported geometry and damaged DTO fail closed, getters never execute',()=>{
  for(const patch of [{topMm:'6001'},{offsetMm:'1501'},{offsetMm:'-1'},{heightMm:'0'},{heightMm:'4000.5'}])
    assert.throws(()=>calculate(raw(patch)),e=>e instanceof TrapezoidInputError&&e.status==='UNSUPPORTED');
  for(const patch of [{heightMm:''},{workingWidthMm:'1200'},{grossWidthMm:'NaN'},{stepMm:'0'},
    {minMm:'20',maxMm:'10'},{bottomMm:6000},{profile:'FAKE'},{maxMm:null},{bottomMm:'1000000',workingWidthMm:'1'}])assert.throws(()=>calculate(raw(patch)),TrapezoidInputError);
  const getter=raw();Object.defineProperty(getter,'heightMm',{get(){throw Error('must not execute');}});
  for(const x of [getter,null,[],{},raw({orderExportAllowed:true})])assert.throws(()=>calculate(x),TrapezoidInputError);
});
test('immutable snapshot/session and nominal MP20 never grant VERIFIED_LAYOUT or order/reuse rights',()=>{
  const s=createTrapezoidSession(),r=s.calculate();assert.ok(Object.isFrozen(r.schedule[0].cut_contour[0]));
  for(const [key,value]of Object.entries(trapezoidDefaults)){s.update(raw({[key]:value}));assert.equal(s.result,null);s.calculate();}
  s.update(raw({heightMm:''}));assert.throws(()=>s.calculate());assert.equal(s.result,null);
  const m=calculate(raw({profile:'MP20'}));assert.equal(m.status,'DRAFT');assert.equal(m.factoryStatus,'UNVERIFIED_PROFILE');
  assert.equal(m.orderExportAllowed,false);assert.equal(m.offcutReuseAllowed,false);
  assert.throws(()=>calculate(raw({profile:'MP20',grossWidthMm:'1200'})),TrapezoidInputError);audit(m);
});
test('80 deterministic trapezoids agree with independent polygon sweep, including rational cuts',()=>{
  let seed=61;const next=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  for(let i=0;i<80;i++){const B=500+next()%15000,T=1+next()%B,X=next()%(B-T+1),W=100+next()%1500,G=W+next()%2500;
    audit(calculate(raw({bottomMm:String(B),topMm:String(T),offsetMm:String(X),heightMm:String(1+next()%10000),
      grossWidthMm:String(G),workingWidthMm:String(W),stepMm:i%2?'10':'',minMm:i%3?'':'6000'})));
  }
});

test('browser: trapezoid edits, same SVG/table IDs, diagonal cuts, stale/unsupported/max, desktop/mobile offline',{
  skip:process.env.PROTOTYPE_BROWSER!=='1',timeout:60000
},async()=>{
  const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE),server=createPreviewServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
  const evidence=process.env.TRAPEZOID_EVIDENCE_DIR;if(evidence)mkdirSync(evidence,{recursive:true});
  try{browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});
    const origin='http://127.0.0.1:'+server.address().port;
    for(const [name,viewport]of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
      const context=await browser.newContext({viewport,isMobile:name==='mobile',hasTouch:name==='mobile'}),page=await context.newPage();
      const requests=[],external=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
      await context.route('**/*',route=>{const req=route.request();requests.push({url:req.url(),method:req.method()});if(new URL(req.url()).origin!==origin){external.push(req.url());return route.abort();}return route.continue();});
      await page.goto(origin);await page.locator('#shape').selectOption('RECTANGLE');await page.locator('#calculate').click();await page.waitForFunction(()=>window.physicalSnapshot?.kind==='RECTANGULAR_DRAFT');
      await page.locator('#shape').selectOption('TRAPEZOID');
      async function empty(){assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);assert.equal(await page.locator('#drawing svg').count(),0);assert.equal(await page.locator('#schedule tr').count(),0);}
      async function compare(){const r=await page.evaluate(()=>window.physicalSnapshot);audit(r);
        assert.equal(r.kind,'TRAPEZOID_DRAFT');assert.equal(r.status,'DRAFT');assert.equal(r.orderExportAllowed,false);
        assert.deepEqual(await page.locator('svg [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),r.schedule.map(s=>s.id));
        assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),r.schedule.map(s=>s.id));
        assert.deepEqual(await page.locator('svg .metal').evaluateAll(ns=>ns.map(n=>n.getAttribute('points'))),r.schedule.map(s=>s.cut_contour.map(([x,y])=>x+','+(Number(r.input.heightMm)-y)).join(' ')));
        assert.equal(await page.locator('svg .cutline').count(),r.schedule.reduce((sum,s)=>sum+s.cuts.length,0));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);return r;
      }
      await empty();assert.equal(await page.locator('#eave').isVisible(),false);assert.equal(await page.locator('#width').isVisible(),false);
      await page.locator('#calculate').click();await compare();
      assert.match(await page.locator('#schedule').textContent(),/диагональный/);
      await page.locator('svg [data-sheet-id="F1-06"]').focus();await page.keyboard.press('Enter');
      assert.equal(await page.locator('tr[data-sheet-id="F1-06"]').getAttribute('aria-selected'),'true');
      if(evidence){await page.evaluate(()=>{scrollTo(0,0);document.querySelectorAll('.drawing,.tablewrap').forEach(n=>n.scrollLeft=0);});
        await page.screenshot({path:evidence+'/'+name+'.png',fullPage:true});await page.locator('#drawing').screenshot({path:evidence+'/'+name+'-drawing.png'});}
      for(const [id,value]of [['trap-bottom','6200'],['trap-top','4400'],['trap-height','4201'],['trap-offset','701'],['gross-width','1200'],['working-width','1000']]){
        const before=await page.evaluate(()=>JSON.stringify(window.physicalSnapshot.drawings));await page.locator('#'+id).fill(value);await empty();await page.locator('#calculate').click();await compare();
        assert.notEqual(await page.evaluate(()=>JSON.stringify(window.physicalSnapshot.drawings)),before);
      }
      await page.locator('#trap-offset').fill('9999');await page.locator('#calculate').click();await empty();assert.match(await page.locator('#status').textContent(),/UNSUPPORTED/);
      await page.locator('#draft-reset').click();await compare();
      await page.locator('#mode').selectOption('MP20');await empty();await page.locator('#calculate').click();assert.equal((await compare()).factoryStatus,'UNVERIFIED_PROFILE');
      await page.locator('#draft-fields details summary').click();
      for(const [id,value]of [['min-length','4501'],['step-length','300'],['max-length','4400']]){await page.locator('#'+id).fill(value);await empty();}
      await page.locator('#calculate').click();await empty();assert.match(await page.locator('#explanation').textContent(),/больше/);
      await page.locator('#max-length').fill('4600');await page.locator('#calculate').click();const rounded=await compare();assert.equal(rounded.factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');
      assert.ok(rounded.metrics.roundingAreaMm2>0);assert.match(await page.locator('#diagnostics').textContent(),/превышает max/);
      await page.locator('#draft-reset').click();await context.setOffline(true);await page.locator('#trap-height').fill('4001');await page.locator('#calculate').click();await compare();
      await page.locator('#mode').selectOption('TEST');assert.equal(await page.locator('#shape').inputValue(),'RECTANGLE');await empty();
      await page.locator('#calculate').click();assert.equal(await page.evaluate(()=>window.physicalSnapshot.schedule.length),22);
      await page.locator('#mode').selectOption('CUSTOM');await page.locator('#calculate').click();assert.equal(await page.evaluate(()=>window.physicalSnapshot.kind),'RECTANGULAR_DRAFT');
      await page.locator('#reset').click();assert.equal(await page.evaluate(()=>window.physicalSnapshot.schedule.length),22);
      assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.ok(requests.every(r=>r.method==='GET'));
      assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal((await context.cookies()).length,0);
      if(evidence)writeFileSync(evidence+'/'+name+'-network.json',JSON.stringify({requests,external,errors},null,2));await context.close();
    }
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
