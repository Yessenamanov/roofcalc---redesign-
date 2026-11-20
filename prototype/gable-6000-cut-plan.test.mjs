import assert from 'node:assert/strict';
import test from 'node:test';
import {planGable6000} from './gable-6000-cut-plan.mjs';

const example={eaveMm:12400,slopeMm:6400,workingWidthMm:1000,grossWidthMm:1100,endLapMm:100,kerfMm:3};
test('13 strips per slope, no pairing: 29 source sheets; 11 + 11 + 4 dobór strips',()=>{
  const p=planGable6000(example);
  assert.equal(p.rowsPerSlope,13); assert.equal(p.fullRowsPerSlope,12);
  assert.equal(p.edgeCoverMm,300); assert.equal(p.edgeBlankWidthMm,400);
  assert.equal(p.mainSourceCount,26); assert.equal(p.upperPieceCount,26);
  assert.equal(p.upperLengthMm,500); assert.equal(p.upperPerSource,11);
  assert.deepEqual(p.upperSources.map(x=>x.pieces),[11,11,4]);
  assert.deepEqual(p.upperSources.map(x=>x.leftoverLengthMm),[467,467,3988]);
  assert.equal(p.purchasedSourceCount,29);
});
test('explicitly allowed paired narrow cuts reduce total to 28 without lifting DRAFT gates',()=>{
  const p=planGable6000({...example,allowPairedEdgeCut:true});
  assert.equal(p.pairedEdge,true);assert.equal(p.mainSourceCount,25);
  assert.equal(p.upperSourceCount,3);assert.equal(p.purchasedSourceCount,28);
  assert.equal(p.purchasedRunningLengthMm,168000);
  assert.equal(p.offcutReuseAllowed,false);assert.equal(p.orderExportAllowed,false);
});
test('cannot claim 28 when two side strips do not fit gross width',()=>{
  const p=planGable6000({...example,eaveMm:12600,allowPairedEdgeCut:true});
  assert.equal(p.pairedEdgeFits,false);assert.equal(p.purchasedSourceCount,29);
});
test('exact working-width multiple has no invented narrow strip',()=>{
  const p=planGable6000({...example,eaveMm:12000,allowPairedEdgeCut:true});
  assert.equal(p.narrowEdge,false);assert.equal(p.purchasedSourceCount,27);
});
test('no joint, no dobór for a slope shorter than stock length',()=>{
  const p=planGable6000({...example,slopeMm:5900,allowPairedEdgeCut:true});
  assert.equal(p.upperSourceCount,0);assert.equal(p.purchasedSourceCount,25);
});
test('reject missing overlap and overlong single-joint job',()=>{
  assert.throws(()=>planGable6000({...example,slopeMm:6500,endLapMm:0}),/нахлёст/);
  assert.throws(()=>planGable6000({...example,slopeMm:11999,endLapMm:1000}),/больше одного/);
});
