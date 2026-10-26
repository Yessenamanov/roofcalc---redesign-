// Independent analytic / BigInt oracles and historical immutable snapshot replay.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {calculateCoverLayout} from '../prototype/cover-layout.mjs';
import {calculateMetalTileDraft} from '../prototype/metal-tile-draft.mjs';
import {connectedDefaults} from '../prototype/connected-roof-draft.mjs';
import {boundaryFromEave} from '../prototype/required-cover.mjs';
import {calculateRectangularDraft,draftDefaults} from '../prototype/rectangular-draft.mjs';
import {withStandardSheets} from '../prototype/standard-sheet-draft.mjs';
const out='verification/stage15-1-corrective';await mkdir(out,{recursive:true});const report={status:'RUNNING',historical:[],cases:[],negative:[]};
for(const [file,calculator,key]of [['verification/cover/snapshots.json',calculateCoverLayout,'calculationInput'],['verification/metal/snapshots.json',calculateMetalTileDraft,'metalInput']]){
 let count=0;for(const [name,before]of Object.entries(JSON.parse(await readFile(file,'utf8')))){if(before.error)assert.throws(()=>calculator(before[key]),e=>e.status===before.error.status&&e.message===before.error.message,name);else{const s=calculator(before[key]);assert.deepEqual(s,before);assert.equal(JSON.stringify(s),JSON.stringify(before));}count++;}report.historical.push({file,count,byteEquivalent:true});
}
const roof={...structuredClone(connectedDefaults),stepMm:'10'},input={roof,material:'PROFILED_SHEET',metalProfile:null,boundary:boundaryFromEave(roof,'0','0'),rows:{mode:'WHOLE',endLapMm:'200',maxParts:'4',metalJoint:'UNKNOWN'}},s=withStandardSheets(calculateCoverLayout(input));
const h=Math.sqrt(34)*1000,E=12000,G=1150,W=1100,N=11;
const expected={sheets:22,purchasedRunningMm:22*6000,purchasedAreaMm2:22*6000*G,
 cutTargetsMm:[5000,5840],requiredMm:[5000,h],sourceLengthOffcutMm:N*(6000-5000)+N*(6000-5840),finishingLengthOffcutMm:N*(5840-h),
 retainedAreaMm2:(E+(N-1)*(G-W))*(5000+h),requiredCoverAreaMm2:E*(5000+h),sideLapAreaMm2:(N-1)*(G-W)*(5000+h),widthOffcutAreaMm2:150*(5000+h)};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} != ${b}`);
near(s.metrics.runningLengthMm,expected.purchasedRunningMm);near(s.metrics.grossAreaMm2,expected.purchasedAreaMm2);near(s.metrics.retainedAreaMm2,expected.retainedAreaMm2);near(s.metrics.coverAreaMm2,expected.requiredCoverAreaMm2);near(s.metrics.sideLapAreaMm2,expected.sideLapAreaMm2);near(s.metrics.sideCutAreaMm2,expected.widthOffcutAreaMm2);near(s.metrics.sourceLengthOffcutAreaMm2,expected.sourceLengthOffcutMm*G);near(s.metrics.finishingLengthOffcutAreaMm2,expected.finishingLengthOffcutMm*G);
near(expected.purchasedAreaMm2,expected.retainedAreaMm2+(expected.sourceLengthOffcutMm+expected.finishingLengthOffcutMm)*G+expected.widthOffcutAreaMm2);
report.cases.push({name:'Analytic S19 / 22 distinct stock sheets / exact square-root need / 10mm grid',input,expected,actual:s.metrics,firstF2:s.schedule.find(r=>r.faceId==='F2'),lastF2:s.schedule.at(-1),pass:true});
for(const raw of [{slope1Mm:'6000.000001'},{slope1Mm:'5999.999999',stepMm:'7'},{slope1Mm:'5000',minMm:'6001'},{slope1Mm:'5990',eaveMm:'11'}]){
 let error;try{withStandardSheets(calculateRectangularDraft({...draftDefaults,...raw}));}catch(e){error=e;}assert.ok(error);report.negative.push({raw,error:error.message,pass:true});
}
report.status='PASS';await writeFile(out+'/numbers.json',JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,historical:report.historical.reduce((n,r)=>n+r.count,0),oracle:expected}));
