// Fresh packaged runtime, synthetic inputs only. No project storage or real data.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {calculateConnectedRoofDraft,connectedDefaults} from '../verification/stage18c/app/prototype/connected-roof-draft.mjs';
import {withConnectedStandardSheets as stock} from '../verification/stage18c/app/prototype/connected-stock-draft.mjs';
import {calculateConnectedRoofDraft as acceptedBase} from '../verification/stage18c/baseline/prototype/connected-roof-draft.mjs';
const out=new URL('../verification/stage18c/',import.meta.url),cases={};
for(const [name,L,W,h]of [['P13',10000,8000,3000],['N13',12000,8000,3000],['EDGE9950',9950,8000,3000],['EDGE9951',9951,8000,3000],['H3316',10000,8000,3316],['H3317',10000,8000,3317],['SWAP_LW',8000,10000,3000]]){
 const raw={...connectedDefaults,template:'S13',params:{L:String(L),W:String(W),h:String(h)},stepMm:'10'},base=calculateConnectedRoofDraft(raw);
 assert.deepEqual(base,acceptedBase(raw));const max=Math.max(...base.schedule.map(r=>r.lengthMm));
 const row={input:raw,base,maxSelectedMm:max,stockPossible:max<=6000};
 if(max<=6000)row.snapshot=stock(base);else{assert.throws(()=>stock(base),/Общая закупка отклонена/);try{stock(base);}catch(e){row.message=e.message;}}
 cases[name]=row;
}
const nominal=cases.P13.snapshot;assert.deepEqual(nominal,JSON.parse(readFileSync(new URL('nominal-snapshot.json',out),'utf8')));
writeFileSync(new URL('number-cases.json',out),JSON.stringify(cases,null,2));
writeFileSync(new URL('candidate-snapshot.json',out),JSON.stringify(nominal,null,2));
writeFileSync(new URL('accepted-base-P13.json',out),JSON.stringify(cases.P13.base,null,2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(cases).map(([name,r])=>[name,{baseCount:r.base.metrics.blankCount,maxSelectedMm:r.maxSelectedMm,stockPossible:r.stockPossible,sourceCount:r.snapshot?.metrics.blankCount,message:r.message}])) ,null,2));
