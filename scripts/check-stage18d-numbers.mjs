import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {calculateConnectedRoofDraft as roof,connectedDefaults} from '../verification/stage18d/app/prototype/connected-roof-draft.mjs';
import {withConnectedStandardSheets as stock} from '../verification/stage18d/app/prototype/connected-stock-draft.mjs';
import {tryPlanSourceAllocation as plan} from '../verification/stage18d/app/prototype/source-allocation-draft.mjs';
import {withConnectedStandardSheets as accepted} from '../verification/stage18d/baseline/prototype/connected-stock-draft.mjs';
const raw=(params={},other={})=>({...connectedDefaults,template:'S13',params:{L:'10000',W:'8000',h:'3000',...params},stepMm:'10',...other});
const out=new URL('../verification/stage18d/',import.meta.url),results=[];
for(const [id,input]of [['P13',raw()],['L9950',raw({L:'9950'})],['L9951',raw({L:'9951'})],['H3316',raw({h:'3316'})],['S11',{...connectedDefaults,template:'S11',params:{L:'12000',W:'8000',a:'3000',h:'3000'},stepMm:'10'}],['S12',{...connectedDefaults,template:'S12',params:{L:'12000',W:'8000',a:'2000',c:'2400',r:'3500',h:'2800'},stepMm:'10'}]]){
  const s=stock(roof(input)),before=JSON.stringify(s),r=plan(s);assert.deepEqual(s,accepted(roof(input)));assert.equal(JSON.stringify(s),before);assert.equal(r.status,id==='P13'?'AVAILABLE_TEST_ONLY':'UNAVAILABLE');
  if(id==='P13'){writeFileSync(new URL('snapshot.json',out),JSON.stringify(s,null,2));writeFileSync(new URL('allocation.json',out),JSON.stringify(r.candidate,null,2));}
  results.push({id,stockSources:s.metrics.blankCount,runningLengthMm:s.metrics.runningLengthMm,comparison:r.status,acceptedSnapshotDeepEqual:true});
}
for(const [id,p]of [['N13',{L:'12000'}],['H3317',{h:'3317'}]]){assert.throws(()=>stock(roof(raw(p))),/Общая закупка отклонена/);results.push({id,wholeRoofStop:true});}
writeFileSync(new URL('numbers.json',out),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
