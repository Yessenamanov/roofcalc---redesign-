// Capture only; all expected geometry/lengths are calculated independently in Python.
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {calculateMetalTileDraft as calculate} from '../../prototype/metal-tile-draft.mjs';
import {connectedDefaults,connectedTemplates} from '../../prototype/connected-roof-draft.mjs';
import {metalProfileDefaults} from '../../prototype/metal-tile-rules.mjs';
const fixtures=JSON.parse(readFileSync(new URL('../../ROOF_GEOMETRY_ORACLES.json',import.meta.url))).positives;
const result={};
const profile=patch=>({...structuredClone(metalProfileDefaults),...patch});
const run=(roof,patch={})=>calculate({roof,profile:profile(patch)});
for(const t of connectedTemplates){
  const v=fixtures.find(x=>x.id===t.id).vertices;
  const params={L:v.E1[0],W:v.E2[1],h:(v.R0??v.A)[2]};
  for(const key of Object.keys(t.defaults)){
    if(key==='r')params.r=v.R0[1];if(key==='a')params.a=v.R0[0];if(key==='c')params.c=v.E1[0]-v.R1[0];
  }
  const roof={...connectedDefaults,template:t.id,params:Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)]))};
  result[t.id]=run(roof);
  result[t.id+'_EDITED']=run({...roof,params:{...roof.params,L:'14000',W:'10000',h:'3500'}},
    {minMm:'501',orderLengthStepMm:'10',orderLengthOriginMm:'3'});
  result[t.id+'_RTL']=run(roof,{installationDirection:'RIGHT_TO_LEFT',orderLengthStepMm:'10',orderLengthOriginMm:'0'});
}
const small=(run,rise)=>({...result.S19.input,params:{L:'2400',W:String(2*run),r:String(run),h:String(rise)}});
const forbidden={orderLengthStepMm:'10',orderLengthOriginMm:'0',forbiddenIntervals:[{fromMm:'720',toMm:'800',includeFrom:true,includeTo:true}]};
for(const [name,span,rise] of [['720',576,432],['740',700,240],['800',640,480],['810',648,486]])
  result['LENGTH_'+name]=run(small(span,rise),forbidden);
result.GRID_ORIGIN=run(small(700,240),{orderLengthStepMm:'10',orderLengthOriginMm:'3'});
result.PHASE_ALIGNED=run(small(700,240),{orderLengthStepMm:'10',orderLengthOriginMm:'0',upperEndPhaseMm:'0'});
result.PHASE_INCOMPATIBLE=run(small(700,240),{orderLengthStepMm:'10',orderLengthOriginMm:'3',upperEndPhaseMm:'0'});
result.LOWER_INCOMPATIBLE=run(small(700,240),{lowerEndPhaseMm:'0',allowLowerTrim:'NO'});
result.MAX_FAILED=run(small(700,240),{...forbidden,maxMm:'800'});
result.GRID_UNKNOWN_ORIGIN=run(small(700,240),{orderLengthStepMm:'10'});
result.MODULE_UNKNOWN_PHASE=run(small(700,240),{modulePhaseMm:''});
result.TRIM_WAIVES_UPPER=run(small(700,240),{orderLengthStepMm:'10',orderLengthOriginMm:'0',upperEndPhaseMm:'0',allowUpperTrim:'YES'});
const dir=new URL('./',import.meta.url);mkdirSync(dir,{recursive:true});
writeFileSync(new URL('snapshots.json',dir),JSON.stringify(result,null,2)+'\n');
console.log(`Captured ${Object.keys(result).length} metal DRAFT snapshots; five source JSON records preserved.`);
