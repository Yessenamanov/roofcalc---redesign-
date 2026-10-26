import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {calculateConnectedRoofDraft as roof,connectedDefaults as defaults} from '../verification/stage18e/app/prototype/connected-roof-draft.mjs';
import {withConnectedStandardSheets as stock} from '../verification/stage18e/app/prototype/connected-stock-draft.mjs';
import {withStandardSheets} from '../verification/stage18e/app/prototype/standard-sheet-draft.mjs';
import {calculateTrapezoidDraft,trapezoidDefaults} from '../verification/stage18e/app/prototype/trapezoid-draft.mjs';
import {withTrapezoidStandardSheets} from '../verification/stage18e/app/prototype/trapezoid-stock-draft.mjs';
import {tryPlanSourceAllocation as coCut} from '../verification/stage18e/app/prototype/source-allocation-draft.mjs';
import {withConnectedStandardSheets as accepted} from '../verification/stage18e/baseline/prototype/connected-stock-draft.mjs';
const out=new URL('../verification/stage18e/',import.meta.url),results=[];
const raw=(p={},more={})=>({...defaults,template:'S20',params:{L:'12000',W:'8000',r:'4000',h:'3000',c:'3000',...p},stepMm:'10',...more});
for(const [id,input]of [['S20',raw()],['H4472',raw({h:'4472'})],['H4473',raw({h:'4473'})],['C5196',raw({c:'5196'})],['C5200',raw({c:'5200'})],['ASYMMETRIC',raw({r:'3500',c:'2500'})],['THIN',raw({L:'12151'})],['WORK1150',raw({},{workingWidthMm:'1150'})]]){
 const b=roof(input),max=Math.max(...b.schedule.map(r=>r.lengthMm));if(max>6000){assert.throws(()=>stock(b),/Общая закупка отклонена/);results.push({id,max,wholeRoofStop:true});continue;}
 const s=stock(b);assert.equal(coCut(s).status,'UNAVAILABLE');writeFileSync(new URL(id+'-snapshot.json',out),JSON.stringify(s,null,2));results.push({id,max,sources:s.metrics.blankCount,purchasedLengthMm:s.metrics.runningLengthMm,grossAreaMm2:s.metrics.grossAreaMm2,coCut:'UNAVAILABLE'});
}
for(const [template,params]of [['S11',{L:'12000',W:'8000',a:'3000',h:'3000'}],['S12',{L:'12000',W:'8000',a:'2000',c:'2400',r:'3500',h:'2800'}],['S13',{L:'10000',W:'8000',h:'3000'}]]){const b=roof({...defaults,template,params,stepMm:'10'}),s=stock(b);assert.deepEqual(s,accepted(b));results.push({id:template,acceptedDeepEqual:true,sources:s.metrics.blankCount,coCut:coCut(s).status});}
const s19=withStandardSheets(roof({...defaults,template:'S19',params:{L:'12000',W:'9000',r:'4000',h:'3000'},stepMm:'10'})),t17=withTrapezoidStandardSheets(calculateTrapezoidDraft({...trapezoidDefaults,stepMm:'10'}));
for(const [id,s,count,run,gross]of [['S19',s19,22,132000,151800000],['T17',t17,6,36000,41400000]]){assert.equal(s.metrics.blankCount,count);assert.equal(s.metrics.runningLengthMm,run);assert.equal(s.metrics.grossAreaMm2,gross);results.push({id,sources:count,runningLengthMm:run,grossAreaMm2:gross});}
writeFileSync(new URL('numbers.json',out),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
