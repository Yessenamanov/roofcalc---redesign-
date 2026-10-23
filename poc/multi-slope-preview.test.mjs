import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {calculateMultiSlopePreview,templateInput,templateDefinitions,validateFaceLayout} from './multi-slope-preview.mjs';
import {createPreviewServer} from '../prototype/serve-preview.mjs';

const oracles=JSON.parse(fs.readFileSync(new URL('../ROOF_GEOMETRY_ORACLES.json',import.meta.url))).positives;
const golden={S19:22,S20:30,S11:38,S12:38,S13:38};
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
const num=x=>Number(x.n)/Number(x.d);
const copy=x=>structuredClone(x);
function oracleInput(id) {
  const o=oracles.find(x=>x.id===id);
  const edges={S19:[['E0','E1'],['E2','E3']],S20:[['E0','E1'],['E1','E2'],['E2','E3']]};
  return {model:{vertices:copy(o.vertices),faces:copy(o.faces)},eaves:edges[id]??[['E0','E1'],['E1','E2'],['E2','E3'],['E3','E0']]};
}
// Independent algorithm: edge equations at all x-events, then trapezoidal
// integration of the vertical envelope. No production polygon clipping call.
function envelope(poly,lo,hi) {
  const xs=[lo,hi,...poly.map(p=>p[0]).filter(x=>x>lo&&x<hi)].sort((a,b)=>a-b);
  function range(x) {
    const ys=[];
    for(let i=0;i<poly.length;i++) {
      const a=poly[i],b=poly[(i+1)%poly.length];
      if(x<Math.min(a[0],b[0])||x>Math.max(a[0],b[0]))continue;
      if(a[0]===b[0]) {if(x===a[0])ys.push(a[1],b[1]);}
      else ys.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
    }
    return ys.length?[Math.min(...ys),Math.max(...ys)]:[0,0];
  }
  let area=0,max=0;
  for(let i=0;i<xs.length;i++) {
    const r=range(xs[i]);max=Math.max(max,r[1]);
    if(i) {const prev=range(xs[i-1]);area+=(xs[i]-xs[i-1])*((r[1]-r[0])+(prev[1]-prev[0]))/2;}
  }
  return {area,max};
}
function independent(input,result) {
  let trueArea=0,projected=0,running=0;
  result.faces.forEach((face,i)=>{
    const ids=input.model.faces[i],a=input.model.vertices[input.eaves[i][0]],b=input.model.vertices[input.eaves[i][1]];
    const axis=a[0]!==b[0]?0:1,sign=Math.sign(b[axis]-a[axis]),other=1-axis;
    const inward=Math.sign(input.model.vertices[ids.find(id=>input.model.vertices[id][other]!==a[other])][other]-a[other]);
    const poly=ids.map(id=>{const p=input.model.vertices[id];return [(p[axis]-a[axis])*sign,(p[other]-a[other])*inward];});
    const p=input.model.vertices[ids.find(id=>input.model.vertices[id][other]!==a[other])];
    const factor=Math.hypot(1,(p[2]-a[2])/(p[other]-a[other]));
    const all=envelope(poly,Math.min(...poly.map(p=>p[0])),Math.max(...poly.map(p=>p[0])));
    let sum=0;
    face.strips.forEach(s=>{
      const [lo,hi]=s.uMm,ref=envelope(poly,lo,hi);
      near(num(s.projectedAreaMm2),ref.area,1e-6);near(s.requiredLengthMm,ref.max*factor,1e-7);
      assert.ok(s.roundedLengthMm>=ref.max*factor-1e-8);
      assert.ok(s.roundedLengthMm-ref.max*factor<10+1e-8);
      assert.ok(ref.area>0);sum+=ref.area;running+=s.roundedLengthMm;
      // Independent exact edge-envelope maximum. This is not polygon clipping:
      // enumerate input vertices and evaluate original edge equations at u events.
      const candidates=poly.filter(p=>p[0]>=lo&&p[0]<=hi).map(p=>[BigInt(p[1]),1n]);
      for(let k=0;k<poly.length;k++)for(const x of [lo,hi]){
        const a=poly[k],b=poly[(k+1)%poly.length];
        if(a[0]===b[0]||x<Math.min(a[0],b[0])||x>Math.max(a[0],b[0]))continue;
        let den=BigInt(b[0]-a[0]),n=BigInt(a[1])*den+BigInt(b[1]-a[1])*BigInt(x-a[0]);
        if(den<0n){n=-n;den=-den;}candidates.push([n,den]);
      }
      const [n,d]=candidates.reduce((best,c)=>c[0]*best[1]>best[0]*c[1]?c:best,[0n,1n]);
      const run=BigInt(p[other])-BigInt(a[other]),rise=BigInt(p[2])-BigInt(a[2]);
      const sqN=n*n*(run*run+rise*rise),sqD=d*d*run*run,m=BigInt(s.roundedLengthMm);
      assert.equal(sqN*BigInt(s.requiredLengthSquaredMm2.d),BigInt(s.requiredLengthSquaredMm2.n)*sqD);
      assert.ok(m*m*sqD>=sqN);assert.ok((m-10n)*(m-10n)*sqD<sqN);
    });
    near(sum,all.area,1e-6);projected+=sum;trueArea+=all.area*factor/1e6;
    // Fan cross products in original 3D, independent of local chart and POC03.
    let fan=0;const ps=ids.map(id=>input.model.vertices[id]);
    for(let k=1;k<ps.length-1;k++) {
      const u=ps[k].map((v,j)=>v-ps[0][j]),v=ps[k+1].map((v,j)=>v-ps[0][j]);
      fan+=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2e6;
    }
    near(face.trueAreaM2,fan);
  });
  near(result.summary.roofAreaM2,trueArea);near(result.summary.projectedAreaM2,projected/1e6);
  near(result.summary.runningMetres,running/1000);near(result.summary.virtualBlankAreaM2,running*1150/1e6);
}
for(const [id,count] of Object.entries(golden))test(`${id}: original JSON, independent envelope and 3D fan`,()=>{
  const input=oracleInput(id),before=copy(input),r=calculateMultiSlopePreview(input);
  assert.equal(r.status,'DRAFT');assert.equal(r.faces.length,input.model.faces.length);
  assert.equal(r.summary.stripCount,count);near(r.summary.roofAreaM2,oracles.find(o=>o.id===id).expected.areaM2);
  assert.equal(r.validation.coverageProven,true);assert.equal(r.orderExportAllowed,false);
  assert.deepEqual(input,before);independent(input,r);
  assert.deepEqual(templateInput(id).model,input.model);
});
test('S19 exact length grid, 22 blanks / 119.24 m / 137.126 m²',()=>{
  const r=calculateMultiSlopePreview(oracleInput('S19'));
  assert.equal(r.summary.runningMetres,119.24);assert.equal(r.summary.virtualBlankAreaM2,137.126);
  assert.equal(r.faces[0].strips[0].roundedLengthMm,5000);
});
test('S03/S04 standalone chart: maxima over all cut vertices; clipped extremes',()=>{
  for(const id of ['S03','S04']) {
    const p=oracles.find(o=>o.id===id).input.verticesUvMm;
    const r=calculateMultiSlopePreview({uvFace:{points:p,eave:[0,1]}});
    assert.equal(r.status,'DRAFT');assert.equal(r.faces.length,1);
    const f=r.faces[0];near(f.trueAreaM2,id==='S03'?12:21);
    assert.ok(new Set(f.strips.map(s=>s.roundedLengthMm)).size>1);
    if(id==='S03') {assert.equal(f.strips[0].requiredLengthMm,2200);assert.equal(f.strips[0].roundedLengthMm,2200);}
    assert.equal(f.strips.at(-1).coverageWidthMm,500);
    assert.ok(num(f.strips[0].projectedAreaMm2)<1100*f.strips[0].roundedLengthMm);
    assert.ok(num(f.strips.at(-1).projectedAreaMm2)<500*f.strips.at(-1).roundedLengthMm);
    near(f.strips.reduce((a,s)=>a+num(s.projectedAreaMm2),0),id==='S03'?12e6:21e6,1e-6);
    assert.equal(validateFaceLayout(f).coverageProven,true);
  }
});
test('zero area contact is omitted; positive sliver remains',()=>{
  const r=calculateMultiSlopePreview({uvFace:{points:[[0,0],[2200,0],[1100,1]],eave:[0,1]}});
  assert.equal(r.summary.stripCount,2);assert.ok(r.faces[0].strips.every(s=>num(s.projectedAreaMm2)>0));
});
test('exact sqrt boundary and one integer rise above it',()=>{
  for(const [rise,want] of [[3000,5000],[3001,5010]]) {
    const input=oracleInput('S19');input.model.vertices.R0[2]=rise;input.model.vertices.R1[2]=rise;
    assert.equal(calculateMultiSlopePreview(input).faces[0].strips[0].roundedLengthMm,want);
  }
});
test('independent validator rejects midpoint undercoverage, gaps, duplicates, zero and wrong area',()=>{
  const original=calculateMultiSlopePreview({uvFace:{points:[[0,0],[6000,0],[2000,4000]],eave:[0,1]}}).faces[0];
  for(const change of [f=>f.strips[0].roundedLengthMm=1100,f=>f.strips.splice(1,1),f=>f.strips.push(copy(f.strips[0])),f=>f.strips[0].polygonUw=[{u:{n:'0',d:'1'},w:{n:'0',d:'1'}}],f=>f.strips[0].projectedAreaMm2.n='1']) {
    const f=copy(original);change(f);assert.equal(validateFaceLayout(f).coverageProven,false);
  }
});
test('validator rejects double-traversal triangle masquerading as full rectangular coverage',()=>{
  const original=calculateMultiSlopePreview({uvFace:{points:[[0,0],[2200,0],[2200,1000],[0,1000]],eave:[0,1]}}).faces[0];
  const f=copy(original),p=(u,w)=>({u:{n:String(u),d:'1'},w:{n:String(w),d:'1'}});
  // Shoelace counts the half-rectangle twice; its geometric union has a hole.
  f.strips[0].polygonUw=[p(0,0),p(1100,0),p(1100,1000),p(0,0),p(1100,0),p(1100,1000)];
  assert.equal(validateFaceLayout(f).coverageProven,false);
});
for(const id of Object.keys(golden))test(`${id}: translations, quarter turns, reflections, reversed eaves`,()=>{
  const original=calculateMultiSlopePreview(oracleInput(id));
  for(const reflect of [1,-1])for(const turn of [0,1,2,3]) {
    const input=oracleInput(id);
    for(const p of Object.values(input.model.vertices)) {p[0]*=reflect;for(let i=0;i<turn;i++)[p[0],p[1]]=[-p[1],p[0]];p[0]+=12345;p[1]-=239;p[2]+=100;}
    if(reflect<0)input.model.faces.forEach(f=>f.reverse());
    const r=calculateMultiSlopePreview(input);assert.equal(r.summary.stripCount,original.summary.stripCount);
    near(r.summary.roofAreaM2,original.summary.roofAreaM2);independent(input,r);
    assert.deepEqual(r.faces.flatMap(f=>f.strips.map(s=>s.roundedLengthMm)).sort((a,b)=>a-b),original.faces.flatMap(f=>f.strips.map(s=>s.roundedLengthMm)).sort((a,b)=>a-b));
  }
  const input=oracleInput(id);input.eaves.forEach(e=>e.reverse());
  const r=calculateMultiSlopePreview(input);assert.equal(r.summary.stripCount,original.summary.stripCount);independent(input,r);
});
test('invalid edge and orientation refusal; no invented chart',()=>{
  for(const e of [['R0','R1'],['E0','E2'],['E0','missing'],['E0','E0']]) {
    const input=oracleInput('S19');input.eaves[0]=e;const r=calculateMultiSlopePreview(input);
    assert.equal(r.summary,null);assert.equal(r.faces.length,0);assert.equal(r.orderExportAllowed,false);
  }
  const input=oracleInput('S19');for(const p of Object.values(input.model.vertices))[p[0],p[1]]=[p[0]-p[1],p[0]+p[1]];
  const r=calculateMultiSlopePreview(input);assert.equal(r.status,'DRAFT');assert.ok(r.diagnostics.some(d=>d.code==='CHART_NOT_PROVEN'));assert.equal(r.summary,null);
});
test('outboard contour flags eave anchorage without inventing support',()=>{
  const r=calculateMultiSlopePreview({uvFace:{points:[[0,0],[2200,0],[3000,1000],[-500,1000]],eave:[0,1]}});
  assert.ok(r.summary);assert.ok(r.diagnostics.some(d=>d.code==='EAVE_ANCHORAGE_NOT_PROVEN'));
  assert.ok(r.faces[0].strips.some(s=>s.eaveAnchorageProven===false));
});
test('schema, sparse, non-numeric, resource budgets, absent inputs',()=>{
  const broken=[null,[],{}, {model:null},{model:{vertices:[],faces:[]}}, {uvFace:null}, {uvFace:{points:[[0,0],[1,0],[0,NaN]],eave:[0,1]}}, {uvFace:{points:new Array(1000000),eave:[0,1]}}];
  for(const v of [NaN,Infinity,'12000',null,1.5,Number.MAX_SAFE_INTEGER+1]) {const x=oracleInput('S19');x.model.vertices.E1[0]=v;broken.push(x);}
  for(const edit of [x=>delete x.eaves,x=>x.eaves=new Array(2),x=>x.model.faces[0][0]='missing',x=>x.model.faces[0].reverse(),x=>x.model.vertices.R1[2]++,x=>x.model.vertices.E1[0]=1e9]){const x=oracleInput('S19');edit(x);broken.push(x);}
  for(const x of broken) {const r=calculateMultiSlopePreview(x);assert.equal(r.summary,null);assert.deepEqual(r.faces,[]);assert.equal(r.orderExportAllowed,false);assert.ok(r.diagnostics.length);}
});
test('all template parameters rebuild shared vertex model; invalid constraints refused',()=>{
  for(const d of templateDefinitions) {
    const input=templateInput(d.id);const params={...d.defaults,L:d.defaults.L+2200};
    const changed=templateInput(d.id,params);assert.equal(changed.model.vertices.E1[0],params.L);
    assert.notDeepEqual(changed,input);assert.ok(calculateMultiSlopePreview(changed).summary);
    assert.equal(calculateMultiSlopePreview(templateInput(d.id,{...d.defaults,h:0})).summary,null);
  }
});
test('128-strip budget is supported; 129 strips refused before clipping',()=>{
  const input=templateInput('S19',{L:128*1100});const r=calculateMultiSlopePreview(input);
  assert.equal(r.summary.stripCount,256);independent(input,r);
  assert.equal(calculateMultiSlopePreview(templateInput('S19',{L:128*1100+1})).summary,null);
});
test('deterministic parameter families: independent area, coverage and exact square rounding',()=>{
  let seed=0x50303;const next=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
  for(let i=0;i<60;i++){
    const def=templateDefinitions[i%5],p={...def.defaults,L:10000+2*next(6000),W:6000+2*next(4000),h:100+next(5000)};
    if('r'in p)p.r=1000+next(p.W-2000);if('a'in p)p.a=1000+next(2000);if('c'in p)p.c=1000+next(2000);
    const input=templateInput(def.id,p),r=calculateMultiSlopePreview(input);assert.ok(r.summary,JSON.stringify(r.diagnostics));independent(input,r);
  }
});
test('metadata cannot elevate authority on refusals or any supported branch',()=>{
  const metadata={status:'VERIFIED_LAYOUT',orderExportAllowed:true,validated_scope:{everything:true}};
  const cycle={};cycle.self=cycle;
  for(const raw of [...Object.keys(golden).map(oracleInput),{},{uvFace:null}, {uvFace:{points:[[0,0],[2200,0],[1100,1]],eave:[0,1]}}]){
    const r=calculateMultiSlopePreview({...raw,metadata});assert.equal(r.orderExportAllowed,false);assert.notEqual(r.status,'VERIFIED_LAYOUT');
  }
  assert.equal(calculateMultiSlopePreview({...oracleInput('S19'),metadata:cycle}).summary,null);
  assert.equal(calculateMultiSlopePreview({...oracleInput('S19'),metadata:{x:new Array(1000000)}}).summary,null);
  const nested={};let cursor=nested;for(let i=0;i<20;i++){cursor.x={};cursor=cursor.x;}
  assert.equal(calculateMultiSlopePreview({...oracleInput('S19'),metadata:nested}).summary,null);
});
test('malformed template error cannot inject result fields or freeze caller objects',()=>{
  const raw={templateError:{orderExportAllowed:true,status:'VERIFIED_LAYOUT'}};
  const r=calculateMultiSlopePreview(raw);
  assert.equal(typeof r.diagnostics.at(-1).code,'string');
  assert.equal(Object.isFrozen(raw.templateError),false);
  assert.equal(r.orderExportAllowed,false);
});
test('immutable frozen result, finite JSON DTO, inert authority metadata',()=>{
  function frozen(x) {if(x&&typeof x==='object'){assert.equal(Object.isFrozen(x),true);Object.values(x).forEach(frozen);}}
  for(const input of [oracleInput('S12'),{}, {uvFace:{points:[[0,0],[2200,0],[1100,1]],eave:[0,1]}}]) {
    input.metadata={status:'VERIFIED_LAYOUT',orderExportAllowed:true,profile:{sku:'REAL'}};
    const before=copy(input),r=calculateMultiSlopePreview(input);assert.deepEqual(input,before);frozen(r);
    assert.equal(r.orderExportAllowed,false);assert.notEqual(r.status,'VERIFIED_LAYOUT');assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
  }
  const x=oracleInput('S19');x.profileId='REAL';assert.equal(calculateMultiSlopePreview(x).summary,null);
});
test('read-only local HTTP allowlist, no JSON/context/traversal or writes',async()=>{
  const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try {
    for(const path of ['/prototype/multi-slope-preview.html','/poc/multi-slope-preview.mjs']) {const r=await fetch(base+path);assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/connect-src 'none'/);}
    for(const path of ['/PROJECT_CONTEXT.md','/ROOF_GEOMETRY_ORACLES.json','/poc/multi-slope-preview.test.mjs','/prototype/../PROJECT_CONTEXT.md','/poc/multi-slope-preview.mjs?x=1'])assert.equal((await fetch(base+path)).status,404);
    assert.equal((await fetch(base+'/prototype/multi-slope-preview.html',{method:'POST',body:'x'})).status,405);
  } finally {await new Promise(resolve=>server.close(resolve));}
});
test('Chrome desktop/mobile: SVG/schedule IDs, keyboard, invalidate, offline, all templates',{
  skip:process.env.MULTI_BROWSER!=='1',timeout:60000
},async()=>{
  const {chromium}=createRequire(import.meta.url)(process.env.GABLE_PLAYWRIGHT_MODULE);
  const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;let browser;
  try {
    browser=await chromium.launch({headless:true,executablePath:process.env.GABLE_BROWSER_EXE});
    const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();const external=[],writes=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()!=='GET')writes.push(r.url());});
    await context.route('**/*',route=>{if(!route.request().url().startsWith(base+'/')){external.push(route.request().url());return route.abort();}return route.continue();});
    await page.goto(base+'/prototype/multi-slope-preview.html');
    async function compare() {
      const r=await page.evaluate(()=>window.previewSnapshot);assert.ok(r.summary);
      const ids=r.faces.flatMap(f=>f.strips.map(s=>s.id));
      assert.deepEqual(await page.locator('#drawing [data-strip-id]').evaluateAll(ns=>ns.map(n=>n.dataset.stripId)),ids);
      assert.deepEqual(await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>n.dataset.stripId)),ids);
      const table=await page.locator('#schedule tr').evaluateAll(ns=>ns.map(n=>Number(n.dataset.lengthMm)));
      assert.deepEqual(table,r.faces.flatMap(f=>f.strips.map(s=>s.roundedLengthMm)));
      assert.deepEqual(await page.locator('#drawing polygon').evaluateAll(ns=>ns.map(n=>n.getAttribute('points'))),r.faces.flatMap(f=>f.strips.map(s=>s.polygonXY.map(p=>p.join(',')).join(' '))));
      assert.equal(await page.locator('#drawing svg').getAttribute('viewBox'),r.drawing.viewBox.join(' '));
      assert.equal(r.orderExportAllowed,false);
    }
    for(const id of Object.keys(golden)) {
      await page.locator('#template').selectOption(id);assert.equal(await page.locator('#drawing [data-strip-id]').count(),0);
      await page.locator('#calculate').click();await compare();
    }
    await page.locator('#drawing [data-strip-id]').first().focus();await page.keyboard.press('Enter');
    assert.equal(await page.locator('#schedule tr[data-selected=true]').count(),1);
    await page.locator('#schedule tr').last().locator('button').click();
    assert.equal(await page.locator('#drawing [aria-pressed=true]').count(),1);
    await page.locator('#template').selectOption('S12');await page.locator('#calculate').click();
    if(process.env.MULTI_EVIDENCE_DIR)await page.screenshot({path:process.env.MULTI_EVIDENCE_DIR+'/desktop.png',fullPage:true});
    await page.setViewportSize({width:390,height:844});await compare();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const fontPx=await page.locator('#drawing .strip text').first().evaluate(n=>{const m=n.getScreenCTM();return Number(n.getAttribute('font-size'))*Math.hypot(m.a,m.b);});
    assert.ok(fontPx>=14,'SVG numbers must be readable in the internally scrollable mobile plan');
    if(process.env.MULTI_EVIDENCE_DIR)await page.screenshot({path:process.env.MULTI_EVIDENCE_DIR+'/mobile.png',fullPage:true});
    await page.locator('#param-L').fill('13000');
    assert.equal(await page.evaluate(()=>window.previewSnapshot),null);assert.equal(await page.locator('#drawing svg').count(),0);assert.equal(await page.locator('#schedule tr').count(),0);assert.equal(await page.locator('#metrics').textContent(),'');
    await context.setOffline(true);await page.locator('#calculate').click();await compare();
    await page.locator('#param-h').fill('0');await page.locator('#calculate').click();assert.equal(await page.locator('#drawing svg').count(),0);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(writes,[]);
  } finally {if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
});
