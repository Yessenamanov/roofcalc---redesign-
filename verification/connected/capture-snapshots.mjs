// Reproducible evidence: source fixtures are imported, never rewritten.
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {calculateConnectedRoofDraft as calculate,connectedDefaults,connectedTemplates} from '../../prototype/connected-roof-draft.mjs';
const result={},fixtures=JSON.parse(readFileSync(new URL('../../ROOF_GEOMETRY_ORACLES.json',import.meta.url))).positives;
for(const t of connectedTemplates){
  const fixture=fixtures.find(x=>x.id===t.id),v=fixture.vertices;
  // Recover dimensions from the original shared coordinates, rather than copied
  // area/strip answers or the module's example dimension constants.
  const params={L:v.E1[0],W:v.E2[1],h:(v.R0??v.A)[2]};
  for(const key of Object.keys(t.defaults)){
    if(key==='r')params.r=v.R0[1];if(key==='a')params.a=v.R0[0];if(key==='c')params.c=v.E1[0]-v.R1[0];
  }
  const raw={...connectedDefaults,template:t.id,params:Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)]))};
  result[t.id]=calculate(raw);
  result[t.id+'_EDITED']=calculate({...raw,params:{...raw.params,L:'14000',W:'10000',h:'3500'},minMm:'501',stepMm:'10'});
}
const raw=result.S12.input;
result.S12_MIRROR=calculate({...raw,params:{...raw.params,a:'2400',c:'2000',r:'4500'}});
result.S13_MULTILAP=calculate({...result.S13.input,grossWidthMm:'3100',workingWidthMm:'100'});
result.S19_MAX=calculate({...result.S19.input,maxMm:'5000',stepMm:'10'});
const dir=new URL('./',import.meta.url);mkdirSync(dir,{recursive:true});
writeFileSync(new URL('snapshots.json',dir),JSON.stringify(result,null,2)+'\n');
console.log('Captured '+Object.keys(result).length+' connected DRAFT snapshots from source JSON.');
