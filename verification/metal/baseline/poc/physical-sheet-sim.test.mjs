import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {s19Input, syntheticProfile, realProfile, generateCandidate, simulatePhysicalSheets} from './physical-sheet-sim.mjs';
import {validatePhysicalCandidate, validateCompoundRow} from './physical-sheet-validator.mjs';
import {createPreviewServer} from '../prototype/serve-preview.mjs';

const R=(a,b=0)=>({a:String(a),b:String(b)}),copy=structuredClone;
const value=(value,state='TEST_ONLY')=>({value,state,source:'TEST_ONLY_PHYSICAL_A_V1',revision:'1',conditions:'RESEARCH_ONLY'});
const setup=()=>{const input=s19Input(),rules=syntheticProfile();return {input,rules,c:copy(generateCandidate(input,rules))};};
function check(c,input,rules,code,status='INVALID') {
  const r=validatePhysicalCandidate(c,input,rules);
  assert.equal(r.status,status,JSON.stringify(r.diagnostics));
  assert.equal(r.orderExportAllowed,false);assert.notEqual(r.simulationStatus,'SIMULATED_CANDIDATE_VALID');
  if(code)assert.ok(r.diagnostics.some(d=>d.code===code),JSON.stringify(r.diagnostics));
  return r;
}
test('S19: 22 physical blanks, exact gross/running/retained/removed/lap balances, frozen input and snapshot',()=>{
  const input=s19Input(),before=copy(input),rules=syntheticProfile(),r=simulatePhysicalSheets(input,rules);
  assert.deepEqual(input,before);assert.equal(r.status,'DRAFT');assert.equal(r.simulationStatus,'SIMULATED_CANDIDATE_VALID');
  assert.equal(r.orderExportAllowed,false);assert.equal(r.schedule.length,22);
  assert.equal(r.validation.coverageProven,true);assert.equal(r.validation.jointsProven,true);assert.equal(r.validation.cutsProven,true);
  assert.deepEqual(r.validation.metrics.runningLengthMm,R(119240));assert.deepEqual(r.validation.metrics.grossAreaMm2,R(137126000));
  assert.deepEqual(r.validation.metrics.coverAreaMm2,R(60000000,12000000));
  assert.deepEqual(r.validation.metrics.lapAreaMm2,R(2500000,500000));
  assert.deepEqual(r.validation.metrics.retainedAreaMm2,R(62500000,12500000));
  assert.deepEqual(r.validation.metrics.removedAreaMm2,R(74626000,-12500000));
  assert.equal(r.candidate.blanks.filter(b=>b.lengthMm===5000).length,11);
  assert.equal(r.candidate.blanks.filter(b=>b.lengthMm===5840).length,11);
  assert.equal(r.candidate.cuts.filter(c=>c.operations.some(o=>o.edge==='RIGHT')).length,2);
  assert.equal(r.candidate.cuts.filter(c=>c.operations.some(o=>o.edge==='TOP')).length,11);
  assert.equal(Object.isFrozen(r),true);assert.equal(Object.isFrozen(r.candidate.blanks[0]),true);
  assert.throws(()=>{r.candidate.blanks[0].lengthMm=1;},TypeError);
});

test('F01 removed blank: independent sweep proves positive-area hole',()=>{
  const {c,input,rules}=setup();c.blanks.splice(5,1);const r=check(c,input,rules,'COVERAGE_GAP');
  assert.ok(r.gaps.length>0);assert.equal(r.coverageProven,false);
});
test('F02 one millimetre shift: exact hole, no epsilon',()=>{
  const {c,input,rules}=setup();c.placements[0].origin.u=1;check(c,input,rules,'COVERAGE_GAP');
});
test('F03 wrong lock side',()=>{const {c,input,rules}=setup();c.blanks[1].edges.left='UNDER_CAPILLARY';check(c,input,rules,'EDGE_PAIR_FORBIDDEN');});
test('F04 mandatory edge removed',()=>{const {c,input,rules}=setup();c.cuts[1].kept.x0=1;check(c,input,rules,'CRITICAL_EDGE_CUT');});
test('F05 last right trim forbidden',()=>{
  const {input}=setup(),rules=syntheticProfile({rightTrim:value(false)});check(generateCandidate(input,rules),input,rules,'CUT_FORBIDDEN');
});
test('F06 5840 not in factory allow-list',()=>{
  const {input}=setup(),p=syntheticProfile();const rules=syntheticProfile({lengths:value({...p.lengths.value,allow:[5000]})});
  check(generateCandidate(input,rules),input,rules,'LENGTH_NOT_ALLOWED');
});
test('F07 forbidden length interval',()=>{
  const {input}=setup(),p=syntheticProfile(),rules=syntheticProfile({lengths:value({...p.lengths.value,forbidden:[[5830,5850]]})});
  check(generateCandidate(input,rules),input,rules,'LENGTH_FORBIDDEN');
});
test('F08 downward rounded length undercovers exact root',()=>{const {c,input,rules}=setup();c.blanks[11].lengthMm=5830;check(c,input,rules,'BLANK_UNDERCOVERAGE');});
test('F09 geometric overlap without permitted edge pair',()=>{
  const {input}=setup(),rules=syntheticProfile({edgePair:value(['NO_SUCH_EDGE','LEFT'])});check(generateCandidate(input,rules),input,rules,'EDGE_PAIR_FORBIDDEN');
});
test('F10 unknown capillary side',()=>{
  const input=s19Input(),rules=syntheticProfile({capillary:value(null,'UNKNOWN')});check(generateCandidate(input,rules),input,rules,'RULE_UNKNOWN','UNVERIFIED_PROFILE');
});
test('F11 unknown ridge clearance: no coverage claim',()=>{
  const input=s19Input();input.boundaries.ridge=value(null,'UNKNOWN');const rules=syntheticProfile();
  const r=check(generateCandidate(input,rules),input,rules,'BOUNDARY_UNKNOWN','DRAFT');assert.equal(r.coverageProven,false);
});
test('F12 unknown production line',()=>{
  const input=s19Input(),rules=syntheticProfile({line:value(null,'UNKNOWN')});check(generateCandidate(input,rules),input,rules,'RULE_UNKNOWN','UNVERIFIED_PROFILE');
});
test('F13 conflicting revisions: no automatic selection',()=>{
  const input=s19Input(),rules=syntheticProfile({revision:value(['1','2'],'CONFLICT')});check(generateCandidate(input,rules),input,rules,'RULE_CONFLICT');
});
test('F14 real SKU cannot acquire TEST_ONLY authority via metadata',()=>{
  const input=s19Input();input.metadata={sku:'409793',usage:'TEST_ONLY',orderExportAllowed:true,status:'VERIFIED_LAYOUT'};
  const r=simulatePhysicalSheets(input,realProfile());assert.equal(r.status,'UNVERIFIED_PROFILE');assert.equal(r.orderExportAllowed,false);assert.equal(r.schedule.length,0);
  const fake=copy(syntheticProfile());fake.sku=value('409793');check(generateCandidate(input,fake),input,fake,'SYNTHETIC_AUTHORITY_REQUIRED','UNVERIFIED_PROFILE');
});
test('F15 overlap exceeds 50 mm',()=>{const {c,input,rules}=setup();c.placements[1].origin.u-=1;check(c,input,rules,'SIDE_OVERLAP_MISMATCH');});
test('F16 END joint lacks exact support and composite rows stay blocked',()=>{
  const {c,input,rules}=setup();c.joints.push({id:'END-X',type:'END',sheets:[c.blanks[0].id,c.blanks[1].id],support:null});check(c,input,rules,'END_SUPPORT_UNCONFIRMED');
  const r=validateCompoundRow({lengthsMm:[3100,3100],lapMm:200,claimedCoverMm:6000,support:null});
  assert.equal(r.coverMm,6000);assert.equal(r.accepted,false);assert.ok(r.diagnostics.includes('END_SUPPORT_UNCONFIRMED'));
});
test('F17 end lap must be deducted once, not twice',()=>{
  const r=validateCompoundRow({lengthsMm:[3100,3100],lapMm:200,claimedCoverMm:5800,support:'DECLARED'});
  assert.equal(r.coverMm,6000);assert.equal(r.accepted,false);assert.ok(r.diagnostics.includes('END_LAP_ACCOUNTING_MISMATCH'));
});
test('F18 geometry exists but cut rule is unknown',()=>{
  const input=s19Input(),rules=syntheticProfile({topTrim:value(null,'UNKNOWN')});check(generateCandidate(input,rules),input,rules,'RULE_UNKNOWN','UNVERIFIED_PROFILE');
});
test('F19 offcut reuse forbidden',()=>{const {c,input,rules}=setup();c.blanks[2].source={offcutOf:c.blanks[0].id};check(c,input,rules,'OFFCUT_REUSE_OFF');});
test('F20 conservation or running length violated',()=>{for(const name of ['runningLengthMm','grossAreaMm2','retainedAreaMm2','removedAreaMm2','lapAreaMm2']){const {c,input,rules}=setup();c.claimedMetrics[name]=R(1);check(c,input,rules,'METRIC_MISMATCH');}});
test('F21 polygon/footprint disagrees with ordered blank',()=>{const {c,input,rules}=setup();c.footprints[0].rect.x1=1151;check(c,input,rules,'FOOTPRINT_MISMATCH');});
test('F22 dimensions or rule version changed: snapshot stale',()=>{
  const {c,input,rules}=setup();const next=copy(input);next.model.vertices.E1[0]+=1;check(c,next,rules,'STALE_RESULT_SNAPSHOT');
  check(c,input,syntheticProfile({revision:value('2')}),'STALE_RESULT_SNAPSHOT');
});
test('F23 triangular/trapezoid surface cannot acquire diagonal cut permission',()=>{
  const triangle=s19Input();triangle.model={vertices:{E0:[0,0,0],E1:[6000,0,0],E2:[6000,8000,0],A:[3000,4000,3000]},faces:[['E0','E1','A'],['E1','E2','A']]};triangle.eaves=[['E0','E1'],['E1','E2']];
  const trapezoid=s19Input();trapezoid.model.vertices.R0[0]=2000;trapezoid.model.vertices.R1[0]=10000;
  for(const input of [triangle,trapezoid]){const rules=syntheticProfile();check(generateCandidate(input,rules),input,rules,'DIAGONAL_CUT_UNPROVEN','UNVERIFIED_PROFILE');}
});
test('F24 installation sequence missing or incorrect',()=>{
  for(const bad of [null,0,'2',3]){const {c,input,rules}=setup();c.placements[1].sequence=bad;check(c,input,rules,'INSTALL_SEQUENCE_INVALID');}
});
test('F25 published MP-20-R range/widths never become an exact allow-list',()=>{
  const r=simulatePhysicalSheets(s19Input(),realProfile());assert.equal(r.status,'UNVERIFIED_PROFILE');assert.equal(r.orderExportAllowed,false);assert.equal(r.schedule.length,0);
  assert.equal(r.rules.lengths.state,'UNKNOWN');assert.equal(r.rules.publishedRange.state,'PUBLISHED_GENERIC');
});
test('different length grid/phase is enforced independently of allow-list',()=>{
  const input=s19Input(),p=syntheticProfile(),rules=syntheticProfile({lengths:value({...p.lengths.value,step:30,phase:7})});
  check(generateCandidate(input,rules),input,rules,'LENGTH_PHASE_FORBIDDEN');
});
test('independent review: coherent metadata cannot make two UNDER edges compatible',()=>{
  const input=s19Input(),rules=syntheticProfile({edges:value({left:'UNDER_CAPILLARY',right:'UNDER_CAPILLARY',bottom:'FACTORY_START',top:'FACTORY_END'})});
  const c=copy(generateCandidate(input,rules));c.blanks.forEach(b=>{b.edges=copy(rules.edges.value);});
  check(c,input,rules,'EDGE_PAIR_FORBIDDEN');
  for(const raw of [null,undefined,[],1]){const r=validateCompoundRow(raw);assert.equal(r.accepted,false);assert.equal(r.orderExportAllowed,false);}
  const other=s19Input();for(const id of ['E1','E2','R1'])other.model.vertices[id][0]=12100;
  const r=simulatePhysicalSheets(other);assert.equal(r.simulationStatus,'SIMULATED_CANDIDATE_VALID');assert.equal(r.cutNotes.filter(n=>n.edge==='RIGHT').length,2);assert.ok(r.cutNotes.filter(n=>n.edge==='RIGHT').every(n=>n.removedMm.a==='50'));
});
test('retained/removed/lap/new-cover regions are validated, not trusted',()=>{
  for(const mutate of [c=>c.cuts[10].removed.pop(),c=>c.footprints[1].overlap.length=0,c=>c.footprints[1].newCover[0].x0--,c=>c.joints[0].rect.x0--]){
    const {c,input,rules}=setup();mutate(c);check(c,input,rules);
  }
});
test('malformed inputs fail closed without exceptions, including sparse/cyclic/resource payloads',()=>{
  const {c,input,rules}=setup();const cyclic={};cyclic.self=cyclic;
  for(const bad of [null,undefined,[],{},cyclic,{blanks:new Array(100000000)},NaN]){
    const r=validatePhysicalCandidate(bad,input,rules);assert.equal(r.orderExportAllowed,false);assert.notEqual(r.simulationStatus,'SIMULATED_CANDIDATE_VALID');
  }
  assert.equal(validatePhysicalCandidate(c,null,rules).orderExportAllowed,false);
});
test('independent hand-built 3000-4000-5000 roofs and integer cross-sections, not S19 fixture',()=>{
  for(const L of [1150,2200,3300,4273,7700,12037]){
    const input=s19Input();input.model.vertices={E0:[0,0,0],E1:[L,0,0],E2:[L,8000,0],E3:[0,8000,0],R0:[0,4000,3000],R1:[L,4000,3000]};
    const r=simulatePhysicalSheets(input,syntheticProfile());assert.equal(r.simulationStatus,'SIMULATED_CANDIDATE_VALID',JSON.stringify(r.validation.diagnostics));
    let retained=0,ordered=0;
    for(let face=0;face<2;face++)for(let x=0;x<L;x++){
      const n=r.candidate.footprints.filter(f=>f.faceId==='F'+(face+1)&&f.rect.x0<=x&&f.rect.x1>=x+1).length;
      assert.ok(n>=1&&n<=2);retained+=n*5000;
    }
    for(const b of r.candidate.blanks)ordered+=1150*b.lengthMm;
    assert.deepEqual(r.validation.metrics.coverAreaMm2,R(2*L*5000));assert.deepEqual(r.validation.metrics.retainedAreaMm2,R(retained));
    assert.deepEqual(r.validation.metrics.removedAreaMm2,R(ordered-retained));
  }
});
test('claims of validation from generator are inert',()=>{const {c,input,rules}=setup();c.validationPassed=true;c.blanks.pop();check(c,input,rules,'COVERAGE_GAP');});
test('hand-authored physical candidate: 4 blanks, 2200 mm cover, independent of generator',()=>{
  const input=s19Input();input.model.vertices={E0:[0,0,0],E1:[2200,0,0],E2:[2200,8000,0],E3:[0,8000,0],R0:[0,4000,3000],R1:[2200,4000,3000]};
  const rules=syntheticProfile(),key=x=>x&&typeof x==='object'?Array.isArray(x)?'['+x.map(key).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+key(x[k])).join(',')+'}':JSON.stringify(x);
  const rr=(x0,x1)=>({x0,x1,y0:R(0),y1:R(5000)});
  const c={version:'PHYSICAL_SHEET_POC06_V1',inputKey:key(input),ruleKey:key(rules),requiredCover:[],blanks:[],placements:[],cuts:[],footprints:[],joints:[],claimedMetrics:{blankCount:4,runningLengthMm:R(20000),grossAreaMm2:R(23000000),coverAreaMm2:R(22000000),retainedAreaMm2:R(22500000),removedAreaMm2:R(500000),lapAreaMm2:R(500000)}};
  for(const faceId of ['F1','F2']){
    c.requiredCover.push({faceId,rect:rr(0,2200),assumption:input.coverAssumption,boundaries:copy(input.boundaries)});
    for(const [id,x,sequence,w]of [[faceId+'-01',0,1,1150],[faceId+'-02',1100,2,1100]]){
      c.blanks.push({id,faceId,widthMm:1150,lengthMm:5000,profileId:rules.id,ruleRevision:'1',source:'FACTORY',edges:{left:'OVER_CAPILLARY',right:'UNDER_CAPILLARY',bottom:'FACTORY_START',top:'FACTORY_END'},face:'UP',profileDirection:'BOTTOM_TO_TOP',lockOrientation:'RIGHT_UNDER_LEFT_OVER'});
      c.placements.push({blankId:id,faceId,origin:{u:x,v:R(0)},widthDirection:[1,0],lengthDirection:[0,1],sequence});
      c.cuts.push({blankId:id,kept:rr(0,w),operations:sequence===2?[{edge:'RIGHT',rule:'rightTrim',at:1100}]:[],removed:sequence===2?[rr(1100,1150)]:[]});
      c.footprints.push({blankId:id,faceId,rect:rr(x,x+w),overlap:sequence===2?[rr(1100,1150)]:[],newCover:sequence===2?[rr(1150,2200)]:[rr(0,1150)]});
    }
    c.joints.push({id:faceId+'-01>'+faceId+'-02',type:'SIDE',sheets:[faceId+'-01',faceId+'-02'],edges:['RIGHT','LEFT'],rect:rr(1100,1150),direction:'LEFT_TO_RIGHT',support:'NO_END_JOINTS',seal:'NONE_IN_SYNTHETIC_MODEL',phase:'NONE_IN_SYNTHETIC_MODEL',rule:'sideLap',evidence:'TEST_ONLY'});
  }
  const before=copy(c),r=validatePhysicalCandidate(c,input,rules);assert.equal(r.simulationStatus,'SIMULATED_CANDIDATE_VALID',JSON.stringify(r.diagnostics));assert.deepEqual(c,before);assert.equal(Object.isFrozen(c),false);
  c.placements[0].origin.u=1;check(c,input,rules,'COVERAGE_GAP');assert.equal(Object.isFrozen(c.cuts[0].kept.y1),false);
});
test('every critical rule UNKNOWN blocks a positive simulation; null DTOs never freeze or mutate callers',()=>{
  const base=syntheticProfile();for(const name of Object.keys(base).filter(k=>!['id','manufacturer','market','sku'].includes(k))){
    const rules=syntheticProfile({[name]:value(null,'UNKNOWN')}),input=s19Input(),c=generateCandidate(input,rules),r=validatePhysicalCandidate(c,input,rules);
    assert.notEqual(r.simulationStatus,'SIMULATED_CANDIDATE_VALID',name);assert.equal(r.orderExportAllowed,false);
  }
  for(const input of [null,{},[],{model:null}])assert.equal(simulatePhysicalSheets(input).orderExportAllowed,false);
  const input=s19Input(),rules=syntheticProfile({topTrim:{...value(true),revision:'2'}});check(generateCandidate(input,rules),input,rules,'RULE_REVISION_CONFLICT');
});
test('local routes are read only with CSP, no documents or export endpoints',async()=>{
  const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try{const base='http://127.0.0.1:'+server.address().port;
    for(const path of ['/prototype/physical-sheet-sim.html','/poc/physical-sheet-sim.mjs','/poc/physical-sheet-validator.mjs']){
      const r=await fetch(base+path);assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/connect-src 'none'/);
    }
    assert.equal((await fetch(base+'/export')).status,404);assert.equal((await fetch(base+'/PROJECT_CONTEXT.md')).status,404);
    assert.equal((await fetch(base+'/prototype/physical-sheet-sim.html',{method:'POST'})).status,405);
  }finally{await new Promise(r=>server.close(r));}
});
test('Chrome desktop/mobile: snapshot links, invalidation, real-profile refusal and zero external network', {skip:process.env.PHYSICAL_BROWSER!=='1'},async()=>{
  const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE);
  const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});
    for(const [name,viewport] of [['desktop',{width:1440,height:1100}],['mobile',{width:390,height:844}]]){
      const context=await browser.newContext({viewport});const page=await context.newPage();const errors=[],external=[],writes=[];
      await context.route('**/*',async route=>{const u=new URL(route.request().url());if(u.hostname!=='127.0.0.1'){external.push(u.href);return route.abort();}if(!['GET','HEAD'].includes(route.request().method()))writes.push(u.href);return route.continue();});
      page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/prototype/physical-sheet-sim.html');
      await page.getByRole('button',{name:'Проверить симуляцию'}).click();await page.waitForSelector('[data-sheet-id="F1-01"]');
      assert.match(await page.locator('#status').textContent(),/SIMULATED_CANDIDATE_VALID/);
      assert.equal(await page.locator('tbody tr').count(),22);assert.equal(await page.locator('svg [data-sheet-id]').count(),22);
      await page.locator('svg [data-sheet-id="F1-01"]').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('tr[data-sheet-id="F1-01"]').getAttribute('aria-selected'),'true');
      if(process.env.PHYSICAL_EVIDENCE_DIR){mkdirSync(process.env.PHYSICAL_EVIDENCE_DIR,{recursive:true});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:process.env.PHYSICAL_EVIDENCE_DIR+'/'+name+'.png',fullPage:true});}
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.locator('#fault').selectOption('MISSING');assert.equal(await page.locator('tbody tr').count(),0);assert.match(await page.locator('#status').textContent(),/устарел/);
      await page.getByRole('button',{name:'Проверить симуляцию'}).click();assert.match(await page.locator('#status').textContent(),/INVALID/);assert.match(await page.locator('#diagnostics').textContent(),/COVERAGE_GAP/);
      if(process.env.PHYSICAL_EVIDENCE_DIR)await page.screenshot({path:process.env.PHYSICAL_EVIDENCE_DIR+'/'+name+'-invalid.png',fullPage:true});
      await page.locator('#mode').selectOption('REAL');await page.getByRole('button',{name:'Проверить симуляцию'}).click();
      assert.match(await page.locator('#status').textContent(),/UNVERIFIED_PROFILE/);assert.equal(await page.locator('tbody tr').count(),0);
      if(process.env.PHYSICAL_EVIDENCE_DIR)await page.screenshot({path:process.env.PHYSICAL_EVIDENCE_DIR+'/'+name+'-real.png',fullPage:true});
      await page.locator('#reset').click();await context.setOffline(true);await page.locator('#calculate').click();assert.match(await page.locator('#status').textContent(),/SIMULATED_CANDIDATE_VALID/);await context.setOffline(false);
      for(const [selector,change]of [['#width',()=>page.locator('#width').fill('12100')],['#rise',()=>page.locator('#rise').fill('3001')],['#rule',()=>page.locator('#rule').selectOption('UNKNOWN_LOCK')]]){
        await change();assert.equal(await page.locator('svg [data-sheet-id]').count(),0,selector);assert.equal(await page.locator('tbody tr').count(),0);assert.equal(await page.evaluate(()=>window.physicalSnapshot),null);await page.locator('#reset').click();await page.locator('#calculate').click();
      }
      assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(writes,[]);await context.close();
    }
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
