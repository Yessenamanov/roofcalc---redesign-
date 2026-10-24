// Stage11 regression of the formerly rejected exact half-mm template centres.
// Stage10 characterization and original script are preserved in verification.
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {analyzeRoof} from '../poc/geometry.mjs';
import {templateDefinitions,templateInput,calculateMultiSlopePreview} from '../poc/multi-slope-preview.mjs';
import {connectedDefaults,calculateConnectedRoofDraft} from '../prototype/connected-roof-draft.mjs';

const cases=[];
for(const template of ['S11','S13']){
  const defaults=templateDefinitions.find(t=>t.id===template).defaults;
  const variations=[['baseline',{}],...Object.keys(defaults).flatMap(key=>[-1,1].map(delta=>[key+(delta>0?'+1':'-1'),{[key]:defaults[key]+delta}]))];
  for(const [variation,change]of variations){
    const params={...defaults,...change};
    const raw={...structuredClone(connectedDefaults),template,params:Object.fromEntries(Object.entries(params).map(([key,value])=>[key,String(value)]))};
    const before=JSON.stringify(raw),snapshot=calculateConnectedRoofDraft(raw);
    assert.equal(snapshot.orderExportAllowed,false);
    assert.equal(snapshot.validation.coverageProven,true);
    const result={accepted:true,blankCount:snapshot.metrics.blankCount,roofAreaMm2:snapshot.metrics.roofAreaMm2};
    assert.equal(JSON.stringify(raw),before,'Input must remain unchanged');
    cases.push({template,variation,input:raw,expectedRejection:false,result});
  }
}

function witness(template,params){
  const {L,W,h,a}=params;
  const vertices={E0:[0,0,0],E1:[L,0,0],E2:[L,W,0],E3:[0,W,0]};
  let faces;
  if(template==='S13'){
    vertices.A=[L/2,W/2,h];
    faces=[['E0','E1','A'],['E1','E2','A'],['E2','E3','A'],['E3','E0','A']];
  }else{
    vertices.R0=[a,W/2,h];vertices.R1=[L-a,W/2,h];
    faces=[['E0','E1','R1','R0'],['E1','E2','R1'],['E2','E3','R0','R1'],['E3','E0','R0']];
  }
  const model={vertices,faces};
  const geometry=analyzeRoof(model,{evidence:{classification:'TEST_ONLY_EXACT'}});
  assert.equal(geometry.geometryStatus,'GEOMETRY_VALID');
  assert.equal(geometry.projectionCheck,'NO_OVERLAPS_SINGLE_BOUNDARY_DISK');
  assert.equal(geometry.orderExportAllowed,false);
  const eaves=[['E0','E1'],['E1','E2'],['E2','E3'],['E3','E0']];
  const chart=calculateMultiSlopePreview({model,eaves});
  assert.equal(chart.validation.coverageProven,true);
  assert.equal(chart.orderExportAllowed,false);
  const analyticAreaM2=(template==='S13'
    ?L*Math.hypot(W/2,h)+W*Math.hypot(L/2,h)
    :2*(L-a)*Math.hypot(W/2,h)+W*Math.hypot(a,h))/1e6;
  const [lo,hi]=geometry.numericBounds.areaM2;
  const arithmeticAllowance=8*Number.EPSILON*Math.max(1,analyticAreaM2);
  assert.ok(analyticAreaM2>=lo-arithmeticAllowance&&analyticAreaM2<=hi+arithmeticAllowance);
  return {template,params,model,geometryStatus:geometry.geometryStatus,projectionCheck:geometry.projectionCheck,
    areaM2:geometry.areaM2,analyticAreaM2,numericBounds:geometry.numericBounds,
    poc05:{status:chart.status,lastDiagnostic:chart.diagnostics.at(-1)},orderExportAllowed:false};
}
const witnesses=[witness('S11',{L:12000,W:8001,h:3000,a:3000}),witness('S13',{L:12001,W:8001,h:3000})];
const report={status:'EXACT_HALF_MM_REGRESSION_PASS',cases,witnesses,
  summary:{cases:cases.length,accepted:cases.filter(c=>c.result.accepted).length,rejected:cases.filter(c=>!c.result.accepted).length,validFractionalWitnesses:witnesses.length}};
const out=resolve(process.argv[2]??'verification/stage11/odd-millimeters.json');
await mkdir(resolve(out,'..'),{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report.summary,report:out},null,2));
