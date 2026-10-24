import test from 'node:test';
import assert from 'node:assert/strict';
import {templateInput,calculateMultiSlopePreview} from '../poc/multi-slope-preview.mjs';
import {connectedDefaults,calculateConnectedRoofDraft} from './connected-roof-draft.mjs';

for(const [template,params] of [['S11',{L:12000,W:8001,h:3000,a:3000}],['S13',{L:12001,W:8001,h:3000}]]){
  test(template+': exact half millimetres reach the connected sheet schedule',()=>{
    const input=templateInput(template,params),chart=calculateMultiSlopePreview(input);
    assert.equal(chart.validation.coverageProven,true);
    const raw={...structuredClone(connectedDefaults),template,params:Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)]))};
    const before=JSON.stringify(raw),s=calculateConnectedRoofDraft(raw);
    assert.equal(JSON.stringify(raw),before);assert.deepEqual(s.geometryInput,input);
    assert.equal(s.validation.materialBalanceProven,true);assert.equal(s.orderExportAllowed,false);
    assert.ok(s.schedule.some(r=>r.cuts.some(c=>c.edge==='DIAGONAL')));
  });
}

test('internal half-mm coordinates never admit fractional user dimensions',()=>{
  for(const template of ['S11','S13'])for(const [key,value]of [['W',8000.5],['L',12000.25],['h',3000.1]]){
    const params=template==='S11'?{L:12000,W:8001,h:3000,a:3000}:{L:12001,W:8001,h:3000};params[key]=value;
    assert.equal(templateInput(template,params).templateError,'INVALID_TEMPLATE_DIMENSION');
    const raw={...structuredClone(connectedDefaults),template,params:Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)]))};assert.throws(()=>calculateConnectedRoofDraft(raw));
  }
});

test('half-mm charts keep topology/planarity and grid refusals',()=>{
  const base=()=>templateInput('S11',{L:12000,W:8001,h:3000,a:3000});
  for(const edit of [x=>{x.model.vertices.R1[2]+=.5;},x=>{x.model.faces[1].reverse();},x=>{x.model.vertices.R0[1]+=.25;},x=>{x.model.vertices.R0[1]=NaN;}]){
    const input=base();edit(input);const result=calculateMultiSlopePreview(input);assert.equal(result.summary,null);assert.equal(result.orderExportAllowed,false);assert.equal(result.validation.coverageProven,false);
  }
});
