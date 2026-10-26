import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateTrapezoidDraft,trapezoidDefaults} from './trapezoid-draft.mjs';
import {withTrapezoidStandardSheets as stock} from './trapezoid-stock-draft.mjs';
import {calculateRectangularDraft,draftDefaults} from './rectangular-draft.mjs';
import {withStandardSheets} from './standard-sheet-draft.mjs';
import {calculateCoverLayout} from './cover-layout.mjs';
import {connectedDefaults} from './connected-roof-draft.mjs';
import {boundaryFromEave} from './required-cover.mjs';
const base=extra=>calculateTrapezoidDraft({...trapezoidDefaults,...extra}),make=extra=>stock(base(extra));
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0))/2;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} differs from ${b}`);
function independentCheck(s){
  // Independent analytic integration of the piecewise-linear roof height.
  const {bottomMm,topMm,offsetMm,heightMm,grossWidthMm,workingWidthMm}=s.input;
  const [B,T,X,H,G,W]=[bottomMm,topMm,offsetMm,heightMm,grossWidthMm,workingWidthMm].map(Number);
  const height=x=>x<0||x>B?0:x<X?H*x/X:x>X+T?H*(B-x)/(B-X-T):H;
  const integral=(left,right)=>{const a=Math.max(0,left),b=Math.min(B,right);if(b<=a)return 0;const xs=[a,...[X,X+T].filter(x=>x>a&&x<b),b];return xs.slice(1).reduce((s,x,i)=>s+(x-xs[i])*(height(x)+height(xs[i]))/2,0);};
  const allIDs=[];let total=0,newCover=0;
  for(const [i,r] of s.schedule.entries()){
    const kept=integral(i*W,i*W+G),fresh=integral(i?((i-1)*W+G):0,i*W+G),removed=r.offcuts.reduce((a,o)=>a+area(o.polygon),0);
    near(r.installedFootprint.areaMm2,kept);near(area(r.installedFootprint.polygon),kept);near(r.newCoverAreaMm2,fresh);near(r.lapAreaMm2,kept-fresh);near(kept+removed,G*6000);total+=kept;newCover+=fresh;
    assert.equal(r.sourceBlank.id,r.id+'-B6000');assert.equal(r.sourceBlank.lengthMm,6000);allIDs.push(r.sourceBlank.id);
    for(const p of [r.installedFootprint.polygon,...r.offcuts.map(o=>o.polygon)])for(const [x,y]of p){assert.ok(x>=0&&x<=G);assert.ok(y>=0&&y<=6000);}
    for(const op of r.cutOperations){allIDs.push(op.id);assert.ok(op.offcutIDs.length);assert.equal(op.kerfMm,null);for(const id of op.offcutIDs)assert.ok(r.offcuts.some(o=>o.id===id&&o.cutOperationIDs.includes(op.id)));}
    for(const o of r.offcuts){allIDs.push(o.id);assert.ok(o.areaMm2>0);near(area(o.polygon),o.areaMm2);assert.equal(o.reuseAllowed,false);assert.equal(o.usableDimensionsGuaranteed,false);}
  }
  near(newCover,(B+T)*H/2);near(total,s.metrics.retainedAreaMm2);near(total-newCover,s.metrics.lapAreaMm2);near(total+s.metrics.removedAreaMm2,s.metrics.grossAreaMm2);
  assert.equal(allIDs.length,new Set(allIDs).size);assert.equal(s.stockValidation.exactArithmetic,true);assert.equal(s.stockValidation.disjointRegionsProven,true);assert.equal(s.orderExportAllowed,false);assert.ok(Object.isFrozen(s.schedule[0].offcuts));
}

test('T17-01 independent six-source analytic oracle, CUT_TO_SIZE remains 22 m',()=>{
  const b=base(),before=JSON.stringify(b),s=stock(b);assert.equal(JSON.stringify(b),before);assert.equal(b.metrics.runningLengthMm,22000);assert.equal(b.metrics.grossAreaMm2,25300000);assert.deepEqual(s.cutToSizeMetrics,b.metrics);
  assert.deepEqual([s.metrics.blankCount,s.metrics.runningLengthMm,s.metrics.grossAreaMm2,s.metrics.coverAreaMm2,s.metrics.retainedAreaMm2,s.metrics.sideLapAreaMm2,s.metrics.sourceLengthOffcutAreaMm2,s.metrics.contourTrimAreaMm2,s.metrics.removedAreaMm2],[6,36000,41400000,21000000,21895000,895000,16100000,3405000,19505000]);
  const rows=[[4000,3600000,0,2300000,1000000],[4000,4600000,200000,2300000,0],[4000,4600000,200000,2300000,0],[4000,4600000,200000,2300000,0],[4000,3995000,200000,2300000,605000],[2000,500000,95000,4600000,1800000]];
  for(const [i,r]of s.schedule.entries()){const source=r.offcuts.filter(o=>o.kind==='SOURCE_LENGTH').reduce((s,o)=>s+o.areaMm2,0),contour=r.offcuts.filter(o=>o.kind==='CONTOUR_TRIM').reduce((s,o)=>s+o.areaMm2,0);assert.deepEqual([r.cutTarget.lengthMm,r.installedFootprint.areaMm2,r.lapAreaMm2,source,contour],rows[i]);}
  assert.deepEqual(s.schedule.at(-1).installedFootprint.polygon,[[0,0],[500,0],[0,2000]]);assert.equal(s.schedule.at(-1).offcuts.find(o=>o.kind==='CONTOUR_TRIM').polygon.length,4);independentCheck(s);
});

test('6000, 5995 grid10→6000, 6015 grid10→6020 and strict max never truncate',()=>{
  for(const extra of [{heightMm:'6000'},{heightMm:'5995',stepMm:'10'}]){const s=make(extra);assert.equal(s.schedule[0].cutTarget.lengthMm,6000);independentCheck(s);}
  assert.throws(()=>make({heightMm:'6015',stepMm:'10'}),/6020.*6000/);
  assert.throws(()=>make({heightMm:'6001'}),/6001.*6000/);
  assert.throws(()=>make({heightMm:'5995',stepMm:'10',maxMm:'5999'}),/нарушений ограничений/);
  assert.throws(()=>make({minMm:'6020'}),/6020.*6000/);
  assert.throws(()=>base({minMm:'6000',maxMm:'5000'}),/Минимальная/);
});

test('sheet-count edges G/G+1/G+W/G+W+1 retain every positive sliver',()=>{
  for(const [B,count]of [[1150,1],[1151,2],[2250,2],[2251,3]]){const s=make({bottomMm:String(B),topMm:String(B),offsetMm:'0'});assert.equal(s.schedule.length,count);independentCheck(s);if(B===1151||B===2251)assert.equal(s.schedule.at(-1).requiredCover.additionalCoverageWidthMm,1);}
  const tiny=make({bottomMm:'1000000',topMm:'1',offsetMm:'499999',heightMm:'1',grossWidthMm:'500000',workingWidthMm:'499999'});independentCheck(tiny);assert.ok(tiny.schedule.every(r=>r.installedFootprint.areaMm2>0));
});

test('asymmetric slopes, both zero offsets, rectangle and 3–5 vertex retained shapes',()=>{
  const shapes=new Set();
  for(const extra of [{offsetMm:'0'},{offsetMm:'1500'},{offsetMm:'750'},{offsetMm:'1',topMm:'5998'},{topMm:'6000',offsetMm:'0'},{bottomMm:'1100',topMm:'200',offsetMm:'300'}]){
    const s=make(extra);independentCheck(s);s.schedule.forEach(r=>shapes.add(r.installedFootprint.polygon.length));
  }
  assert.ok(shapes.has(3)&&shapes.has(4)&&shapes.has(5));
  const both=make({bottomMm:'1100',topMm:'200',offsetMm:'300'}).schedule[0];assert.equal(both.offcuts.filter(o=>o.kind==='CONTOUR_TRIM').length,2);assert.equal(both.cutOperations.filter(o=>o.kind==='CONTOUR_TRIM').length,2);
});

test('gross vs working width, no lap at G=W, reject G>2W and unsupported material/scope',()=>{
  const s=make({grossWidthMm:'1100',workingWidthMm:'1100'});assert.equal(s.metrics.lapAreaMm2,0);independentCheck(s);
  const g2=make({grossWidthMm:'2200',workingWidthMm:'1100'});independentCheck(g2);
  assert.throws(()=>make({workingWidthMm:'500'}),/многослойное/);
  assert.throws(()=>base({workingWidthMm:'1200'}),/Рабочая ширина/);
  assert.throws(()=>stock(base(),{material:'METAL_TILE'}),/профлиста/);
  assert.throws(()=>stock(calculateRectangularDraft(draftDefaults)),/трапециевидного/);
  assert.throws(()=>stock(make()),/Повторная/);
});

test('fractional rational lengths stay exact; increased minimum redistributes SOURCE/FINISH only',()=>{
  const a=make({bottomMm:'6001',topMm:'4001',offsetMm:'731',heightMm:'4123'}),b=make({bottomMm:'6001',topMm:'4001',offsetMm:'731',heightMm:'4123',minMm:'5000'});independentCheck(a);independentCheck(b);
  assert.ok(a.schedule.some(r=>r.requiredLengthExact.d!=='1'));assert.deepEqual(a.schedule.map(r=>r.installedFootprint.polygon),b.schedule.map(r=>r.installedFootprint.polygon));assert.equal(a.metrics.removedAreaMm2,b.metrics.removedAreaMm2);assert.equal(a.metrics.contourTrimAreaMm2,b.metrics.contourTrimAreaMm2);near(a.metrics.sourceLengthOffcutAreaMm2+a.metrics.finishingLengthOffcutAreaMm2,b.metrics.sourceLengthOffcutAreaMm2+b.metrics.finishingLengthOffcutAreaMm2);
});

test('null pieces omitted; stable cut/offcut IDs under cyclic/reversed contour representation',()=>{
  const zero=make({bottomMm:'1150',topMm:'1150',offsetMm:'0',heightMm:'6000'});assert.equal(zero.offcuts.length,0);assert.equal(zero.cutOperations.length,0);independentCheck(zero);
  const b=structuredClone(base()),original=stock(b);
  for(const r of b.schedule){r.cutContourExact=[...r.cutContourExact.slice(2),...r.cutContourExact.slice(0,2)].reverse();r.cut_contour=r.cutContourExact.map(p=>p.map(q=>Number(q.n)/Number(q.d)));}
  for(const r of b.drawings[0].sheets){r.cutContourExact.reverse();r.keptPolygon.reverse();}
  const changed=stock(b);assert.deepEqual(changed.schedule.map(r=>[r.globalPolygon,r.cutOperations,r.offcuts]),original.schedule.map(r=>[r.globalPolygon,r.cutOperations,r.offcuts]));
  for(const r of changed.schedule){near(area(r.globalPolygon),area(r.installedFootprint.polygon));assert.deepEqual(r.globalPolygon.map(([x,y])=>[x-r.origin.u,y]),r.installedFootprint.polygon);}
});

test('corrupted snapshots reject before emitting ledger: ids, contours, lengths, data trees',()=>{
  const mutations=[s=>s.schedule[1].id=s.schedule[0].id,s=>s.drawings[0].sheets.pop(),s=>s.schedule[0].cutContourExact.pop(),s=>s.schedule[0].cutContourExact[1][0].n='NaN',s=>s.schedule[0].requiredLengthExact.n='3999',s=>s.schedule[0].lengthExact.n='3999',s=>s.schedule[0].origin.u=-1,s=>s.schedule[0].retainedAreaMm2=1,s=>s.schedule[0].widthMm=1100,s=>s.drawings[0].sheets[0].keptPolygon[0][0]=NaN,s=>s.input.grossWidthMm='Infinity',s=>s.schedule[0].cutContourExact=[s.schedule[0].cutContourExact[0],s.schedule[0].cutContourExact[2],s.schedule[0].cutContourExact[1],...s.schedule[0].cutContourExact.slice(3)],s=>s.survey={},s=>s.joints=[{}]];
  for(const mutate of mutations){const s=structuredClone(base());mutate(s);assert.throws(()=>stock(s),undefined,String(mutate));}
  for(const value of [null,{},NaN,Infinity,[],{kind:'TRAPEZOID_DRAFT'}])assert.throws(()=>stock(value));
});

test('S19 existing rectangular adapter and connected scope remain independent',()=>{
  const roof={...structuredClone(connectedDefaults),stepMm:'10'},r=calculateCoverLayout({roof,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(roof,'0','0'),rows:{mode:'WHOLE',endLapMm:'200',maxParts:'4',metalJoint:'UNKNOWN'}}),s=withStandardSheets(r);
  assert.deepEqual([s.metrics.blankCount,s.metrics.runningLengthMm,s.metrics.grossAreaMm2],[22,132000,151800000]);assert.throws(()=>stock(r),/трапециевидного/);assert.throws(()=>withStandardSheets(base()),/два прямоугольных/);
});
