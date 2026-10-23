// Capture observable production results; expected answers live only in Python.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {connectedDefaults,connectedTemplates} from '../../prototype/connected-roof-draft.mjs';
import {calculateCoverLayout,rowDefaults} from '../../prototype/cover-layout.mjs';
import {boundaryFromEave} from '../../prototype/required-cover.mjs';
import {metalProfileDefaults} from '../../prototype/metal-tile-rules.mjs';
const fixtures=JSON.parse(readFileSync(new URL('../../ROOF_GEOMETRY_ORACLES.json',import.meta.url))).positives;
const snapshots={},roofs={};
function capture(key,roof,{boundary=boundaryFromEave(roof,'0'),rows={},material='PROFILED_SHEET',metalProfile=null}={}){
  const calculationInput={roof,boundary,rows:{...rowDefaults,...rows},material,metalProfile};
  snapshots[key]=calculateCoverLayout(calculationInput);
}
function rejected(key,calculationInput){
  try{calculateCoverLayout(calculationInput);throw new Error(key+': unexpected acceptance');}
  catch(error){
    if(!error.status)throw error;
    snapshots[key]={calculationInput,error:{status:error.status,code:error.code??null,message:error.message}};
  }
}
for(const template of connectedTemplates){
  const vertices=fixtures.find(x=>x.id===template.id).vertices;
  const params={L:vertices.E1[0],W:vertices.E2[1],h:(vertices.R0??vertices.A)[2]};
  for(const key of Object.keys(template.defaults)){
    if(key==='r')params.r=vertices.R0[1];
    if(key==='a')params.a=vertices.R0[0];
    if(key==='c')params.c=vertices.E1[0]-vertices.R1[0];
  }
  const roof={...connectedDefaults,template:template.id,params:Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)]))};
  roofs[template.id]=roof;
  capture(template.id,roof);
  capture(template.id+'_CONNECTED_EAVE100',roof,{boundary:boundaryFromEave(roof,'100')});
}
const equalHip={...roofs.S11,params:{...roofs.S11.params,a:'4000'}};
capture('S11_EQUAL_PITCH_EAVE100',equalHip,{boundary:boundaryFromEave(equalHip,'100')});
const compound={mode:'AUTO',endLapMm:'200',maxParts:'8',metalJoint:'UNKNOWN'};
for(const template of ['S19','S11']){
  const roof={...roofs[template],minMm:'500',maxMm:'3000',stepMm:'10'};
  capture(template+'_COMPOUND',roof,{rows:compound});
}
capture('S19_EAVE100_RIDGE30_COMPOUND',{...roofs.S19,minMm:'500',maxMm:'3000',stepMm:'10'},
  {boundary:boundaryFromEave(roofs.S19,'100','30'),rows:compound});
for(const template of ['S19','S11'])capture(template+'_METAL_WHOLE',roofs[template],
  {material:'METAL_TILE',metalProfile:{...structuredClone(metalProfileDefaults),orderLengthStepMm:'10',orderLengthOriginMm:'0',allowLowerTrim:'YES',allowUpperTrim:'YES'}});
capture('S19_METAL_COMPOUND',roofs.S19,{rows:{...compound,metalJoint:'ALIGNED_MODULE_STARTS'},material:'METAL_TILE',
  metalProfile:{...structuredClone(metalProfileDefaults),minMm:'500',maxMm:'3000',orderLengthStepMm:'10',orderLengthOriginMm:'0',allowLowerTrim:'YES',allowUpperTrim:'YES'}});
rejected('METAL_IMPOSSIBLE_LOWER_PHASE',{roof:roofs.S19,boundary:boundaryFromEave(roofs.S19,'0'),rows:compound,material:'METAL_TILE',
  metalProfile:{...structuredClone(metalProfileDefaults),maxMm:'3000',lowerEndPhaseMm:'0',allowLowerTrim:'NO'}});
rejected('S11_INCOMPATIBLE_UNIFORM_EAVES',{roof:roofs.S11,
  boundary:{faces:Object.fromEntries(['F1','F2','F3','F4'].map(id=>[id,{eaveMm:'100',ridgeMm:'0'}]))},
  rows:compound,material:'PROFILED_SHEET',metalProfile:null});
mkdirSync(new URL('./',import.meta.url),{recursive:true});
writeFileSync(new URL('./snapshots.json',import.meta.url),JSON.stringify(snapshots,null,2)+'\n');
console.log(`Captured ${Object.keys(snapshots).length} new cover snapshots; protected fixtures unchanged.`);
