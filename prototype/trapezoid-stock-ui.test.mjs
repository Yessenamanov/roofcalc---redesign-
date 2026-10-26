import test from 'node:test';
import assert from 'node:assert/strict';
import {trapezoidMarkingDimension as marking} from './trapezoid-stock-ui.mjs';

test('marking distinguishes exact millimetres from rounded rational coordinates',()=>{
  const compact=s=>s.replaceAll('\u00a0','');
  assert.equal(compact(marking({n:'2000500',d:'999'})),'≈2002,5 мм');
  assert.equal(marking({n:'500',d:'1'}),'500 мм');
  assert.equal(marking({n:'1',d:'10'}),'0,1 мм');
  assert.equal(marking({n:'20000000000000001',d:'10000000000000000'}),'≈2 мм');
});

test('a positive sub-resolution endpoint is never labelled zero millimetres',()=>{
  for(const denominator of ['21','1000','9999999999999999999999999999999999']){
    assert.equal(marking({n:'1',d:denominator}),'менее 0,1 мм');
  }
  assert.equal(marking({n:'0',d:'1'}),'0 мм');
});
