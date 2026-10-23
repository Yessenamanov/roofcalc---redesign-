import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {analyzeFace,analyzeRoof,assessMeasurement,rectanglePair,trueLength,
  stripMaximum,trapezoid,widthRemnants,rectangleDiagonal} from './geometry.mjs';

const positives=JSON.parse(readFileSync(new URL('../ROOF_GEOMETRY_ORACLES.json',import.meta.url),'utf8')).positives;
const negatives=JSON.parse(readFileSync(new URL('../ROOF_TEST_CONTRACT.json',import.meta.url),'utf8')).cases;
const get=id=>structuredClone(positives.find(f=>f.id===id));
const evidence={classification:'TEST_ONLY_EXACT'};
const roof=model=>analyzeRoof(model,{evidence});
function close(actual,expected,epsilon=1e-6) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual-expected)<=epsilon,`${actual} != ${expected}; epsilon=${epsilon}`);
}
function gated(r) {
  assert.equal(r.orderExportAllowed,false);
  assert.notEqual(r.orderStatus,'VERIFIED_LAYOUT');
  assert.ok(['GEOMETRY_VALID','DRAFT','INVALID'].includes(r.geometryStatus));
  return r;
}
function rejected(r,status,code) {
  gated(r);assert.equal(r.geometryStatus,status);assert.equal(r.diagnostic,code);
}

for(const f of positives.filter(f=>f.input)) test(`${f.id} mathematical oracle / no order export`,()=>{
  const i=f.input,e=f.expected;
  let r;
  switch(f.kind) {
    case 'TWO_INDEPENDENT_RECTANGLES': r=rectanglePair(i.ridgeSpanMm,i.onSlopeLengthsMm,i.TEST_ONLY_EffectiveWidthMm);break;
    case 'TRUE_LENGTH': r=trueLength(i.horizontalRunMm,i.riseMm);break;
    case 'TRIANGLE_STRIP':
      r=stripMaximum(i.verticesUvMm,i.stripUMm);
      close(stripMaximum(i.verticesUvMm,[i.stripUMm[1]/2,i.stripUMm[1]/2+1e-9]).maximumRequiredVmm,e.midpointVmm,1e-6);
      assert.ok(r.maximumRequiredVmm>e.midpointVmm);break;
    case 'TRAPEZOID': r=trapezoid(i.verticesUvMm);break;
    case 'WIDTH_MISMATCH': r=widthRemnants(i.bottomWidthMm,i.topWidthMm,i.testOnlyStripWidthMm,i.firstFiveStrips);break;
    case 'RECTANGLE_DIAGONAL': r=rectangleDiagonal(i.widthMm,i.heightMm,i.measuredDiagonalMm);break;
    default: assert.fail(`Unimplemented positive kind ${f.kind}`);
  }
  gated(r);
  for(const [key,value] of Object.entries(e)) if(key!=='midpointVmm') close(r[key],value);
  if(f.id==='S06') rejected(r,'DRAFT','MEASUREMENT_UNCERTAINTY_UNKNOWN');
});

const connected=positives.filter(f=>f.kind==='CONNECTED_ROOF_3D');
for(const f of connected) {
  test(`${f.id} area, local planes, incidence, no overlaps or holes`,()=>{
    const r=gated(roof(f));
    assert.equal(r.geometryStatus,'GEOMETRY_VALID',JSON.stringify(r));
    assert.equal(r.orderStatus,'UNVERIFIED_PROFILE');
    for(const [key,value] of Object.entries(f.expected)) close(r[key],value);
    assert.equal(r.projectionCheck,'NO_OVERLAPS_SINGLE_BOUNDARY_DISK');
    for(let k=0;k<r.faces.length;k++) {
      const face=r.faces[k];close(face.areaM2,face.localAreaM2);
      const {origin,u,v,normal}=face.localFrame;
      close(Math.hypot(...u),1);close(Math.hypot(...v),1);close(Math.hypot(...normal),1);
      close(u.reduce((s,x,i)=>s+x*v[i],0),0);
      face.localUvMm.forEach(([a,b],index)=>{
        const p=f.vertices[f.faces[k][index]];
        p.forEach((x,i)=>close(origin[i]+a*u[i]+b*v[i],x));
      });
    }
    console.log(JSON.stringify({oracle:f.id,geometryStatus:r.geometryStatus,areaM2:r.areaM2,
      projectedAreaM2:r.projectedAreaM2,faceCount:r.faceCount,vertexCount:r.vertexCount,
      edgeCount:r.edgeCount,interiorEdgeCount:r.interiorEdgeCount,exteriorEdgeCount:r.exteriorEdgeCount,
      projectionCheck:r.projectionCheck,orderExportAllowed:r.orderExportAllowed}));
  });
  for(const mode of ['translate','rotate90']) test(`${f.id} metamorphic ${mode}`,()=>{
    const m=structuredClone(f);
    m.vertices=Object.fromEntries(Object.entries(m.vertices).map(([id,[x,y,z]])=>[
      id,mode==='translate'?[x+237,y-451,z+991]:[-y,x,z]]));
    const before=roof(f),after=gated(roof(m));
    assert.equal(after.geometryStatus,'GEOMETRY_VALID');
    for(const key of Object.keys(f.expected)) close(after[key],before[key]);
    for(let k=0;k<m.faces.length;k++) {
      close(after.faces[k].areaM2,before.faces[k].areaM2);
      const ids=m.faces[k];
      ids.forEach((id,j)=>{
        const q=ids[(j+1)%ids.length];
        close(Math.hypot(...m.vertices[id].map((x,i)=>x-m.vertices[q][i])),
          Math.hypot(...f.vertices[id].map((x,i)=>x-f.vertices[q][i])));
      });
    }
  });
  test(`${f.id} deterministic and input remains unchanged`,()=>{
    const before=structuredClone(f);const a=roof(f),b=roof(f);
    assert.deepEqual(a,b);assert.deepEqual(f,before);
  });
}

const included=['S08','S14','S15','S16','S18A','S18B','M01','M02','M03','M05'];
for(const id of included) test(`${id} constraint diagnostic from JSON input`,()=>{
  const f=negatives.find(f=>f.id===id),before=structuredClone(f);
  const r=assessMeasurement(f.rule,f.input);
  rejected(r,f.expected.candidate_status,f.expected.diagnostic);
  if(id==='M01') assert.deepEqual(r.compatibleWidthIntersectionMm,f.expected.compatible_width_intersection_mm);
  if(id==='M05') {
    close(r.conditionalAreaM2,f.expected.conditional_area_m2);
    assert.equal(r.conditionalAreaRequires,'PERPENDICULAR_TRUE_PLANE_ALTITUDE');
  }
  assert.deepEqual(f,before);
});

test('S19 distinct true slope lengths; S20 exactly three connected faces',()=>{
  const f=get('S19'),r=roof(f);
  const lengths=f.faces.map(ids=>{
    const p=f.vertices[ids[0]],q=f.vertices[ids[ids.length-1]];
    return Math.hypot(...q.map((x,i)=>x-p[i]));
  });
  assert.notEqual(lengths[0],lengths[1]);assert.notEqual(r.faces[0].areaM2,r.faces[1].areaM2);
  assert.equal(roof(get('S20')).faceCount,3);
});

const faceMutations=[
  ['zero area',[[0,0,0],[1,0,0],[2,0,0]],'ZERO_AREA_FACE'],
  ['repeat coordinate',[[0,0,0],[1,0,0],[0,0,0]],'REPEATED_VERTEX'],
  ['self intersection',[[0,0,0],[2,2,0],[0,2,0],[2,0,0]],'SELF_INTERSECTION'],
  ['nonparallel quadrilateral',[[0,0,0],[6,0,0],[5,4,0],[1,3,0]],'UNSUPPORTED_QUADRILATERAL'],
  ['concave quadrilateral',[[0,0,0],[6,0,0],[2,1,0],[0,4,0]],'UNSUPPORTED_NONCONVEX_FACE'],
];
for(const [name,points,code] of faceMutations) test(`mutation face ${name}`,()=>rejected(analyzeFace(points),'INVALID',code));

const roofMutations=[
  ['repeat vertex ID',m=>{m.faces[0][1]=m.faces[0][0];},'REPEATED_VERTEX'],
  ['same shared direction',m=>{m.faces[1].reverse();},'SHARED_EDGE_DIRECTION_CONFLICT'],
  ['three incident faces',m=>{m.faces=[m.faces[0],m.faces[1],m.faces[0]];},'NON_MANIFOLD_EDGE'],
  ['unknown vertex',m=>{m.faces[0][0]='MISSING';},'UNKNOWN_VERTEX'],
  ['NaN',m=>{m.vertices.E0[0]=NaN;},'NON_FINITE_COORDINATE'],
  ['Infinity',m=>{m.vertices.E0[0]=Infinity;},'NON_FINITE_COORDINATE'],
];
for(const [name,mutate,code] of roofMutations) test(`mutation roof ${name}`,()=>{
  const m=get('S19');mutate(m);rejected(roof(m),'INVALID',code);
});

test('mutation positive plan overlap across opposite shared edge',()=>{
  const m={vertices:{A:[0,0,0],B:[4,0,0],C:[0,4,0],D:[1,1,1]},faces:[['A','B','C'],['B','A','D']]};
  rejected(roof(m),'INVALID','POSITIVE_PROJECTION_OVERLAP');
});
test('mutation shift one observation of shared vertex by 50 mm',()=>{
  const m=get('S19'),p=[...m.vertices.R0];p[0]+=50;
  rejected(analyzeRoof(m,{evidence,observations:[{vertexId:'R0',coordinates:p}]}),'INVALID','SHARED_VERTEX_CONFLICT');
});
test('mutation missing physical orientation and missing provenance',()=>{
  const m=get('S19');
  rejected(analyzeRoof(m),'DRAFT','MEASUREMENT_PROVENANCE_UNKNOWN');
  const measured={path:'C',origin:'measured',method:'survey_3d',source:'synthetic control',uncertaintyMm:0,independentControl:true};
  rejected(analyzeRoof(m,{evidence:measured}),'DRAFT','KEY_ORIENTATION_UNKNOWN');
  rejected(analyzeRoof(m,{evidence:{...measured,orientationKnown:true,uncertaintyMm:1}}),'DRAFT','MEASUREMENT_GEOMETRY_NOT_PROVEN');
});
test('mutation negative length, NaN and Infinity',()=>{
  for(const value of [-1,NaN,Infinity]) {
    rejected(trueLength(value,2),'INVALID','INVALID_LENGTH');
    rejected(rectanglePair(10,[5,value],1),'INVALID','INVALID_LENGTH');
  }
});
test('missing critical lengths stay DRAFT rather than zero or conflict',()=>{
  for(const value of [null,undefined]) {
    rejected(trueLength(value,2),'DRAFT','MISSING_LENGTH');
    rejected(rectanglePair(10,[5,value],1),'DRAFT','MISSING_LENGTH');
    rejected(rectangleDiagonal(10,5,value),'DRAFT','MISSING_LENGTH');
  }
});
test('finite inputs with overflowing derived results cannot return valid geometry',()=>{
  rejected(rectanglePair(1e308,[1e308,1e308],1),'INVALID','NUMERIC_RANGE');
  rejected(trueLength(Number.MAX_VALUE,Number.MAX_VALUE),'INVALID','NUMERIC_RANGE');
  rejected(rectangleDiagonal(Number.MAX_VALUE,Number.MAX_VALUE,1),'INVALID','NUMERIC_RANGE');
});
test('mutation disconnected faces',()=>{
  rejected(roof({vertices:{A:[0,0,0],B:[2,0,0],C:[0,2,1],D:[10,0,0],E:[12,0,0],F:[10,2,1]},
    faces:[['A','B','C'],['D','E','F']]}),'INVALID','DISCONNECTED_FACES');
});
test('mutation hole: four conforming trapezoids surrounding an empty square',()=>{
  const m={vertices:{A:[0,0,0],B:[12,0,0],C:[12,12,0],D:[0,12,0],a:[4,4,0],b:[8,4,0],c:[8,8,0],d:[4,8,0]},
    faces:[['A','B','b','a'],['B','C','c','b'],['C','D','d','c'],['D','A','a','d']]};
  rejected(roof(m),'INVALID','PLAN_HOLE_OR_MULTIPLE_BOUNDARIES');
});
test('exact coplanarity rejects tiny nonzero perturbation without epsilon',()=>{
  rejected(analyzeFace([[0,0,0],[12,0,0],[12,8,0],[0,8,Number.MIN_VALUE]]),'INVALID','NON_COPLANAR_FACE');
});
test('fractional exact rectangle and explicit parallelogram classification',()=>{
  assert.equal(analyzeFace([[0,0,0],[0.5,0,0],[0.5,0.25,0],[0,0.25,0]]).shape,'RECTANGLE');
  const p=[[0,0,0],[6,0,0],[7,4,0],[1,4,0]];
  rejected(analyzeFace(p),'DRAFT','PARALLELOGRAM_REQUIRES_EXPLICIT_TRAPEZOID');
  assert.equal(analyzeFace(p,{declaredShape:'TRAPEZOID'}).geometryStatus,'GEOMETRY_VALID');
});
test('strip extrema include first/last boundaries and internal apex',()=>{
  const {verticesUvMm:p}=get('S03').input;
  close(stripMaximum(p,[0,1]).maximumRequiredVmm,2);
  close(stripMaximum(p,[5900,6000]).maximumRequiredVmm,100);
  close(stripMaximum(p,[1900,2100]).maximumRequiredVmm,4000);
});
test('measurement diagnostics respond to changed inputs rather than fixture IDs',()=>{
  const edge=structuredClone(negatives.find(f=>f.id==='S08').input);edge.edge_b_mm=edge.edge_a_mm;
  rejected(assessMeasurement('shared_edge_consistency',edge),'DRAFT','GEOMETRY_NOT_UNIQUE');
  const vertex=structuredClone(negatives.find(f=>f.id==='S15').input);vertex.shared_vertex_observations_z_mm[1]=vertex.shared_vertex_observations_z_mm[0];
  rejected(assessMeasurement('shared_vertex_z',vertex),'DRAFT','GEOMETRY_NOT_UNIQUE');
  const m=structuredClone(negatives.find(f=>f.id==='M02').input);m.upper_width_mm=m.lower_width_mm;m.x_offset_mm=0;
  rejected(assessMeasurement('rectangle_or_trapezoid',m),'DRAFT','GEOMETRY_NOT_UNIQUE');
});
test('fixture inventory: every negative is either implemented or explicitly out of scope',()=>{
  const excluded=['S07','S09','S10','S17A','S17B','M04'];
  assert.deepEqual(negatives.map(f=>f.id).sort(),[...included,...excluded].sort());
  console.log(`NOT_RUN_OUT_OF_SCOPE: ${excluded.join(', ')}`);
});

const realEvidence={path:'C',origin:'measured',method:'survey_3d',source:'synthetic regression control',
  uncertaintyMm:0,orientationKnown:true,independentControl:true};
test('Corrective 01 provenance: reject blank, unknown and incorrectly typed fields',()=>{
  const malformed=[
    ...['source','method'].flatMap(key=>['','  ','UNKNOWN',' UNKNOWN ',null,undefined,42].map(value=>({[key]:value}))),
    ...['','  ','UNKNOWN','invented',null,undefined,42,'assumed'].map(origin=>({origin})),
    ...['','D','UNKNOWN',null,undefined,1].map(path=>({path})),
  ];
  for(const fields of malformed) {
    rejected(analyzeRoof(get('S19'),{evidence:{...realEvidence,...fields}}),'DRAFT','MEASUREMENT_PROVENANCE_UNKNOWN');
  }
});
test('Corrective 01 provenance: orientation and control require boolean true',()=>{
  // APPROVED EXPECTATION MIGRATION: malformed flags differ from false/absence.
  for(const value of ['false','true',1,{},[],null,undefined]) {
    rejected(analyzeRoof(get('S19'),{evidence:{...realEvidence,orientationKnown:value}}),'DRAFT','INVALID_ORIENTATION_KNOWN_FLAG');
    rejected(analyzeRoof(get('S19'),{evidence:{...realEvidence,independentControl:value}}),'DRAFT','INVALID_INDEPENDENT_CONTROL_FLAG');
  }
  for(const value of [false]) {
    rejected(analyzeRoof(get('S19'),{evidence:{...realEvidence,orientationKnown:value}}),'DRAFT','KEY_ORIENTATION_UNKNOWN');
    rejected(analyzeRoof(get('S19'),{evidence:{...realEvidence,independentControl:value}}),'DRAFT','MEASUREMENT_GEOMETRY_NOT_PROVEN');
  }
  const {orientationKnown,...withoutOrientation}=realEvidence;
  const {independentControl,...withoutControl}=realEvidence;
  rejected(analyzeRoof(get('S19'),{evidence:withoutOrientation}),'DRAFT','KEY_ORIENTATION_UNKNOWN');
  rejected(analyzeRoof(get('S19'),{evidence:withoutControl}),'DRAFT','MEASUREMENT_GEOMETRY_NOT_PROVEN');
});
test('Corrective 01 provenance: permitted enums and trimmed nonempty text remain usable',()=>{
  for(const path of ['A','B','C']) for(const origin of ['measured','documented_plan','derived']) {
    const r=gated(analyzeRoof(get('S19'),{evidence:{...realEvidence,path,origin,source:' control ',method:' survey_3d '}}));
    assert.equal(r.geometryStatus,'GEOMETRY_VALID');
  }
  const r=gated(roof(get('S19')));
  assert.equal(r.evidenceClassification,'TEST_ONLY_EXACT');
  assert.equal(r.orderStatus,'UNVERIFIED_PROFILE');
});
test('Corrective 01 width remnants: negative is invalid; zero remains valid',()=>{
  for(const widths of [[1000,1000],[1000,1200],[1200,1000]]) {
    rejected(widthRemnants(...widths,1100,1),'INVALID','NEGATIVE_WIDTH_REMNANT');
  }
  const zero=gated(widthRemnants(1100,1100,1100,1));
  assert.equal(zero.geometryStatus,'GEOMETRY_VALID');
  assert.equal(zero.bottomRemnantMm,0);assert.equal(zero.topRemnantMm,0);
});
test('Corrective 01 strip: touching vertex, touching edge and empty intersection have zero area',()=>{
  const triangle=[[0,0],[1000,0],[500,1000]];
  for(const interval of [[1000,2000],[-1000,0],[2000,3000]]) {
    rejected(stripMaximum(triangle,interval),'INVALID','STRIP_ZERO_AREA_INTERSECTION');
  }
  rejected(stripMaximum([[0,0],[1000,0],[1000,1000],[0,1000]],[1000,2000]),'INVALID','STRIP_ZERO_AREA_INTERSECTION');
});
test('Corrective 01 strip: clipped polygon determines maximum in both windings',()=>{
  const p=[[0,0],[1000,0],[500,1000]];
  for(const points of [p,[...p].reverse()]) {
    for(const [interval,expected] of [[[100,200],400],[[800,900],400],[[400,600],1000],[[-100,100],200]]) {
      const r=gated(stripMaximum(points,interval));
      assert.equal(r.geometryStatus,'GEOMETRY_VALID');close(r.maximumRequiredVmm,expected);
    }
  }
});
test('Corrective 01 measurements: missing critical dimensions are DRAFT',()=>{
  const cases=[
    ['rectangle_or_trapezoid',{lower_width_mm:6000,upper_width_mm:6000,height_mm:4000,x_offset_mm:0},
      ['lower_width_mm','upper_width_mm','height_mm','x_offset_mm']],
    ['triangle_vertex_not_located',{base_mm:11300,altitude_mm:6850},['base_mm','altitude_mm']],
  ];
  for(const [rule,input,fields] of cases) for(const key of fields) for(const value of [null,undefined,'UNKNOWN']) {
    rejected(assessMeasurement(rule,{...input,[key]:value}),'DRAFT','MISSING_MEASUREMENT');
  }
});
test('Corrective 01 measurements: explicit invalid dimensions stay INVALID',()=>{
  const cases=[
    ['rectangle_or_trapezoid',{lower_width_mm:6000,upper_width_mm:6000,height_mm:4000,x_offset_mm:0},
      ['lower_width_mm','upper_width_mm','height_mm'],'INVALID_MEASUREMENT'],
    ['triangle_vertex_not_located',{base_mm:11300,altitude_mm:6850},['base_mm','altitude_mm'],'INVALID_LENGTH'],
  ];
  for(const [rule,input,fields,code] of cases) for(const key of fields) for(const value of [0,-1,NaN,Infinity]) {
    rejected(assessMeasurement(rule,{...input,[key]:value}),'INVALID',code);
  }
  // Offset is oriented, so zero and negative X are not invalid dimensions.
  rejected(assessMeasurement('rectangle_or_trapezoid',{
    lower_width_mm:6000,upper_width_mm:6000,height_mm:4000,x_offset_mm:-100,exact_measurements:true,
  }),'INVALID','DECLARED_RECTANGLE_REFUTED');
});
test('Corrective 01 face input: all four reported TypeErrors return diagnostics',()=>{
  const calls=[
    ()=>stripMaximum([null,[1,2],[2,1]],[0,1]),
    ()=>stripMaximum({a:1},[0,1]),
    ()=>trapezoid([null,[0,1],[1,1],[1,0]]),
    ()=>assessMeasurement('supported_face_shape',{shape_known:true,face_uv_mm:3}),
  ];
  for(const call of calls) {
    let r;assert.doesNotThrow(()=>{r=call();});
    rejected(r,'INVALID','INVALID_FACE_INPUT');
  }
});
test('Corrective 01 face input: absent contours stay DRAFT across UV entry points',()=>{
  for(const p of [null,undefined,'UNKNOWN']) {
    for(const r of [stripMaximum(p,[0,1]),trapezoid(p),assessMeasurement('supported_face_shape',{shape_known:true,face_uv_mm:p})]) {
      rejected(r,'DRAFT','ROOF_CONTOUR_UNKNOWN');
    }
  }
});
test('Corrective 01 face input: malformed and sparse contours cannot reach geometry calculations',()=>{
  for(const p of [3,{},'triangle',[],[[],[1,2],[2,1]],[[0,0,0],[1,2],[2,1]],new Array(3)]) {
    for(const r of [stripMaximum(p,[0,1]),trapezoid(p),assessMeasurement('supported_face_shape',{shape_known:true,face_uv_mm:p})]) {
      rejected(r,'INVALID','INVALID_FACE_INPUT');
    }
  }
});
test('Corrective 01 clipping does not mutate caller coordinates or strip bounds',()=>{
  const p=Object.freeze([[0,0],[1000,0],[500,1000]].map(point=>Object.freeze(point)));
  const interval=Object.freeze([100,200]);
  const r=gated(stripMaximum(p,interval));
  assert.equal(r.geometryStatus,'GEOMETRY_VALID');close(r.maximumRequiredVmm,400);
});

function diagnosticWithoutThrow(call,status,code) {
  let r;assert.doesNotThrow(()=>{r=call();});rejected(r,status,code);
}
const existingEvidence={...realEvidence,origin:'documented_plan',existingRoof:true};
test('Corrective 02 site measurement: explicit non-booleans cannot confirm a survey',()=>{
  for(const value of ['false','no','true',0,1,null,undefined,{},[]]) {
    diagnosticWithoutThrow(()=>analyzeRoof(get('S19'),{evidence:{...existingEvidence,currentSiteMeasurement:value}}),
      'DRAFT','INVALID_CURRENT_SITE_MEASUREMENT_FLAG');
  }
});
test('Corrective 02 existing roof: explicit non-booleans have a distinct diagnostic',()=>{
  for(const value of ['false','no','true',0,1,null,undefined,{},[]]) {
    diagnosticWithoutThrow(()=>analyzeRoof(get('S19'),{evidence:{...existingEvidence,existingRoof:value,currentSiteMeasurement:true}}),
      'DRAFT','INVALID_EXISTING_ROOF_FLAG');
  }
});
test('Corrective 02 site measurement: absent or false boolean stays unconfirmed',()=>{
  rejected(analyzeRoof(get('S19'),{evidence:existingEvidence}),'DRAFT','EXISTING_ROOF_NOT_REMEASURED');
  rejected(analyzeRoof(get('S19'),{evidence:{...existingEvidence,currentSiteMeasurement:false}}),'DRAFT','EXISTING_ROOF_NOT_REMEASURED');
});
test('Corrective 02 site measurement: actual boolean true permits exact controlled geometry',()=>{
  const r=gated(analyzeRoof(get('S19'),{evidence:{...existingEvidence,currentSiteMeasurement:true}}));
  assert.equal(r.geometryStatus,'GEOMETRY_VALID');assert.equal(r.orderStatus,'UNVERIFIED_PROFILE');
});
test('Corrective 02 synthetic marker cannot conceal malformed survey flags',()=>{
  rejected(analyzeRoof(get('S19'),{evidence:{...evidence,existingRoof:'true'}}),'DRAFT','INVALID_EXISTING_ROOF_FLAG');
  rejected(analyzeRoof(get('S19'),{evidence:{...evidence,currentSiteMeasurement:1}}),'DRAFT','INVALID_CURRENT_SITE_MEASUREMENT_FLAG');
});
test('Corrective 02 observations: malformed containers and holes are INVALID',()=>{
  for(const observations of [null,'observations',{},1,undefined,new Array(1)]) {
    diagnosticWithoutThrow(()=>analyzeRoof(get('S19'),{evidence,observations}),'INVALID','INVALID_OBSERVATIONS');
  }
});
test('Corrective 02 observations: malformed entries are INVALID',()=>{
  for(const observation of [null,{},[],1,'R0',{vertexId:'R0'},{coordinates:[0,0,0]},
    {vertexId:1,coordinates:[0,0,0]},{vertexId:'',coordinates:[0,0,0]}]) {
    diagnosticWithoutThrow(()=>analyzeRoof(get('S19'),{evidence,observations:[observation]}),'INVALID','INVALID_OBSERVATION_INPUT');
  }
});
test('Corrective 02 observations: malformed coordinate structures are INVALID',()=>{
  for(const coordinates of [null,undefined,3,{},[0,0],new Array(3),[0,,0]]) {
    diagnosticWithoutThrow(()=>analyzeRoof(get('S19'),{evidence,observations:[{vertexId:'R0',coordinates}]}),
      'INVALID','INVALID_OBSERVATION_INPUT');
  }
});
test('Corrective 02 observations: valid record is preserved; scalar missing coordinate is DRAFT',()=>{
  const m=get('S19'),observations=[{vertexId:'R0',coordinates:[...m.vertices.R0]}],before=structuredClone(observations);
  assert.equal(gated(analyzeRoof(m,{evidence,observations})).geometryStatus,'GEOMETRY_VALID');
  assert.deepEqual(observations,before);
  const coordinates=[...m.vertices.R0];coordinates[2]='UNKNOWN';
  rejected(analyzeRoof(m,{evidence,observations:[{vertexId:'R0',coordinates}]}),'DRAFT','MISSING_MEASUREMENT');
});
test('Corrective 02 analyzeFace: sparse outer arrays and coordinate arrays cannot throw',()=>{
  for(const points of [new Array(3),[[0,0,0],,[0,1,0]],[[0,0,0],[1,0,0],[0,,0]]]) {
    diagnosticWithoutThrow(()=>analyzeFace(points),'INVALID','INVALID_FACE_INPUT');
  }
});
test('Corrective 02 coplanarity measurement: sparse coordinates cannot throw',()=>{
  for(const points of [new Array(3),[[0,0,0],,[0,1,0]],[[0,0,0],[1,0,0],[0,,0]]]) {
    diagnosticWithoutThrow(()=>assessMeasurement('face_coplanarity',{vertices_mm:points}),'INVALID','INVALID_FACE_INPUT');
  }
});
test('Corrective 02 analyzeFace: malformed contours, options and declarations are rejected',()=>{
  const points=[[0,0,0],[1,0,0],[0,1,0]];
  for(const p of [3,{},'triangle',[null,[1,0,0],[0,1,0]]]) {
    diagnosticWithoutThrow(()=>analyzeFace(p),'INVALID','INVALID_FACE_INPUT');
  }
  for(const options of [null,3,'options',[]]) {
    diagnosticWithoutThrow(()=>analyzeFace(points,options),'INVALID','INVALID_FACE_OPTIONS');
  }
  for(const declaredShape of [null,undefined,3,false,'','PENTAGON']) {
    diagnosticWithoutThrow(()=>analyzeFace(points,{declaredShape}),'INVALID','INVALID_DECLARED_SHAPE');
  }
  rejected(analyzeFace(points,{declaredShape:'RECTANGLE'}),'INVALID','DECLARED_SHAPE_REFUTED');
});
test('Corrective 02 analyzeRoof: malformed model and options are rejected',()=>{
  for(const model of [3,'roof',[]]) diagnosticWithoutThrow(()=>roof(model),'INVALID','INVALID_ROOF_INPUT');
  for(const options of [null,3,'options',[]]) diagnosticWithoutThrow(()=>analyzeRoof(get('S19'),options),'INVALID','INVALID_ROOF_OPTIONS');
});
test('Corrective 02 analyzeRoof: vertex dictionary and coordinate structures are checked',()=>{
  for(const vertices of [3,'vertices',[],new Date(0)]) {
    diagnosticWithoutThrow(()=>roof({...get('S19'),vertices}),'INVALID','INVALID_VERTICES_INPUT');
  }
  for(const point of [null,3,{},[0,0],[0,,0]]) {
    const m=get('S19');m.vertices.R0=point;
    diagnosticWithoutThrow(()=>roof(m),'INVALID','INVALID_VERTEX_INPUT');
  }
});
test('Corrective 02 analyzeRoof: sparse faces and malformed vertex references are rejected',()=>{
  for(const faces of [3,'faces',{},new Array(2)]) {
    diagnosticWithoutThrow(()=>roof({...get('S19'),faces}),'INVALID','INVALID_FACES_INPUT');
  }
  for(const face of [null,{},['E0',,'R0'],['E0',1,'R0'],['E0','','R0']]) {
    const m=get('S19');m.faces[1]=face;
    diagnosticWithoutThrow(()=>roof(m),'INVALID','INVALID_FACE_INPUT');
  }
});
test('Corrective 02 declaredShapes: container, length, density and enum are mandatory when present',()=>{
  for(const declaredShapes of [3,null,undefined,'RECTANGLE',{},[],['RECTANGLE'],
    ['RECTANGLE','RECTANGLE','RECTANGLE'],['RECTANGLE','UNKNOWN'],['RECTANGLE',null],new Array(2),['RECTANGLE',]]) {
    diagnosticWithoutThrow(()=>roof({...get('S19'),declaredShapes}),'INVALID','INVALID_DECLARED_SHAPES');
  }
  rejected(roof({...get('S19'),declaredShapes:['TRIANGLE','RECTANGLE']}),'INVALID','DECLARED_SHAPE_REFUTED');
});
test('Corrective 02 missing required measurements stay DRAFT',()=>{
  for(const model of [undefined,null,'UNKNOWN',{}, {vertices:{}}]) {
    rejected(roof(model),'DRAFT','ROOF_CONTOUR_UNKNOWN');
  }
  // APPROVED EXPECTATION MIGRATION: explicit invalid structure precedes missing data.
  rejected(roof({faces:[]}),'INVALID','UNSUPPORTED_FACE_COUNT');
  rejected(roof({...get('S19'),vertices:{}}),'DRAFT','MISSING_MEASUREMENT');
  for(const value of [null,undefined,'UNKNOWN']) {
    rejected(analyzeFace(value),'DRAFT','ROOF_CONTOUR_UNKNOWN');
    rejected(analyzeFace([[0,0,0],[1,0,0],[0,value,0]]),'DRAFT','MISSING_MEASUREMENT');
    const m=get('S19');m.vertices.R0[2]=value;
    rejected(roof(m),'DRAFT','MISSING_MEASUREMENT');
  }
});
test('Corrective 02 all structures are checked before face geometry',()=>{
  const m=get('S19');m.vertices.E1=[...m.vertices.E0];
  // This first face is geometrically degenerate, but bad structures take priority.
  diagnosticWithoutThrow(()=>analyzeRoof(m,{evidence,observations:null}),'INVALID','INVALID_OBSERVATIONS');
  diagnosticWithoutThrow(()=>roof({...m,declaredShapes:3}),'INVALID','INVALID_DECLARED_SHAPES');
  m.faces[1]=['E2',,'R0'];
  diagnosticWithoutThrow(()=>roof(m),'INVALID','INVALID_FACE_INPUT');
});
for(const f of connected) test(`Corrective 02 ${f.id}: explicit shape declarations preserve the connected oracle`,()=>{
  const model=structuredClone(f);
  model.declaredShapes=model.faces.map(face=>face.length===3?'TRIANGLE':f.id==='S19'?'RECTANGLE':'TRAPEZOID');
  const before=structuredClone(model),r=gated(roof(model));
  assert.equal(r.geometryStatus,'GEOMETRY_VALID');
  for(const [key,value] of Object.entries(f.expected)) close(r[key],value);
  assert.deepEqual(model,before);
});

// Contract Corrective 03. Test tolerances below compare external mathematical
// oracles; they are not measurement tolerances or implementation epsilons.
const tri3=[[0,0,0],[1000,0,0],[0,1000,0]];
const tri2=tri3.map(p=>p.slice(0,2));
const trap2=[[0,0],[1000,0],[800,600],[100,600]];
const ruleInputs={
  shared_edge_consistency:{edge_a_mm:1000,edge_b_mm:1000,uncertainty_mm:0},
  shared_vertex_z:{shared_vertex_observations_z_mm:[-10,-10],uncertainty_mm:0},
  hip_ridge_coordinates_required:{ridge_start:[0,0,100],ridge_end:[100,0,100],eave_L_mm:1000,eave_W_mm:600,ridge_height_mm:100},
  face_coplanarity:{vertices_mm:tri3,uncertainty_mm:0},
  supported_face_shape:{face_uv_mm:tri2,shape_known:true},
  measurement_intervals_and_lateral_orientation:{lower_width_mm:1000,upper_width_mm:1000,lower_uncertainty_mm:0,upper_uncertainty_mm:0,lateral_boundary_control:false},
  rectangle_or_trapezoid:{lower_width_mm:1000,upper_width_mm:1000,height_mm:600,x_offset_mm:0,exact_measurements:true,known_parallel_bases:true,explicit_shape_change_confirmed:false},
  existing_roof_with_old_plan:{roof_is_existing:true,only_old_documented_plan:true,current_site_measurement:false},
  triangle_vertex_not_located:{base_mm:1000,altitude_mm:600,apex_u_mm:null,altitude_measurement_frame:'UNKNOWN',apex_side_orientation:'UNKNOWN'},
};
function finiteDto(value,path='$') {
  if(typeof value==='number') assert.ok(Number.isFinite(value),`${path}: nonfinite number`);
  else if(Array.isArray(value)) {
    for(let j=0;j<value.length;j++) {assert.ok(Object.hasOwn(value,j),`${path}: output hole`);finiteDto(value[j],`${path}[${j}]`);}
  } else if(value!==null && typeof value==='object') {
    assert.ok([Object.prototype,null].includes(Object.getPrototypeOf(value)),`${path}: non-DTO object`);
    for(const [key,item] of Object.entries(value)) finiteDto(item,`${path}.${key}`);
  } else assert.ok(value===null || ['string','boolean'].includes(typeof value),`${path}: non-DTO scalar ${typeof value}`);
}
function inputSnapshot(value) {
  if(Array.isArray(value)) return value.map(inputSnapshot);
  if(value instanceof Date) return new Date(value);
  if(value instanceof Map) return new Map(value);
  if(ArrayBuffer.isView(value)) return value.slice();
  if(value!==null && typeof value==='object') {
    const copy=Object.create(Object.getPrototypeOf(value));
    for(const key of Reflect.ownKeys(value)) Object.defineProperty(copy,key,{...Object.getOwnPropertyDescriptor(value,key),value:inputSnapshot(value[key])});
    return copy;
  }
  return value;
}
function checked(fn,args,status,code) {
  const before=inputSnapshot(args);
  let r;assert.doesNotThrow(()=>{r=fn(...args);});
  assert.deepEqual(args,before,'caller input changed');
  gated(r);finiteDto(r);assert.deepEqual(JSON.parse(JSON.stringify(r)),r,'DTO round trip changed result');
  if(status) assert.equal(r.geometryStatus,status,JSON.stringify(r));
  if(code) assert.equal(r.diagnostic,code,JSON.stringify(r));
  if(r.geometryStatus!=='GEOMETRY_VALID') assert.ok(typeof r.diagnostic==='string' && r.diagnostic.length>0);
  return r;
}
const invalidFlagValues=['false','true',0,1,null,undefined,{},[]];
const flagCode=key=>key==='roof_is_existing'?'INVALID_EXISTING_ROOF_FLAG':`INVALID_${key.replace(/[A-Z]/g,c=>`_${c}`).toUpperCase()}_FLAG`;
const ruleFlags={supported_face_shape:['shape_known'],rectangle_or_trapezoid:['exact_measurements','known_parallel_bases','explicit_shape_change_confirmed'],existing_roof_with_old_plan:['roof_is_existing','only_old_documented_plan','current_site_measurement'],measurement_intervals_and_lateral_orientation:['lateral_boundary_control']};
for(const [rule,keys] of Object.entries(ruleFlags)) for(const key of keys) test(`C01-C04 ${rule} strict ${key}`,()=>{
  for(const value of invalidFlagValues) checked(assessMeasurement,[rule,{...ruleInputs[rule],[key]:value}],'DRAFT',flagCode(key));
  for(const value of [false,true]) {
    const r=checked(assessMeasurement,[rule,{...ruleInputs[rule],[key]:value}]);
    assert.notEqual(r.geometryStatus,'GEOMETRY_VALID');
  }
  const input={...ruleInputs[rule]};delete input[key];
  assert.notEqual(checked(assessMeasurement,[rule,input]).geometryStatus,'GEOMETRY_VALID');
});
test('C01 local supported shape distinguishes boolean false and true',()=>{
  checked(assessMeasurement,['supported_face_shape',{face_uv_mm:tri2,shape_known:false}],'DRAFT','ROOF_CONTOUR_UNKNOWN');
  const r=checked(assessMeasurement,['supported_face_shape',{face_uv_mm:tri2,shape_known:true}],'DRAFT','LOCAL_FACE_ONLY');
  assert.equal(r.localCheckPassed,true);
  const face=checked(assessMeasurement,['face_coplanarity',{vertices_mm:tri3}],'DRAFT','LOCAL_FACE_ONLY');
  assert.equal(face.localCheckPassed,true);
});
for(const key of ['existingRoof','currentSiteMeasurement','orientationKnown','independentControl']) test(`C04 roof strict ${key}`,()=>{
  for(const value of invalidFlagValues) checked(analyzeRoof,[get('S19'),{evidence:{...realEvidence,[key]:value}}],'DRAFT',flagCode(key));
});
test('C03 old plan remains unconfirmed across both naming contracts',()=>{
  for(const current of [false,undefined]) {
    const snake={roof_is_existing:true,only_old_documented_plan:true};
    const camel={...existingEvidence};
    if(current!==undefined) {snake.current_site_measurement=current;camel.currentSiteMeasurement=current;}
    checked(assessMeasurement,['existing_roof_with_old_plan',snake],'DRAFT','EXISTING_ROOF_NOT_REMEASURED');
    checked(analyzeRoof,[get('S19'),{evidence:camel}],'DRAFT','EXISTING_ROOF_NOT_REMEASURED');
  }
});
test('C05 declaration conflict precedes alternative parallelogram draft',()=>{
  const points=[[0,0,0],[6000,0,0],[7000,4000,0],[1000,4000,0]];
  checked(analyzeFace,[points,{declaredShape:'RECTANGLE'}],'INVALID','DECLARED_SHAPE_REFUTED');
  checked(analyzeFace,[points],'DRAFT','PARALLELOGRAM_REQUIRES_EXPLICIT_TRAPEZOID');
  checked(analyzeFace,[points,{declaredShape:'TRAPEZOID'}],'GEOMETRY_VALID');
});
test('C06 dense shared Z arrays with valid negative coordinates',()=>{
  for(const values of [new Array(2),[1,,2],[null],['10','10'],[1,NaN],[1,Infinity],[],[1]]) {
    checked(assessMeasurement,['shared_vertex_z',{shared_vertex_observations_z_mm:values,uncertainty_mm:0}],'INVALID');
  }
  for(const values of [[-10,-10],[-2,-1]]) checked(assessMeasurement,['shared_vertex_z',{shared_vertex_observations_z_mm:values,uncertainty_mm:1}],'DRAFT','GEOMETRY_NOT_UNIQUE');
});

// Never execute these resource regressions against a pre-guard baseline. The
// RED command excludes C07; the final suite executes them with a child timeout.
test('C07 all array boundaries reject oversized lengths before traversal',{timeout:15000},()=>{
  if(process.env.GEOMETRY_C07_CHILD!=='1') {
    // A nested node --test process must not inherit the parent's test-worker
    // marker: it would otherwise suppress the isolated runner's TAP output.
    const childEnv={...process.env,GEOMETRY_C07_CHILD:'1'};
    delete childEnv.NODE_TEST_CONTEXT;
    const run=spawnSync(process.execPath,['--test','--test-reporter=tap','--test-name-pattern=^C07',fileURLToPath(import.meta.url)],{
      timeout:5000,maxBuffer:1024*1024,encoding:'utf8',env:childEnv,
    });
    assert.equal(run.error,undefined,run.error?.message);
    assert.equal(run.signal,null,run.stdout);
    assert.equal(run.status,0,run.stdout+run.stderr);
    assert.match(run.stdout,/# tests 1\b/);
    return;
  }
  const huge=()=>new Array(1e8);
  const calls=[
    ()=>analyzeFace(huge()),()=>analyzeFace([huge(),[1,0,0],[0,1,0]]),
    ()=>analyzeRoof({...get('S19'),faces:huge()},{evidence}),
    ()=>analyzeRoof({...get('S19'),declaredShapes:huge()},{evidence}),
    ()=>analyzeRoof(get('S19'),{evidence,observations:huge()}),
    ()=>analyzeRoof({...get('S19'),vertices:{A:huge()},faces:[['A','B','C'],['C','B','D']]},{evidence}),
    ()=>rectanglePair(10,huge(),1),()=>stripMaximum(huge(),[0,1]),
    ()=>stripMaximum(tri2,huge()),()=>trapezoid(huge()),
    ()=>assessMeasurement('shared_vertex_z',{shared_vertex_observations_z_mm:huge(),uncertainty_mm:0}),
    ()=>assessMeasurement('face_coplanarity',{vertices_mm:huge()}),
    ()=>assessMeasurement('supported_face_shape',{face_uv_mm:huge(),shape_known:true}),
    ()=>assessMeasurement('hip_ridge_coordinates_required',{ridge_start:huge()}),
  ];
  for(const call of calls) {const r=call();gated(r);finiteDto(r);assert.equal(r.geometryStatus,'INVALID');assert.deepEqual(JSON.parse(JSON.stringify(r)),r);}
});
const publicSamples=[
  ['analyzeFace',analyzeFace,[tri3]],['analyzeRoof',analyzeRoof,[get('S19'),{evidence}]],
  ['rectanglePair',rectanglePair,[1000,[600,700],100]],['trueLength',trueLength,[1000,600]],
  ['stripMaximum',stripMaximum,[tri2,[100,200]]],['trapezoid',trapezoid,[trap2]],
  ['widthRemnants',widthRemnants,[1000,1100,100,2]],['rectangleDiagonal',rectangleDiagonal,[1000,600,1200]],
  ['assessMeasurement',assessMeasurement,['shared_edge_consistency',ruleInputs.shared_edge_consistency]],
];
for(const [name,fn,args] of publicSamples) test(`C08 C17 public boundary ${name}: valid DTO immutable finite serializable`,()=>{
  const r=checked(fn,structuredClone(args));
  assert.ok(['GEOMETRY_VALID','DRAFT'].includes(r.geometryStatus));
});
for(const [name,fn,args,numericIndexes] of [
  ['rectanglePair',rectanglePair,[1000,[600,700],100],[0,2]],
  ['trueLength',trueLength,[1000,600],[0,1]],
  ['widthRemnants',widthRemnants,[1000,1100,100,2],[0,1,2,3]],
  ['rectangleDiagonal',rectangleDiagonal,[1000,600,1200],[0,1,2]],
]) for(const index of numericIndexes) test(`C08 C13 ${name} scalar argument ${index}`,()=>{
  for(const value of [null,undefined,'UNKNOWN']) {const a=structuredClone(args);a[index]=value;checked(fn,a,'DRAFT','MISSING_LENGTH');}
  for(const value of ['1','unknown','',{},[],true,NaN,Infinity,-Infinity]) {const a=structuredClone(args);a[index]=value;checked(fn,a,'INVALID');}
});
test('C08 array density and positional shape across scalar and geometric exports',()=>{
  for(const lengths of [[],[1],[1,2,3],new Array(2),[1,,],{},'1,2']) checked(rectanglePair,[100,lengths,10],'INVALID');
  for(const points of [[],{},new Date(0),new Float64Array(6),new Array(3),[tri3[0],,tri3[2]]]) checked(analyzeFace,[points],'INVALID');
  for(const points of [[],{},new Date(0),new Float64Array(6),new Array(3),[tri2[0],,tri2[2]]]) {
    checked(stripMaximum,[points,[100,200]],'INVALID');checked(trapezoid,[points],'INVALID');
  }
  for(const interval of [[],[0],[0,1,2],new Array(2),[0,,],{},'0,1',[1,0],[1,1],[0,NaN],[0,Infinity],[0,'1']]) checked(stripMaximum,[tri2,interval],'INVALID');
  for(const value of [null,undefined,'UNKNOWN']) {
    checked(analyzeFace,[value],'DRAFT','ROOF_CONTOUR_UNKNOWN');
    checked(stripMaximum,[value,[0,1]],'DRAFT','ROOF_CONTOUR_UNKNOWN');checked(trapezoid,[value],'DRAFT','ROOF_CONTOUR_UNKNOWN');
  }
});
test('C08 enum validation and unknown controls never silently ignored',()=>{
  for(const options of [{declaredShape:'triangle'},{declaredShape:'UNKNOWN'},{declaredShape:true},{declaredShape:undefined},{exact_measurements:true}]) checked(analyzeFace,[tri3,options],'INVALID');
  for(const options of [{evidence,orientation_known:true},{evidence,observationss:[]},{evidence,stripWidth:1100}]) checked(analyzeRoof,[get('S19'),options],'INVALID');
  for(const [rule,input] of Object.entries(ruleInputs)) checked(assessMeasurement,[rule,{...input,confirm_everything:true}],'INVALID');
  for(const rule of ['shared_vertex_zz','',null,undefined,{},1]) checked(assessMeasurement,[rule,{}],'INVALID','UNKNOWN_MEASUREMENT_RULE');
  for(const [key,value] of [['altitude_measurement_frame','invented'],['apex_side_orientation','invented']]) {
    const r=checked(assessMeasurement,['triangle_vertex_not_located',{base_mm:1000,altitude_mm:600,apex_u_mm:400,altitude_measurement_frame:'invented',apex_side_orientation:'invented',[key]:value}],'DRAFT','MEASUREMENT_FRAME_UNPROVEN');
    assert.notEqual(r.geometryStatus,'GEOMETRY_VALID');
  }
});
test('C09 independent INVALID is collected despite missing measurements or provenance',()=>{
  const m=get('S19');m.vertices.E0[0]=null;m.faces[1][1]='MISSING';
  checked(analyzeRoof,[m,{}],'INVALID','UNKNOWN_VERTEX');
  const n=get('S19');n.vertices.E0[0]=null;n.vertices.E2[0]=NaN;
  checked(analyzeRoof,[n,{}],'INVALID');
  const faces=get('S19');faces.vertices.E0[0]=null;faces.faces[1][1]=faces.faces[1][0];
  checked(analyzeRoof,[faces,{}],'INVALID','REPEATED_VERTEX');
  const bad=structuredClone(tri3);bad[2]=[0,0,0];
  checked(analyzeFace,[bad,{declaredShape:'RECTANGLE'}],'INVALID');
});
test('C10 declarations observations cross references and late structures',()=>{
  for(const declaredShapes of [undefined,null,[],new Array(2),['RECTANGLE','unknown'],['RECTANGLE','RECTANGLE','RECTANGLE']]) checked(analyzeRoof,[{...get('S19'),declaredShapes},{evidence}],'INVALID','INVALID_DECLARED_SHAPES');
  checked(analyzeRoof,[get('S19'),{evidence,observations:[{vertexId:'MISSING',coordinates:[0,0,0]}]}],'INVALID','UNKNOWN_VERTEX');
  for(const observation of [{vertexId:'R0',coordinates:[0,4000,3000],current_site_measurement:true},{vertexId:'R0',coordinates:[0,4000,3000],vertex_id:'R0'}]) checked(analyzeRoof,[get('S19'),{evidence,observations:[observation]}],'INVALID');
  const inherited=Object.create({vertices:get('S19').vertices});inherited.faces=get('S19').faces;
  checked(analyzeRoof,[inherited,{evidence}],'INVALID');
});
test('C11 finite conditional arithmetic and invalid triangle frames',()=>{
  checked(assessMeasurement,['triangle_vertex_not_located',{base_mm:Number.MAX_VALUE,altitude_mm:Number.MAX_VALUE}],'INVALID','NUMERIC_RANGE');
  for(const value of [NaN,Infinity,-Infinity,'1',{},[]]) checked(assessMeasurement,['triangle_vertex_not_located',{base_mm:1000,altitude_mm:600,apex_u_mm:value}],'INVALID');
  const r=checked(assessMeasurement,['triangle_vertex_not_located',{base_mm:1000,altitude_mm:600}],'DRAFT','TRIANGLE_APEX_OR_MEASUREMENT_FRAME_UNKNOWN');
  assert.equal(r.conditionalAreaM2,0.3);
});
test('C12 finite intervals zero uncertainty disjoint candidates and negative Z',()=>{
  checked(assessMeasurement,['shared_edge_consistency',{edge_a_mm:100,edge_b_mm:100,uncertainty_mm:0}],'DRAFT','GEOMETRY_NOT_UNIQUE');
  checked(assessMeasurement,['shared_edge_consistency',{edge_a_mm:100,edge_b_mm:101,uncertainty_mm:0}],'INVALID','SHARED_EDGE_CONFLICT');
  checked(assessMeasurement,['shared_edge_consistency',{edge_a_mm:100,edge_b_mm:101}],'DRAFT','MEASUREMENT_UNCERTAINTY_UNKNOWN');
  checked(assessMeasurement,['shared_vertex_z',{shared_vertex_observations_z_mm:[-100,-101],uncertainty_mm:0}],'INVALID','VERTEX_Z_CONFLICT');
  for(const rule of ['shared_edge_consistency','shared_vertex_z']) for(const value of [-1,NaN,Infinity,'0',{},[]]) checked(assessMeasurement,[rule,{...ruleInputs[rule],uncertainty_mm:value}],'INVALID');
  for(const key of ['lower_uncertainty_mm','upper_uncertainty_mm']) for(const value of [-1,NaN,Infinity,'0',{},[]]) checked(assessMeasurement,['measurement_intervals_and_lateral_orientation',{...ruleInputs.measurement_intervals_and_lateral_orientation,[key]:value}],'INVALID');
  const separated=checked(assessMeasurement,['measurement_intervals_and_lateral_orientation',{lower_width_mm:100,upper_width_mm:200,lower_uncertainty_mm:0,upper_uncertainty_mm:0,lateral_boundary_control:false}],'DRAFT');
  assert.equal(separated.compatibleWidthIntersectionMm,null);
  for(const input of [{edge_a_mm:Number.MAX_VALUE,edge_b_mm:Number.MAX_VALUE,uncertainty_mm:Number.MAX_VALUE},{shared_vertex_observations_z_mm:[Number.MAX_VALUE,Number.MAX_VALUE],uncertainty_mm:Number.MAX_VALUE}]) {
    const rule=Object.hasOwn(input,'edge_a_mm')?'shared_edge_consistency':'shared_vertex_z';
    checked(assessMeasurement,[rule,input],'INVALID','NUMERIC_RANGE');
  }
});
test('C13 scalar arithmetic overflow subnormal and exact zero boundary',()=>{
  checked(rectanglePair,[Number.MAX_VALUE,[Number.MAX_VALUE,Number.MAX_VALUE],1],'INVALID','NUMERIC_RANGE');
  checked(widthRemnants,[1,1,Number.MAX_VALUE,2],'INVALID','NUMERIC_RANGE');
  checked(widthRemnants,[1000,1000,500,2],'GEOMETRY_VALID');
  checked(widthRemnants,[1000,1000,500,2.5],'INVALID');
  checked(widthRemnants,[1000,1000,1,Number.MAX_SAFE_INTEGER+1],'INVALID');
  checked(trueLength,[Number.MAX_VALUE,Number.MAX_VALUE],'INVALID','NUMERIC_RANGE');
  checked(rectangleDiagonal,[Number.MAX_VALUE,Number.MAX_VALUE,1],'INVALID','NUMERIC_RANGE');
  for(const [fn,args] of [[rectanglePair,[Number.MIN_VALUE,[Number.MIN_VALUE,Number.MIN_VALUE],1]],[widthRemnants,[Number.MIN_VALUE,Number.MIN_VALUE,Number.MIN_VALUE,0]]]) {
    const r=checked(fn,args);assert.ok(r.geometryStatus==='INVALID' || Object.values(r).some(x=>typeof x==='number' && x>0));
  }
});
test('C14 exact strip intersections extrema boundary tangency and thin positive strips',()=>{
  const p=[[0,0],[6,0],[2,4]];
  for(const [interval,maximum] of [[[0,1],2],[[1,3],4],[[3,5],3],[[5,6],1]]) {
    checked(stripMaximum,[p,interval],'GEOMETRY_VALID');close(checked(stripMaximum,[[...p].reverse(),interval],'GEOMETRY_VALID').maximumRequiredVmm,maximum,1e-12);
  }
  for(const interval of [[6,7],[-1,0],[7,8]]) checked(stripMaximum,[p,interval],'INVALID','STRIP_ZERO_AREA_INTERSECTION');
  const narrow=[0.1,0.10000000000000002];
  const r=checked(stripMaximum,[[[0,0],[1,0],[0,1]],narrow],'GEOMETRY_VALID');
  close(r.maximumRequiredVmm,0.9,Number.EPSILON*4);
  const rational=checked(stripMaximum,[[[0,0],[7,0],[3,5]],[1,2]],'GEOMETRY_VALID');close(rational.maximumRequiredVmm,10/3,Number.EPSILON*16);
});

let correctiveSeed=0x36c020;
function randomInt(limit) {correctiveSeed=(Math.imul(correctiveSeed,1664525)+1013904223)>>>0;return correctiveSeed%limit;}
function integerAreaVector(points) {
  const out=[0n,0n,0n];
  for(let j=0;j<points.length;j++) {
    const a=points[j].map(BigInt),b=points[(j+1)%points.length].map(BigInt);
    out[0]+=a[1]*b[2]-a[2]*b[1];out[1]+=a[2]*b[0]-a[0]*b[2];out[2]+=a[0]*b[1]-a[1]*b[0];
  }
  return out;
}
test('C15 C18 independent exact area vectors and metamorphic seed 0x36c020',()=>{
  correctiveSeed=0x36c020;
  for(let iteration=0;iteration<64;iteration++) {
    const w=2+randomInt(5000),h=2+randomInt(5000),rise=randomInt(1000);
    const base=[[0,0,0],[w,0,0],[w,h,rise],[0,h,rise]];
    const exact=integerAreaVector(base),expected=Math.hypot(...exact.map(Number))/2e6;
    const transforms=[p=>p,p=>p.map(([x,y,z])=>[-y,x,z]),p=>p.map(([x,y,z])=>[-x,y,z]),p=>p.map(([x,y,z])=>[x+12345,y-7654,z+321]),p=>p.slice(1).concat([p[0]]),p=>[...p].reverse()];
    for(const transform of transforms) {
      const r=checked(analyzeFace,[transform(base)],'GEOMETRY_VALID');close(r.areaM2,expected,Math.max(expected,1)*Number.EPSILON*64);close(r.localAreaM2,expected,Math.max(expected,1)*Number.EPSILON*64);
    }
    const fractional=base.map(p=>p.map(x=>x/8));const r=checked(analyzeFace,[fractional],'GEOMETRY_VALID');close(r.areaM2,expected/64,Math.max(expected,1)*Number.EPSILON*64);
  }
});
test('C16 unchanged connected JSON oracles and topology regressions remain covered',()=>{
  for(const fixture of connected) {
    const r=checked(analyzeRoof,[structuredClone(fixture),{evidence}],'GEOMETRY_VALID');
    for(const [key,value] of Object.entries(fixture.expected)) close(r[key],value);
    assert.equal(r.vertexCount-r.edgeCount+r.faceCount,1);
    assert.equal(r.interiorEdgeCount*2+r.exteriorEdgeCount,r.faces.reduce((s,f)=>s+f.localUvMm.length,0));
  }
});
test('C18 determinant-one counterexample exact area or justified safe refusal',()=>{
  const p=[[0,0,0],[472174903,523840150,0],[58299051,64678117,0]];
  assert.deepEqual(integerAreaVector(p),[0n,0n,1n]);
  for(const points of [p,p.map(([x,y,z])=>[x+100,y-200,z+300]),p.map(row=>row.map(x=>x/2)),p.map(([x,y,z])=>[-y,x,z])]) {
    const r=checked(analyzeFace,[points]);
    if(r.geometryStatus==='GEOMETRY_VALID') {
      const scale=points===p?1:points[1][0]-points[0][0]===472174903/2?1/4:1;
      close(r.areaM2,0.0000005*scale,1e-20);close(r.localAreaM2,r.areaM2,1e-20);
    } else {assert.equal(r.geometryStatus,'INVALID');assert.equal(r.diagnostic,'NUMERIC_PRECISION_UNPROVEN');assert.ok(!Object.hasOwn(r,'areaM2'));assert.ok(!Object.hasOwn(r,'localAreaM2'));}
  }
});
test('C18 extreme scales never publish zero or contradictory positive areas',()=>{
  for(const scale of [Number.MIN_VALUE,1e-150,1e150,Number.MAX_VALUE]) {
    const points=[[0,0,0],[scale,0,0],[0,scale,0]],r=checked(analyzeFace,[points]);
    if(r.geometryStatus==='GEOMETRY_VALID') {assert.ok(r.areaM2>0);assert.ok(r.localAreaM2>0);close(r.areaM2,r.localAreaM2,r.areaM2*Number.EPSILON*64);}
    else {assert.equal(r.geometryStatus,'INVALID');assert.ok(['NUMERIC_RANGE','NUMERIC_PRECISION_UNPROVEN'].includes(r.diagnostic));}
  }
  checked(analyzeFace,[[[0,0,0],[12,0,0],[12,8,0],[0,8,Number.MIN_VALUE]]],'INVALID','NON_COPLANAR_FACE');
});
for(const [rule,input] of Object.entries(ruleInputs)) test(`C19 ${rule}: plain-record boundary and local-only success`,()=>{
  const r=checked(assessMeasurement,[rule,structuredClone(input)]);assert.notEqual(r.geometryStatus,'GEOMETRY_VALID');
  for(const malformed of [[],new Date(0),new Map(),new Float64Array(3),1,'input',false]) checked(assessMeasurement,[rule,malformed],'INVALID','INVALID_MEASUREMENT_INPUT');
  for(const absent of [undefined,null]) checked(assessMeasurement,[rule,absent],'DRAFT','MEASUREMENT_INPUT_UNKNOWN');
});
const ruleNumbers={shared_edge_consistency:['edge_a_mm','edge_b_mm'],measurement_intervals_and_lateral_orientation:['lower_width_mm','upper_width_mm'],rectangle_or_trapezoid:['lower_width_mm','upper_width_mm','height_mm','x_offset_mm'],triangle_vertex_not_located:['base_mm','altitude_mm']};
for(const [rule,keys] of Object.entries(ruleNumbers)) for(const key of keys) test(`C08 C19 ${rule} measurement ${key}`,()=>{
  for(const value of [null,undefined,'UNKNOWN']) checked(assessMeasurement,[rule,{...ruleInputs[rule],[key]:value}],'DRAFT');
  const absent={...ruleInputs[rule]};delete absent[key];checked(assessMeasurement,[rule,absent],'DRAFT');
  for(const value of ['1','unknown','',true,{},[],NaN,Infinity,-Infinity]) checked(assessMeasurement,[rule,{...ruleInputs[rule],[key]:value}],'INVALID');
});
test('C19 ridge Vec3 and optional dimensions are validated independently',()=>{
  for(const key of ['ridge_start','ridge_end']) for(const value of [1,{},[],[0,0],new Array(3),[0,0,NaN],[0,'0',0]]) checked(assessMeasurement,['hip_ridge_coordinates_required',{...ruleInputs.hip_ridge_coordinates_required,[key]:value}],'INVALID');
  for(const key of ['eave_L_mm','eave_W_mm','ridge_height_mm']) for(const value of [-1,NaN,Infinity,'1',{},[]]) checked(assessMeasurement,['hip_ridge_coordinates_required',{ridge_start:null,ridge_end:null,[key]:value}],'INVALID');
});
test('C19 six factory rules remain explicit NOT_RUN_OUT_OF_SCOPE',()=>{
  for(const id of ['S07','S09','S10','S17A','S17B','M04']) {
    const fixture=negatives.find(f=>f.id===id);checked(assessMeasurement,[fixture.rule,structuredClone(fixture.input)],'DRAFT','OUT_OF_POC_SCOPE');
  }
  console.log('NOT_RUN_OUT_OF_SCOPE: S07, S09, S10, S17A, S17B, M04; API scope guards only, no factory acceptance');
});
test('C20 deterministic malformed DTO fuzz seed 0xC020F00D with all public entries',()=>{
  correctiveSeed=0xc020f00d;
  const malformed=[[],{},'bad',false,null,undefined,NaN,Infinity,new Array(2),[1,,2]];
  for(let j=0;j<240;j++) {
    const [name,fn,source]=publicSamples[j%publicSamples.length],args=structuredClone(source);
    const index=name==='assessMeasurement'?1:randomInt(args.length);
    args[index]=structuredClone(malformed[randomInt(malformed.length)]);
    const r=checked(fn,args);assert.notEqual(r.geometryStatus,'GEOMETRY_VALID',`${name}: malformed replacement accepted`);
  }
  for(const [rule,source] of Object.entries(ruleInputs)) for(let j=0;j<12;j++) {
    const input=structuredClone(source),key=Object.keys(input)[randomInt(Object.keys(input).length)];
    input[key]=structuredClone(malformed[randomInt(malformed.length)]);
    const r=checked(assessMeasurement,[rule,input]);assert.notEqual(r.geometryStatus,'GEOMETRY_VALID');
  }
});
test('C08 non-JSON scalar and callable values are rejected at every public boundary',()=>{
  for(const [name,fn,source] of publicSamples) for(const value of [1n,Symbol('invalid'),()=>1]) {
    const args=structuredClone(source);args[name==='assessMeasurement'?1:0]=value;
    checked(fn,args,'INVALID');
  }
  for(const [rule,source] of Object.entries(ruleInputs)) for(const key of Object.keys(source)) {
    const input=structuredClone(source);input[key]=1n;
    const r=checked(assessMeasurement,[rule,input]);assert.notEqual(r.geometryStatus,'GEOMETRY_VALID');
    assert.ok(r.geometryStatus==='INVALID'||r.diagnostic.startsWith('INVALID_'));
  }
});
test('C09 explicit malformed fields outrank independent missing information',()=>{
  checked(trueLength,[null,'10'],'INVALID');
  checked(rectanglePair,[null,[100,NaN],10],'INVALID');
  checked(widthRemnants,[null,1000,'10',1],'INVALID');
  checked(rectangleDiagonal,[null,1000,Infinity],'INVALID');
  checked(analyzeFace,[[[null,0,0],[1,0,0],[0,1,NaN]]],'INVALID');
  checked(stripMaximum,[null,[2,1]],'INVALID','INVALID_STRIP_INTERVAL');
  checked(assessMeasurement,['rectangle_or_trapezoid',{lower_width_mm:null,upper_width_mm:NaN,height_mm:1,x_offset_mm:0}],'INVALID');
  checked(assessMeasurement,['shared_edge_consistency',{edge_a_mm:null,edge_b_mm:-1,uncertainty_mm:0}],'INVALID');
  checked(assessMeasurement,['triangle_vertex_not_located',{base_mm:null,altitude_mm:-1}],'INVALID');
});
test('C14 C20 independent triangular strip maxima seed 0xC11F0020',()=>{
  correctiveSeed=0xc11f0020;
  for(let j=0;j<48;j++) {
    const apex=2+randomInt(20),width=apex+2+randomInt(20),height=2+randomInt(100);
    const left=1+randomInt(width-1),right=left+1+randomInt(width-left);
    const p=[[0,0],[width,0],[apex,height]];
    const at=x=>x<=apex?height*x/apex:height*(width-x)/(width-apex);
    const expected=left<=apex && right>=apex?height:Math.max(at(left),at(right));
    const r=checked(stripMaximum,[p,[left,right]],'GEOMETRY_VALID');
    close(r.maximumRequiredVmm,expected,Math.max(height,1)*Number.EPSILON*32);
  }
});
test('C15 trapezoid fractional translation reflection rotation and cyclic area invariants',()=>{
  const expected=0.00051;
  const p=[[0,0],[40,0],[30,15],[2,15]];
  const transforms=[q=>q,q=>q.map(([x,y])=>[x+0.125,y-0.375]),q=>q.map(([x,y])=>[-y,x]),q=>q.map(([x,y])=>[-x,y])];
  for(const transform of transforms) {
    const r=checked(trapezoid,[transform(p)],'GEOMETRY_VALID');close(r.areaM2,expected,1e-18);close(r.topOffsetMm,2,Number.EPSILON*16);
  }
  for(let shift=0;shift<4;shift++) for(const points of [p.slice(shift).concat(p.slice(0,shift)),p.slice(shift).concat(p.slice(0,shift)).reverse()]) {
    // APPROVED SEMANTIC MIGRATION C15: cyclic area is independent of base order.
    close(checked(analyzeFace,[points.map(([x,y])=>[x,y,0])],'GEOMETRY_VALID').areaM2,expected,1e-18);
    const r=checked(trapezoid,[points],shift%2?'INVALID':'GEOMETRY_VALID',shift%2?'TRAPEZOID_BASE_ORDER_INVALID':undefined);
    if(shift%2) assert.ok(!Object.hasOwn(r,'topOffsetMm'));
    else {
      const reversed=points[0]===p[(shift+3)%4];
      close(r.topOffsetMm,(shift===0?2:-10)*(reversed?-1:1),Number.EPSILON*16);
      close(r.areaM2,expected,1e-18);
    }
  }
});
test('C09 additional parallelogram declaration draft cannot conceal a known overlap',()=>{
  const model={vertices:{A:[0,0,0],B:[6,0,0],C:[7,4,0],D:[1,4,0],E:[1,1,1]},faces:[['A','B','C','D'],['B','A','E']]};
  checked(analyzeRoof,[model,{evidence}],'INVALID','POSITIVE_PROJECTION_OVERLAP');
});
test('C09 additional unknown third face cannot conceal overlap of two complete faces',()=>{
  const model={vertices:{A:[0,0,0],B:[4,0,0],C:[0,4,0],D:[1,1,1],E:[3,null,1]},faces:[['A','B','C'],['B','A','D'],['A','C','E']]};
  checked(analyzeRoof,[model,{evidence}],'INVALID','POSITIVE_PROJECTION_OVERLAP');
});
test('C09 additional known duplicate points remain invalid with another unknown point',()=>{
  checked(analyzeFace,[[[null,0,0],[1,0,0],[1,0,0]]],'INVALID','REPEATED_VERTEX');
});
test('C09 additional declared vertex count conflict is independent of unknown coordinates',()=>{
  checked(analyzeFace,[[[null,0,0],[1,0,0],[0,1,0]],{declaredShape:'RECTANGLE'}],'INVALID','DECLARED_SHAPE_REFUTED');
});
test('C08 additional synthetic evidence validates explicitly supplied fields',()=>{
  for(const fields of [{uncertaintyMm:NaN},{uncertaintyMm:Infinity},{method:()=>1},{source:1n}]) {
    checked(analyzeRoof,[get('S19'),{evidence:{classification:'TEST_ONLY_EXACT',...fields}}],'INVALID');
  }
  for(const fields of [{path:'D'},{origin:'invented'},{method:42},{source:[]}]) {
    assert.notEqual(checked(analyzeRoof,[get('S19'),{evidence:{classification:'TEST_ONLY_EXACT',...fields}}]).geometryStatus,'GEOMETRY_VALID');
  }
  for(const evidenceInput of [new Date(0),new Map(),[],new Float64Array(1),()=>1,1n,Symbol('invalid')]) {
    checked(analyzeRoof,[get('S19'),{evidence:evidenceInput}],'INVALID');
  }
  checked(analyzeRoof,[get('S19'),{evidence:{...realEvidence,method:42}}],'DRAFT','MEASUREMENT_PROVENANCE_UNKNOWN');
});
test('C09 additional absent roof still validates all independent options structures',()=>{
  for(const model of [null,undefined,'UNKNOWN']) {
    for(const observations of [[{}],[{vertexId:'X',coordinates:[]}],[{vertexId:'X',coordinates:[0,,0]}]]) {
      checked(analyzeRoof,[model,{evidence,observations}],'INVALID','INVALID_OBSERVATION_INPUT');
    }
    checked(analyzeRoof,[model,{evidence:{classification:'TEST_ONLY_EXACT',orientation_known:true}}],'INVALID','UNKNOWN_INPUT_FIELD');
  }
});
test('C13 additional subnormal scalar enclosure must meet the declared precision domain',()=>{
  checked(trueLength,[Number.MIN_VALUE,Number.MIN_VALUE],'INVALID','NUMERIC_PRECISION_UNPROVEN');
});

test('C09 shared contour guard detects known duplicates across UV and diagnostic paths',()=>{
  const uv=[[null,0],[1,0],[1,0]];
  checked(stripMaximum,[uv,[0,1]],'INVALID','REPEATED_VERTEX');
  checked(assessMeasurement,['supported_face_shape',{face_uv_mm:uv,shape_known:false}],'INVALID','REPEATED_VERTEX');
  checked(assessMeasurement,['face_coplanarity',{vertices_mm:[[null,0,0],[1,0,0],[1,0,0]]}],'INVALID','REPEATED_VERTEX');
});
test('C09 known negative width remnant is independent of another absent width',()=>{
  checked(widthRemnants,[null,100,200,1],'INVALID','NEGATIVE_WIDTH_REMNANT');
  checked(widthRemnants,[100,null,200,1],'INVALID','NEGATIVE_WIDTH_REMNANT');
});
test('C04 synthetic marker does not override an explicitly unconfirmed flag',()=>{
  checked(analyzeRoof,[get('S19'),{evidence:{classification:'TEST_ONLY_EXACT',orientationKnown:false}}],'DRAFT','KEY_ORIENTATION_UNKNOWN');
  checked(analyzeRoof,[get('S19'),{evidence:{classification:'TEST_ONLY_EXACT',independentControl:false}}],'DRAFT','MEASUREMENT_GEOMETRY_NOT_PROVEN');
});

test('C18 independent squared enclosures for 96 roots and 96 exact area vectors seed 0x1ee754',()=>{
  function fraction(x) {
    const buffer=new ArrayBuffer(8),view=new DataView(buffer);view.setFloat64(0,x);
    const hi=view.getUint32(0),lo=view.getUint32(4);
    const exponent=(hi>>>20)&0x7ff;
    let n=BigInt(hi&0xfffff)*4294967296n+BigInt(lo);
    if(exponent) n+=4503599627370496n;
    if(hi>>>31) n=-n;
    const power=exponent?exponent-1075:-1074;
    return power<0?[n,1n<<BigInt(-power)]:[n<<BigInt(power),1n];
  }
  function squaredBound(bound,integerNumerator,integerDenominator=1n) {
    const [a,b]=fraction(bound[0]),[c,d]=fraction(bound[1]);
    assert.ok(a>=0n && a*a*integerDenominator<=integerNumerator*b*b);
    assert.ok(c*c*integerDenominator>=integerNumerator*d*d);
  }
  correctiveSeed=0x1ee754;
  for(let j=0;j<96;j++) {
    const a=1+randomInt(8192),b=1+randomInt(8192),e=randomInt(1001)-500;
    const root=checked(trueLength,[a*2**e,b*2**e],'GEOMETRY_VALID');
    const numerator=BigInt(a*a+b*b);
    squaredBound(root.numericBounds.trueLengthMm,e>=0?numerator<<BigInt(2*e):numerator,e<0?1n<<BigInt(-2*e):1n);
    const w=2+randomInt(10000),h=2+randomInt(10000),z=1+randomInt(10000);
    const points=[[17,-29,43],[17+w,-29+h,43+z],[17-w,-29+h*2,43-z]];
    const vector=integerAreaVector(points),squared=vector.reduce((total,x)=>total+x*x,0n);
    const face=checked(analyzeFace,[points],'GEOMETRY_VALID');
    squaredBound(face.numericBounds.areaM2,squared,4000000000000n);
    assert.ok(face.localAreaM2>=face.numericBounds.localAreaM2[0] && face.localAreaM2<=face.numericBounds.localAreaM2[1]);
  }
});

test('C10 missing face list does not refute a structurally valid declaration list',()=>{
  checked(analyzeRoof,[{declaredShapes:['RECTANGLE','RECTANGLE']},{evidence:{classification:'TEST_ONLY_EXACT'}}],'DRAFT','ROOF_CONTOUR_UNKNOWN');
  checked(analyzeRoof,[{declaredShapes:['RECTANGLE','UNKNOWN']},{evidence:{classification:'TEST_ONLY_EXACT'}}],'INVALID','INVALID_DECLARED_SHAPES');
});


// Semantic Boundary Corrective: values below are fixtures, never survey tolerances.
function hasIssue(r,code,path) {
  assert.ok(r.diagnostics?.some(d=>d.code===code && d.path===path),`${code} at ${path}: ${JSON.stringify(r)}`);
}
function noRoofNumbers(r) {
  for(const key of ['areaM2','projectedAreaM2','faces','topOffsetMm','numericBounds']) assert.ok(!Object.hasOwn(r,key),key);
}
const observationEvidenceCases=[
  ['real zero',realEvidence,true],
  ['real positive',{...realEvidence,uncertaintyMm:5},false],
  ['real absent',Object.fromEntries(Object.entries(realEvidence).filter(([k])=>k!=='uncertaintyMm')),false],
  ['real null',{...realEvidence,uncertaintyMm:null},false],
  ['real UNKNOWN',{...realEvidence,uncertaintyMm:'UNKNOWN'},false],
  ['synthetic absent',evidence,true],
  ['synthetic zero',{...evidence,uncertaintyMm:0},true],
  ['synthetic positive',{...evidence,uncertaintyMm:5},false],
  ['synthetic UNKNOWN',{...evidence,uncertaintyMm:'UNKNOWN'},false],
];
for(const [label,proof,exact] of observationEvidenceCases) for(let axis=0;axis<3;axis++) test(`SB observations ${label} axis ${axis}: 0/1/10/11/1000`,()=>{
  for(const delta of [0,1,10,11,1000]) {
    const model=get('S19'),coordinates=[...model.vertices.R0];coordinates[axis]+=delta;
    const status=exact?(delta?'INVALID':'GEOMETRY_VALID'):'DRAFT';
    const code=exact?(delta?'SHARED_VERTEX_CONFLICT':undefined):proof.uncertaintyMm===5?'MEASUREMENT_GEOMETRY_NOT_PROVEN':'MEASUREMENT_PROVENANCE_UNKNOWN';
    const r=checked(analyzeRoof,[model,{evidence:proof,observations:[{vertexId:'R0',coordinates}]}],status,code);
    if(delta && exact) hasIssue(r,'SHARED_VERTEX_CONFLICT','options.observations[0].coordinates');
    if(!exact) assert.ok(!r.diagnostics.some(d=>d.code==='SHARED_VERTEX_CONFLICT'));
    if(status!=='GEOMETRY_VALID') noRoofNumbers(r);
  }
});
test('SB observations repeated records keep identities and every exact conflict path',()=>{
  const model=get('S19'),p=model.vertices.R0;
  const observations=[{vertexId:'R0',coordinates:[...p]},{vertexId:'R0',coordinates:[p[0]-1000,p[1],p[2]]},{vertexId:'R0',coordinates:[p[0],p[1]+11,p[2]]}];
  for(const proof of [realEvidence,evidence]) {
    const r=checked(analyzeRoof,[model,{evidence:proof,observations}],'INVALID','SHARED_VERTEX_CONFLICT');
    for(const j of [1,2]) hasIssue(r,'SHARED_VERTEX_CONFLICT',`options.observations[${j}].coordinates`);
  }
  const r=checked(analyzeRoof,[model,{evidence:{...realEvidence,uncertaintyMm:5},observations}],'DRAFT','MEASUREMENT_GEOMETRY_NOT_PROVEN');
  assert.ok(!r.diagnostics.some(d=>d.code==='SHARED_VERTEX_CONFLICT'));noRoofNumbers(r);
});
test('SB observations zero uncertainty alone is not confirmed exact research evidence',()=>{
  for(const fields of [{orientationKnown:false},{independentControl:false},{method:null},{origin:'assumed'}]) {
    const model=get('S19'),coordinates=[...model.vertices.R0];coordinates[2]+=1000;
    const r=checked(analyzeRoof,[model,{evidence:{...realEvidence,...fields},observations:[{vertexId:'R0',coordinates}]}],'DRAFT');
    assert.ok(!r.diagnostics.some(d=>d.code==='SHARED_VERTEX_CONFLICT'));noRoofNumbers(r);
  }
});
test('SB observations structure and unknown ID outrank uncertain evidence',()=>{
  for(const proof of [{...realEvidence,uncertaintyMm:5},{...realEvidence,uncertaintyMm:'UNKNOWN'}]) {
    const cases=[
      [[{vertexId:'NO_VERTEX',coordinates:[0,0,0]}],'UNKNOWN_VERTEX','options.observations[0].vertexId'],
      [[{vertexId:'R0',coordinates:[0,0,NaN]}],'NON_FINITE_COORDINATE','options.observations[0].coordinates[2]'],
      [[{vertexId:'R0',coordinates:[0,0]}],'INVALID_OBSERVATION_INPUT','options.observations[0].coordinates'],
      [[{vertexId:'R0',coordinates:[0,0,0],extra:true}],'UNKNOWN_INPUT_FIELD','options.observations[0].extra'],
    ];
    for(const [observations,code,path] of cases) {
      const r=checked(analyzeRoof,[get('S19'),{evidence:proof,observations}],'INVALID',code);hasIssue(r,code,path);noRoofNumbers(r);
    }
  }
});
test('SB independent noncoplanarity stays INVALID with uncertain differing observations',()=>{
  const model=get('S19');model.vertices.R0[2]+=1;
  const coordinates=[...model.vertices.R0];coordinates[0]+=1000;
  const r=checked(analyzeRoof,[model,{evidence:{...realEvidence,uncertaintyMm:5,existingRoof:true,currentSiteMeasurement:false},observations:[{vertexId:'R0',coordinates}]}],'INVALID','NON_COPLANAR_FACE');
  hasIssue(r,'NON_COPLANAR_FACE','model.faces[0]');
  hasIssue(r,'MEASUREMENT_GEOMETRY_NOT_PROVEN','options.evidence.uncertaintyMm');
  hasIssue(r,'EXISTING_ROOF_NOT_REMEASURED','options.evidence.currentSiteMeasurement');
  assert.ok(!r.diagnostics.some(d=>d.code==='SHARED_VERTEX_CONFLICT'));noRoofNumbers(r);
});
const ABSENT=Symbol('ABSENT');
for(const synthetic of [false,true]) for(const origin of ['measured','derived','documented_plan']) for(const uncertaintyMm of [0,5]) for(const existingRoof of [true,false,ABSENT]) test(`SB site synthetic=${synthetic} origin=${origin} uncertainty=${uncertaintyMm} existing=${String(existingRoof)}`,()=>{
  for(const current of [true,false,ABSENT,'false']) {
    const proof={...realEvidence,origin,uncertaintyMm,...(synthetic?evidence:{})};
    if(existingRoof!==ABSENT) proof.existingRoof=existingRoof;
    if(current!==ABSENT) proof.currentSiteMeasurement=current;
    const blocked=existingRoof===true && (current===false||current===ABSENT),bad=current==='false';
    const status=blocked||bad||uncertaintyMm>0?'DRAFT':'GEOMETRY_VALID';
    const code=bad?'INVALID_CURRENT_SITE_MEASUREMENT_FLAG':blocked?'EXISTING_ROOF_NOT_REMEASURED':uncertaintyMm>0?'MEASUREMENT_GEOMETRY_NOT_PROVEN':undefined;
    const r=checked(analyzeRoof,[get('S19'),{evidence:proof}],status,code);
    if(blocked) hasIssue(r,'EXISTING_ROOF_NOT_REMEASURED','options.evidence.currentSiteMeasurement');
    else assert.ok(!r.diagnostics?.some(d=>d.code==='EXISTING_ROOF_NOT_REMEASURED'));
    if(bad) hasIssue(r,'INVALID_CURRENT_SITE_MEASUREMENT_FLAG','options.evidence.currentSiteMeasurement');
    if(uncertaintyMm>0) hasIssue(r,'MEASUREMENT_GEOMETRY_NOT_PROVEN','options.evidence.uncertaintyMm');
    if(status!=='GEOMETRY_VALID') noRoofNumbers(r);
  }
});
test('SB site missing provenance cannot conceal independent remeasurement barrier',()=>{
  for(const proof of [{existingRoof:true},{...evidence,existingRoof:true},{...realEvidence,existingRoof:true,method:null},{...realEvidence,existingRoof:true,origin:'assumed'},{...realEvidence,existingRoof:true,uncertaintyMm:'UNKNOWN'},{...realEvidence,existingRoof:true,uncertaintyMm:NaN}]) {
    const r=checked(analyzeRoof,[get('S19'),{evidence:proof}]);
    hasIssue(r,'EXISTING_ROOF_NOT_REMEASURED','options.evidence.currentSiteMeasurement');noRoofNumbers(r);
  }
});
test('SB site assessor preserves snake_case local diagnostic scope for all boolean combinations',()=>{
  for(const roof_is_existing of [true,false,ABSENT]) for(const current_site_measurement of [true,false,ABSENT,'false']) for(const only_old_documented_plan of [true,false,ABSENT]) {
    const input={};
    for(const [key,value] of Object.entries({roof_is_existing,current_site_measurement,only_old_documented_plan})) if(value!==ABSENT) input[key]=value;
    const code=current_site_measurement==='false'?'INVALID_CURRENT_SITE_MEASUREMENT_FLAG':roof_is_existing===true&&current_site_measurement!==true?'EXISTING_ROOF_NOT_REMEASURED':'MEASUREMENT_PROVENANCE_UNKNOWN';
    checked(assessMeasurement,['existing_roof_with_old_plan',input],'DRAFT',code);
  }
});
const baseTransforms=[p=>p,p=>p.map(([x,y])=>[x+0.125,y-0.375]),p=>p.map(([x,y])=>[-x,y]),p=>p.map(([x,y])=>[x,-y]),p=>p.map(([x,y])=>[-y,x])];
test('SB trapezoid S04 every cyclic start and reverse has explicit signed base convention',()=>{
  const p=get('S04').input.verticesUvMm;
  const expectedArea=get('S04').expected.areaM2;
  for(let shift=0;shift<4;shift++) for(const reversed of [false,true]) for(const transform of baseTransforms) {
    let points=p.slice(shift).concat(p.slice(0,shift));if(reversed) points.reverse();points=transform(points);
    close(checked(analyzeFace,[points.map(([x,y])=>[x,y,0])],'GEOMETRY_VALID').areaM2,expectedArea);
    const r=checked(trapezoid,[points],shift%2?'INVALID':'GEOMETRY_VALID',shift%2?'TRAPEZOID_BASE_ORDER_INVALID':undefined);
    if(shift%2) {hasIssue(r,'TRAPEZOID_BASE_ORDER_INVALID','points');noRoofNumbers(r);}
    else {
      // Derived from fixture base endpoints, not from the implementation's projection.
      const offset=shift===0?p[3][0]-p[0][0]:p[2][0]-p[1][0];
      close(r.topOffsetMm,offset*(reversed?-1:1));close(r.areaM2,expectedArea);
    }
  }
});
test('SB trapezoid fractional coordinates and parallelogram arbitrary first edge',()=>{
  const p=[[0,0],[8,0],[11,4],[3,4]];
  for(const scale of [1,0.125]) for(let shift=0;shift<4;shift++) for(const reversed of [false,true]) for(const transform of baseTransforms) {
    let points=p.slice(shift).concat(p.slice(0,shift));if(reversed) points.reverse();points=transform(points.map(row=>row.map(x=>x*scale)));
    const r=checked(trapezoid,[points],'GEOMETRY_VALID');
    close(r.areaM2,32*scale*scale/1e6,1e-18);
    close(r.topOffsetMm,[3,-4.8,3,-4.8][shift]*scale*(reversed?-1:1),Number.EPSILON*32);
    assert.ok(!Object.hasOwn(r,'eaveConfirmed'));assert.ok(!Object.hasOwn(r,'installationOrientationKnown'));
  }
});
test('SB trapezoid near parallel never gains epsilon and wrong declaration stays invalid',()=>{
  const cases=[
    [[[0,0],[8,0],[6,4],[1,4+2**-48]],'UNSUPPORTED_QUADRILATERAL'],
    [[[0,0],[8,0],[0,4]],'DECLARED_SHAPE_REFUTED'],
    [[[0,0],[8,4],[0,4],[8,0]],'SELF_INTERSECTION'],
    [[[0,0],[8,0],[6,4],[null,4]],'MISSING_MEASUREMENT'],
    [[[0,0],[8,0],[6,4],[1,NaN]],'NON_FINITE_COORDINATE'],
    [[[0,0],[8,0],[6,4],[1,,4]],'INVALID_FACE_INPUT'],
  ];
  for(const [points,code] of cases) {
    const r=checked(trapezoid,[points],code==='MISSING_MEASUREMENT'?'DRAFT':'INVALID',code);noRoofNumbers(r);
  }
});
test('SB independent Pythagorean base projection and shoelace family',()=>{
  for(let k=1;k<=32;k++) for(const shift of [-7,-1,0,3]) {
    // Orthogonal integer basis (3,4),(-4,3); length 5. Independent exact area 375*k^2.
    const p=[[0,0],[18*k,24*k],[shift*3*k,(shift*4+25)*k],[(shift*3-12)*k,(shift*4+9)*k]];
    const r=checked(trapezoid,[p],'GEOMETRY_VALID');
    close(r.topOffsetMm,shift*5*k,Math.max(k,1)*Number.EPSILON*64);
    close(r.areaM2,375*k*k/1e6,1e-15);
    const n=integerAreaVector(p.map(([x,y])=>[x,y,0]));assert.equal(n[2],750n*BigInt(k*k));
  }
});

test('SB early roof refusals retain the independent current survey diagnostic',()=>{
  for(const model of [null,undefined,'UNKNOWN',[],{}, {faces:[]}]) {
    const r=checked(analyzeRoof,[model,{evidence:{...realEvidence,uncertaintyMm:5,existingRoof:true,currentSiteMeasurement:false}}]);
    hasIssue(r,'EXISTING_ROOF_NOT_REMEASURED','options.evidence.currentSiteMeasurement');
    hasIssue(r,'MEASUREMENT_GEOMETRY_NOT_PROVEN','options.evidence.uncertaintyMm');noRoofNumbers(r);
  }
});
test('SB exact observation conflict is independent of current survey sufficiency',()=>{
  for(const proof of [realEvidence,evidence]) {
    const model=get('S19'),coordinates=[...model.vertices.R0];coordinates[1]-=11;
    const r=checked(analyzeRoof,[model,{evidence:{...proof,existingRoof:true,currentSiteMeasurement:false},observations:[{vertexId:'R0',coordinates}]}],'INVALID','SHARED_VERTEX_CONFLICT');
    hasIssue(r,'SHARED_VERTEX_CONFLICT','options.observations[0].coordinates');
    hasIssue(r,'EXISTING_ROOF_NOT_REMEASURED','options.evidence.currentSiteMeasurement');noRoofNumbers(r);
  }
});
