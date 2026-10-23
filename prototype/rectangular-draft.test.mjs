import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {calculateRectangularDraft as calculate,draftDefaults,createDraftSession,DraftInputError} from './rectangular-draft.mjs';
import {createPreviewServer} from './serve-preview.mjs';
const raw=patch=>({...draftDefaults,...patch});
const near=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(1e-7,Math.abs(b)*1e-12),`${a} != ${b}`);
const example={widthMm:'4300',slope1Mm:'4200.5',slope2Mm:'5300',eaveMm:'50',ridgeMm:'30',minMm:'500',stepMm:'10'};

// Independent display-geometry oracle: vertical sweep, union and multiplicity.
// Does not call the generator, reuse its ledger formula, or trust its totals.
function audit(r){
  let blank=0,retained=0,removed=0,union=0,laps=0;
  for(const f of r.drawings){
    const rects=f.sheets.map(s=>s.kept),xs=[...new Set(rects.flatMap(b=>[b.x,b.x+b.width]))].sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i++){
      const mid=(xs[i]+xs[i-1])/2,ys=rects.filter(b=>mid>b.x&&mid<b.x+b.width).map(b=>[b.y,b.y+b.height]).sort((a,b)=>a[0]-b[0]);
      let end=-Infinity,total=0,covered=0;for(const [a,b]of ys){total+=b-a;covered+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);}
      union+=(xs[i]-xs[i-1])*covered;laps+=(xs[i]-xs[i-1])*(total-covered);
    }
    near(rects[0].x,0);near(Math.max(...rects.map(b=>b.x+b.width)),f.cover.width);
    for(const s of f.sheets){blank+=s.blank.width*s.blank.height;retained+=s.kept.width*s.kept.height;
      for(const b of s.removed)removed+=b.width*b.height;
      near(s.blank.width*s.blank.height,s.kept.width*s.kept.height+s.removed.reduce((sum,b)=>sum+b.width*b.height,0));
      assert.ok(s.blank.height>=f.cover.height);
    }
  }
  const m=r.metrics;near(blank,m.grossAreaMm2);near(retained,m.retainedAreaMm2);near(removed,m.removedAreaMm2);
  near(union,m.coverAreaMm2);near(laps,m.lapAreaMm2);near(blank,union+laps+m.sideCutAreaMm2+m.roundingAreaMm2);
  assert.equal(r.schedule.length,r.drawings.flatMap(f=>f.sheets).length);
  assert.deepEqual(r.schedule.map(s=>[s.id,s.lengthMm]),r.drawings.flatMap(f=>f.sheets.map(s=>[s.id,s.blank.height])));
}
test('independent numeric example and material balance, with explicit offsets and grid',()=>{
  const r=calculate(raw(example)),m=r.metrics;
  assert.deepEqual(r.faces.map(f=>[f.count,f.requiredLengthMm,f.lengthMm]),[[4,4220.5,4230],[4,5320,5320]]);
  for(const [key,n]of Object.entries({blankCount:8,runningLengthMm:38200,roofAreaMm2:40852150,coverAreaMm2:41024150,
    grossAreaMm2:43930000,lapAreaMm2:1431075,sideCutAreaMm2:1431075,roundingAreaMm2:43700}))near(m[key],n);
  audit(r);assert.equal(r.groups.length,2);assert.ok(Object.isFrozen(r.drawings[0].sheets[0]));
});
test('each of the three lengths and both widths changes the actual sheet DTO and metrics',()=>{
  const base=calculate(raw());
  for(const patch of [{widthMm:'12151'},{slope1Mm:'6001.123456'},{slope2Mm:'7001.5'},{grossWidthMm:'1400'},{workingWidthMm:'1000'}]){
    const r=calculate(raw(patch));assert.notDeepEqual(r.drawings,base.drawings);assert.notDeepEqual(r.metrics,base.metrics);audit(r);
  }
});
test('first full width, exact working advances, last partial sheet and zero overlap',()=>{
  for(const [widthMm,count]of [['0.001',1],['1100',1],['1150',1],['1150.000001',2],['2200',2],['2250',2],['2250.000001',3]]){
    const r=calculate(raw({widthMm}));assert.equal(r.faces[0].count,count);audit(r);
  }
  const last=calculate(raw(example)).drawings[0].sheets.at(-1);assert.equal(last.kept.width,1000);assert.equal(last.removed[0].width,150);
  const r=calculate(raw({grossWidthMm:'1100'}));assert.equal(r.metrics.lapAreaMm2,0);audit(r);
});
test('unknown grid never rounds; decimal grid rounds only upward, min is a bound, max failure preserves geometry',()=>{
  assert.equal(calculate(raw({slope1Mm:'5000.000001'})).faces[0].lengthMm,5000.000001);
  for(const [patch,length]of [[{slope1Mm:'5000.000001',stepMm:'10'},5010],
    [{slope1Mm:'5000',stepMm:'10'},5000],[{slope1Mm:'1.001',stepMm:'0.01'},1.01],
    [{slope1Mm:'1',minMm:'5003',stepMm:'10'},5010]])assert.equal(calculate(raw(patch)).faces[0].lengthMm,length);
  const r=calculate(raw({slope1Mm:'5001',stepMm:'10',maxMm:'5005'}));assert.equal(r.faces[0].requiredLengthMm,5001);
  assert.equal(r.faces[0].lengthMm,5010);assert.equal(r.faces[0].exceedsMax,true);assert.equal(r.factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');audit(r);
});
test('damaged or missing inputs fail precisely before arithmetic, without invoking getters',()=>{
  for(const patch of [{slope1Mm:''},{slope2Mm:' '},{eaveMm:''},{ridgeMm:''},{widthMm:'0'},{slope1Mm:'-1'},
    {widthMm:'1e4'},{workingWidthMm:'1151'},{grossWidthMm:'NaN'},{stepMm:'0'},{ridgeMm:'5000'},
    {minMm:'20',maxMm:'10'},{slope1Mm:'1.1234567'},{maxMm:null},{widthMm:NaN},{profile:'FAKE'},
    {widthMm:'1000000',workingWidthMm:'0.001'}])assert.throws(()=>calculate(raw(patch)),DraftInputError);
  const getter=raw();Object.defineProperty(getter,'slope1Mm',{get(){throw Error('must not execute');}});
  for(const x of [getter,null,[],{},raw({orderExportAllowed:true})])assert.throws(()=>calculate(x),DraftInputError);
  assert.throws(()=>calculate(raw({slope2Mm:''})),e=>e.field==='slope2Mm'&&/F2/.test(e.message));
});
test('real nominal profile yields DRAFT sheets, without unearned factory defaults or authority',()=>{
  const r=calculate(raw({profile:'MP20'}));assert.equal(r.status,'DRAFT');assert.equal(r.factoryStatus,'UNVERIFIED_PROFILE');
  assert.equal(r.orderExportAllowed,false);assert.equal(r.schedule.length,22);assert.equal(r.faces[1].lengthMm,5830.952);
  assert.match(r.lengthRules,/Сетка не задана/);audit(r);
  assert.throws(()=>calculate(raw({profile:'MP20',grossWidthMm:'1200'})),DraftInputError);
});
test('every changed input clears snapshot; failed calculation cannot leave old results',()=>{
  const s=createDraftSession(),first=s.calculate();
  for(const [key,value]of Object.entries({...draftDefaults,profile:'MP20'})){s.update(raw({[key]:value}));assert.equal(s.result,null);s.calculate();}
  const changed=raw({slope1Mm:'6000'});s.update(changed);changed.slope1Mm='0';assert.equal(s.calculate().faces[0].requiredLengthMm,6000);
  s.update(raw({slope2Mm:''}));assert.throws(()=>s.calculate(),DraftInputError);assert.equal(s.result,null);assert.equal(first.faces[0].requiredLengthMm,5000);
});
test('deterministic varied shapes, wide overlaps and decimal thresholds agree with independent sweep',()=>{
  let seed=17;const next=()=>{seed=(seed*1664525+1013904223)>>>0;return seed;};
  for(let i=0;i<80;i++){const w=100+next()%1000,g=w+next()%3000;
    const r=calculate(raw({widthMm:String(1+next()%50000),grossWidthMm:String(g),workingWidthMm:String(w),
      slope1Mm:String(1000+next()%8000)+'.123456',slope2Mm:String(1000+next()%8000),eaveMm:'50',ridgeMm:'20',stepMm:i%2?'10':''}));audit(r);
  }
});

test('browser: editable lengths/widths, real profile, SVG, stale/missing/max, responsive offline',{
  skip:process.env.PROTOTYPE_BROWSER!=='1',timeout:60000
},async()=>{
  const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE);
  const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
  const evidence=process.env.PROTOTYPE_EVIDENCE_DIR;if(evidence)mkdirSync(evidence,{recursive:true});
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});
    const origin='http://127.0.0.1:'+server.address().port;
    for(const [name,viewport]of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
      const context=await browser.newContext({viewport,isMobile:name==='mobile',hasTouch:name==='mobile'}),page=await context.newPage();
      const external=[],errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));
      await context.route('**/*',route=>{const req=route.request();requests.push({url:req.url(),method:req.method()});if(new URL(req.url()).origin!==origin){external.push(req.url());return route.abort();}return route.continue();});
      await page.goto(origin);await page.locator('#shape').selectOption('RECTANGLE');await page.locator('#calculate').click();await page.waitForFunction(()=>window.physicalSnapshot?.kind==='RECTANGULAR_DRAFT');
      async function empty(){assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);assert.equal(await page.locator('#drawing svg').count(),0);assert.equal(await page.locator('#schedule tr').count(),0);assert.equal(await page.locator('#length-groups p').count(),0);}
      async function compare(){const r=await page.evaluate(()=>window.physicalSnapshot);audit(r);
        assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),r.schedule.map(s=>s.id));
        assert.deepEqual(await page.locator('svg [data-sheet-id]').evaluateAll(ns=>ns.map(n=>n.dataset.sheetId)),r.schedule.map(s=>s.id));
        const rects=await page.locator('svg .metal').evaluateAll(ns=>ns.map(n=>['x','width','height'].map(k=>Number(n.getAttribute(k)))));
        assert.deepEqual(rects,r.drawings.flatMap(f=>f.sheets.map(s=>[s.kept.x,s.kept.width,s.kept.height])));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      }
      for(const [id,value]of [['slope1','6001'],['slope2','7001'],['width','12151'],['gross-width','1200'],['working-width','1000']]){
        const before=await page.evaluate(()=>JSON.stringify(window.physicalSnapshot.drawings));await page.locator('#'+id).fill(value);await empty();
        await page.locator('#calculate').click();await compare();assert.notEqual(await page.evaluate(()=>JSON.stringify(window.physicalSnapshot.drawings)),before);
      }
      await page.locator('#slope2').fill('');await empty();await page.locator('#calculate').click();await empty();assert.match(await page.locator('#explanation').textContent(),/F2/);
      await page.locator('#draft-reset').click();await page.locator('#mode').selectOption('MP20');await empty();await page.locator('#calculate').click();await compare();
      assert.equal(await page.evaluate(()=>window.physicalSnapshot.status),'DRAFT');assert.equal(await page.evaluate(()=>window.physicalSnapshot.orderExportAllowed),false);
      await page.locator('#mode').selectOption('CUSTOM');
      const ids={widthMm:'width',slope1Mm:'slope1',slope2Mm:'slope2',eaveMm:'eave',ridgeMm:'ridge',minMm:'min-length',stepMm:'step-length'};
      await page.locator('#draft-fields details summary').click();for(const [key,value]of Object.entries(example))await page.locator('#'+ids[key]).fill(value);
      await page.locator('#calculate').click();await compare();assert.equal(await page.evaluate(()=>window.physicalSnapshot.metrics.runningLengthMm),38200);
      await page.locator('svg [data-sheet-id="F1-01"]').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('tr[data-sheet-id="F1-01"]').getAttribute('aria-selected'),'true');
      await page.evaluate(()=>scrollTo(0,0));if(evidence)await page.screenshot({path:evidence+'/'+name+'-draft.png',fullPage:true});
      await page.locator('#max-length').fill('5000');await empty();await page.locator('#calculate').click();assert.match(await page.locator('#diagnostics').textContent(),/превышает max/);
      if(evidence)await page.screenshot({path:evidence+'/'+name+'-max.png',fullPage:true});
      await page.locator('#draft-reset').click();await context.setOffline(true);await page.locator('#slope1').fill('4321.5');await page.locator('#calculate').click();await compare();
      assert.equal(await page.evaluate(()=>window.physicalSnapshot.faces[0].requiredLengthMm),4321.5);
      await page.locator('#min-length').fill('20000');await page.locator('#calculate').click();await compare();
      assert.equal(await page.locator('#drawing .drawing svg').evaluateAll(nodes=>nodes.every(svg=>{
        const b=svg.viewBox.baseVal;return [...svg.querySelectorAll('.removed,.metal')].every(n=>{
          const r=n.getBBox();return r.x>=b.x&&r.y>=b.y&&r.x+r.width<=b.x+b.width&&r.y+r.height<=b.y+b.height;
        });
      })),true);
      assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.ok(requests.every(r=>r.method==='GET'));
      assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal((await context.cookies()).length,0);
      if(evidence)writeFileSync(evidence+'/'+name+'-draft-network.json',JSON.stringify({requests,external,errors},null,2));
      await context.close();
    }
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
