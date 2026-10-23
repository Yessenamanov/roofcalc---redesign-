import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateRequiredCover as calculate,boundaryFromEave,RequiredCoverInputError} from './required-cover.mjs';
import {calculateConnectedRoofDraft,connectedDefaults,connectedTemplates} from './connected-roof-draft.mjs';

const input=(id='S19',params={})=>({...connectedDefaults,template:id,params:Object.fromEntries(Object.entries({...connectedTemplates.find(t=>t.id===id).defaults,...params}).map(([k,v])=>[k,String(v)]))});
const boundary=(raw,eave='0',ridge='0')=>({faces:Object.fromEntries(calculateConnectedRoofDraft(raw).drawings.map(d=>[d.faceId,{eaveMm:eave,ridgeMm:ridge}]))});
const near=(actual,expected,bound=1e-6)=>assert.ok(Math.abs(actual-expected)<=bound,`${actual} != ${expected} (bound ${bound})`);
const area=p=>Math.abs(p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length];return sum+a[0]*b[1]-b[0]*a[1];},0))/2;
for(const def of connectedTemplates){
  test(def.id+': zero boundary identity preserves measured geometry, topology, immutable input',()=>{
    const raw=input(def.id),b=boundary(raw),before=structuredClone({raw,b}),base=calculateConnectedRoofDraft(raw),r=calculate(raw,b);
    assert.deepEqual(r.geometryInput,base.geometryInput);assert.deepEqual(r.edges,base.edges);
    for(let i=0;i<r.drawings.length;i++){
      assert.deepEqual(r.drawings[i].coverPolygon,base.drawings[i].coverPolygon);
      assert.deepEqual(r.drawings[i].measuredPolygon,base.drawings[i].coverPolygon);
      assert.deepEqual(r.drawings[i].cover,base.drawings[i].cover);
    }
    assert.deepEqual({raw,b},before);assert.equal(r.metrics.roofAreaMm2,r.metrics.coverAreaMm2);
    assert.equal(r.orderExportAllowed,false);assert.equal(r.status,'DRAFT');assert.equal(r.factoryStatus,'UNVERIFIED_PROFILE');
    assert.ok(Object.isFrozen(r.drawings[0].coverPolygon[0]));assert.ok(Object.isFrozen(r.input.boundary.faces.F1));
    assert.ok(r.validation.sharedTopologyProven);assert.ok(r.validation.originalGeometryPreserved);
  });
  test(def.id+': nonzero surface releases retain true HIP intersections and independent frustum areas',()=>{
    const raw=input(def.id),base=calculateConnectedRoofDraft(raw),b=boundaryFromEave(raw,'100','30'),r=calculate(raw,b);let independentArea=0;
    for(const d of r.drawings){
      const original=base.drawings.find(x=>x.faceId===d.faceId),H=original.cover.height,B=original.cover.width,
        upper=original.coverPolygon.filter(p=>p[1]>0),T=Math.max(...upper.map(p=>p[0]))-Math.min(...upper.map(p=>p[0])),
        e=Number(b.faces[d.faceId].eaveMm),setback=Number(b.faces[d.faceId].ridgeMm),lowerWidth=B+(B-T)*e/H,upperWidth=T+(B-T)*setback/H,
        expected=(lowerWidth+upperWidth)*(H+e-setback)/2;
      near(area(d.coverPolygon),expected,d.validation.numericAreaErrorBoundMm2);
      near(r.faces.find(f=>f.faceId===d.faceId).metrics.coverAreaMm2,expected,d.validation.numericAreaErrorBoundMm2);
      near(d.cover.y,-e,d.validation.numericLengthErrorBoundMm);near(d.cover.height,H+e-setback,d.validation.numericLengthErrorBoundMm);
      assert.deepEqual(d.measuredPolygon,original.coverPolygon);independentArea+=expected;
    }
    near(r.metrics.coverAreaMm2,independentArea,r.validation.numericAreaErrorBoundMm2);
    assert.ok(r.metrics.coverAreaMm2>r.metrics.roofAreaMm2);
    for(const edge of r.sharedEdges.filter(e=>e.kind==='HIP')){
      const a=edge.eaveEndpoints3D[0],b=edge.eaveEndpoints3D[1];
      near(Math.hypot(...a.map((x,i)=>x-b[i])),0,edge.numericLengthErrorBoundMm);
      assert.ok(a[2]<0);assert.equal(edge.faceIds.length,2);
    }
    if(def.id==='S13')assert.equal(r.diagnostics.length,0);
    else assert.ok(r.diagnostics.some(d=>d.code==='INTENTIONAL_RIDGE_SETBACK'));
  });
}
test('S19 independent per-face boundaries are allowed and eave is measured on the surface',()=>{
  const raw=input(),b=boundary(raw);b.faces.F1={eaveMm:'50',ridgeMm:'30'};b.faces.F2={eaveMm:'125.5',ridgeMm:'0'};
  const base=calculateConnectedRoofDraft(raw),r=calculate(raw,b);
  near(r.faces[0].metrics.coverAreaMm2,12000*(base.drawings[0].cover.height+20));
  near(r.faces[1].metrics.coverAreaMm2,12000*(base.drawings[1].cover.height+125.5));
  near(r.drawings[0].cover.y,-50,r.validation.numericLengthErrorBoundMm);near(r.drawings[1].cover.y,-125.5,r.validation.numericLengthErrorBoundMm);
});
test('S11 explicit independent numeric oracle: 100 mm lateral releases lower all corner heights by 60 mm',()=>{
  const raw=input('S11'),b=boundaryFromEave(raw,'100'),r=calculate(raw,b);
  assert.equal(b.faces.F1.eaveMm,'100');near(Number(b.faces.F2.eaveMm),60*Math.SQRT2,1e-12);
  // Original h=3000, side surface H=5000: drop 100*3000/5000=60.
  // The side face has base 12000, ridge 6000, so extending 100 increases
  // its lower base by 6000*100/5000=120. End triangle H=3000 sqrt(2).
  near(r.faces[0].metrics.coverAreaMm2,(12120+6000)*5100/2,r.validation.numericAreaErrorBoundMm2);
  for(const edge of r.sharedEdges.filter(e=>e.kind==='HIP'))for(const point of edge.eaveEndpoints3D)near(point[2],-60,r.validation.numericLengthErrorBoundMm);
});
test('S11 incompatible equal surface releases fail instead of inventing a common HIP corner',()=>{
  const raw=input('S11');let caught;
  assert.throws(()=>calculate(raw,boundary(raw,'100')),e=>(caught=e,e instanceof RequiredCoverInputError&&e.status==='UNSUPPORTED'&&e.code==='INCOMPATIBLE_HIP_EAVES'));
  assert.ok(caught.compatibleBoundary);calculate(raw,caught.compatibleBoundary);
});
test('S12 changed asymmetric dimensions also obtain consistent shared 3D eave endpoints',()=>{
  const raw=input('S12',{L:14500,W:9300,r:3700,h:3111,a:2400,c:2700}),r=calculate(raw,boundaryFromEave(raw,'67.125','15.75'));
  for(const edge of r.sharedEdges.filter(e=>e.kind==='HIP'))assert.ok(edge.endpointDistanceMm<=edge.numericLengthErrorBoundMm);
});
test('independent 3D reconstruction of actual clipped polygons: eave corners lie on both original planes',()=>{
  const raw=input('S12'),r=calculate(raw,boundaryFromEave(raw,'72.125','22.75')),vertices=r.geometryInput.model.vertices,eaveCorners=new Map();
  for(const d of r.drawings){
    const ids=r.geometryInput.model.faces[Number(d.faceId.slice(1))-1],[a,b]=d.eave.map(id=>vertices[id]),u=b.map((x,i)=>x-a[i]),uLength=Math.hypot(...u),unitU=u.map(x=>x/uLength),
      top=ids.map(id=>vertices[id]).find(p=>p[2]>0),offset=top.map((x,i)=>x-a[i]),along=offset.reduce((s,x,i)=>s+x*unitU[i],0),up=offset.map((x,i)=>x-along*unitU[i]),upLength=Math.hypot(...up),unitUp=up.map(x=>x/upLength),
      reconstructed=d.coverPolygon.map(([x,y])=>a.map((value,i)=>value+x*unitU[i]+y*unitUp[i]));
    eaveCorners.set(d.faceId,reconstructed.filter((p,i)=>Math.abs(d.coverPolygon[i][1]+d.boundary.eaveMm)<=d.validation.numericLengthErrorBoundMm));
    assert.equal(eaveCorners.get(d.faceId).length,2);
    const normal=[u[1]*offset[2]-u[2]*offset[1],u[2]*offset[0]-u[0]*offset[2],u[0]*offset[1]-u[1]*offset[0]],normalLength=Math.hypot(...normal);
    for(const p of reconstructed)near(p.reduce((sum,value,i)=>sum+(value-a[i])*normal[i],0)/normalLength,0,d.validation.numericLengthErrorBoundMm);
  }
  for(const edge of r.edges.filter(e=>e.kind==='HIP')){
    const [left,right]=edge.faceIds.map(id=>eaveCorners.get(id)),nearest=Math.min(...left.flatMap(a=>right.map(b=>Math.hypot(...a.map((v,i)=>v-b[i])))));
    near(nearest,0,2*r.validation.numericLengthErrorBoundMm);
  }
});
test('ridge setbacks never invent a ridge on tent/triangular end faces',()=>{
  for(const id of ['S13','S20','S11','S12']){
    const raw=input(id),b=boundary(raw);b.faces.F2.ridgeMm='1';
    assert.throws(()=>calculate(raw,b),e=>e.status==='UNSUPPORTED'&&e.code==='RIDGE_NOT_PRESENT');
  }
});
test('different true ridge setbacks explicitly permit upper HIP truncation while preserving lower junctions',()=>{
  const raw=input('S11'),b=structuredClone(boundaryFromEave(raw,'100','30'));b.faces.F3.ridgeMm='70';
  const r=calculate(raw,b);assert.equal(r.diagnostics.filter(x=>x.code==='INTENTIONAL_RIDGE_SETBACK').length,2);
  assert.ok(r.sharedEdges.filter(e=>e.kind==='HIP').every(e=>e.policy.includes('PER_FACE_RIDGE_TRUNCATION')));
  assert.ok(r.drawings.filter(d=>d.boundary.ridgeApplicable).every(d=>d.coverPolygon.length===4));
});
test('empty/reversed cover rejected, even when eave expansion would leave a disconnected strip',()=>{
  const raw=input(),base=calculateConnectedRoofDraft(raw),b=boundary(raw,'100');b.faces.F1.ridgeMm=String(base.drawings[0].cover.height+1);
  assert.throws(()=>calculate(raw,b),e=>e.status==='UNSUPPORTED'&&e.code==='RIDGE_REMOVES_MEASURED_FACE');
});
test('strict boundary DTO rejects missing/extra faces, fields, malformed, negative and nonfinite values',()=>{
  const raw=input(),good=boundary(raw);
  const cases=[null,{},[],{faces:{}},{...good,extra:true},{faces:{...good.faces,F3:{eaveMm:'0',ridgeMm:'0'}}}];
  for(const value of ['-1','NaN','Infinity','1mm','','100001',1,null,{},'1e999','1e-999']){const b=structuredClone(good);b.faces.F1.eaveMm=value;cases.push(b);}
  const missing=structuredClone(good);delete missing.faces.F1.ridgeMm;cases.push(missing);
  const extra=structuredClone(good);extra.faces.F1.foo='0';cases.push(extra);
  for(const bad of cases)assert.throws(()=>calculate(raw,bad),e=>e instanceof RequiredCoverInputError&&e.status==='INVALID');
});
test('malicious accessors/cycles are rejected without executing getters',()=>{
  const raw=input(),b=boundary(raw);let calls=0;
  Object.defineProperty(b.faces.F1,'eaveMm',{get(){calls++;return '50';},enumerable:true});
  assert.throws(()=>calculate(raw,b),RequiredCoverInputError);assert.equal(calls,0);
  const cycle=boundary(raw);cycle.faces.F1.eaveMm=cycle;assert.throws(()=>calculate(raw,cycle),RequiredCoverInputError);
});
test('decimal/scientific surface dimensions retain their roundtrip precision without an installation epsilon',()=>{
  const raw=input('S13'),b=boundaryFromEave(raw,'1e-5'),r=calculate(raw,b);
  assert.ok(r.metrics.coverAreaMm2>r.metrics.roofAreaMm2);
  assert.ok(r.validation.numericLengthErrorBoundMm<1e-5);
  assert.ok(r.validation.arithmetic.includes('EXACT_RATIONAL'));
  const changed=structuredClone(b);changed.faces.F2.eaveMm=String(Number(changed.faces.F2.eaveMm)+0.0001);
  assert.throws(()=>calculate(raw,changed),e=>e.code==='INCOMPATIBLE_HIP_EAVES');
});
