// Read-only reproduction from an EXTRACTED candidate app.
// Usage: node source/replay_s13_base.mjs /path/to/extracted/app /tmp/p13-base.json
// It imports the app's own runtime; it does not enable stock or mutate checkout.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
const root=process.argv[2],out=process.argv[3];
if(!root||!out)throw new Error('Need extracted app root and output JSON path.');
const url=pathToFileURL(resolve(root,'prototype/connected-roof-draft.mjs')).href;
const {calculateConnectedRoofDraft,connectedDefaults}=await import(url);
for(const [tag,L,W,h] of [['P13',10000,8000,3000],['N13',12000,8000,3000],['EDGE_BELOW',9950,8000,3000],['EDGE_ABOVE',9951,8000,3000],['H_BELOW',10000,8000,3316],['H_ABOVE',10000,8000,3317]]){
 const res=calculateConnectedRoofDraft({...structuredClone(connectedDefaults),template:'S13',params:{L:String(L),W:String(W),h:String(h)},stepMm:'10'});
 const lengths=res.schedule.map(r=>r.lengthMm),max=Math.max(...lengths);
 console.log(tag,'virtual',res.metrics.blankCount,'max selected',max,'all ≤6000?',max<=6000,'no ridge?',!res.edges.some(e=>e.kind==='RIDGE'));
 if(tag==='P13')writeFileSync(resolve(out),JSON.stringify(res,null,2));
}
