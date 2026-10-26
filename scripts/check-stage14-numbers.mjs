// Limited Stage14 audit. Independent arithmetic/3D projection/clipping, never a production oracle.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {calculateRectangularDraft,draftDefaults} from '../prototype/rectangular-draft.mjs';
import {emptySurvey,confirmSurveyTrim,calculateSurveyDraft} from '../prototype/survey-draft.mjs';
import {calculateTrapezoidDraft,trapezoidDefaults} from '../prototype/trapezoid-draft.mjs';
import {calculateConnectedRoofDraft,connectedDefaults} from '../prototype/connected-roof-draft.mjs';
import {calculateCoverLayout,rowDefaults} from '../prototype/cover-layout.mjs';
import {boundaryFromEave} from '../prototype/required-cover.mjs';
import {calculateMetalTileDraft} from '../prototype/metal-tile-draft.mjs';
import {metalProfileDefaults,normalizeMetalProfile,chooseMetalLength} from '../prototype/metal-tile-rules.mjs';
import {makeProject,serializeProjectArchive,parseProjectArchive} from '../prototype/project-data.mjs';

const started=performance.now(),out='verification/stage14';
await mkdir(out,{recursive:true});
const report={status:'RUNNING',seed:'STAGE14-distinguishing-cases-v1-no-random-sweep',oracle:'Independent BigInt fixed-point arithmetic; separately constructed 3D vertices projected into surface axes; local half-plane polygon clipping; independent sheet ledger and union coverage checks',historical:[],cases:[],negative:[],sequences:[]};
const near=(a,b,label,tol=1e-6)=>assert.ok(Math.abs(a-b)<=Math.max(tol,Math.abs(b)*1e-12),`${label}: ${a} != ${b}`);
const area=p=>Math.abs(p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a[0]*b[1]-a[1]*b[0];},0))/2;
const clip=(polygon,axis,bound,lower)=>{
  const out=[];for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length],ai=lower?a[axis]>=bound:a[axis]<=bound,bi=lower?b[axis]>=bound:b[axis]<=bound;
    if(ai)out.push(a.slice());if(ai!==bi){const t=(bound-a[axis])/(b[axis]-a[axis]);const p=a.map((v,j)=>v+t*(b[j]-v));p[axis]=bound;out.push(p);}
  }return out;
};
const boxClip=(p,x0,x1,y0=0,y1=1e7)=>clip(clip(clip(clip(p,0,x0,true),0,x1,false),1,y0,true),1,y1,false);
function gates(s){assert.equal(s.orderExportAllowed,false);assert.equal(s.status,'DRAFT');assert.equal(s.factoryStatus,'UNVERIFIED_PROFILE');assert.equal(new Set(s.schedule.map(r=>r.id)).size,s.schedule.length);assert.equal(s.metrics.blankCount,s.schedule.length);assert.equal(s.groups.reduce((n,g)=>n+g.count,0),s.schedule.length);}
function ledger(s,polygons){
  gates(s);let gross=0,retained=0,running=0;
  for(const d of s.drawings){const poly=polygons.get(d.faceId);assert.ok(poly,d.faceId);
    const rows=s.schedule.filter(r=>r.faceId===d.faceId);assert.equal(rows.length,d.sheets.length);
    for(const sheet of d.sheets){const r=rows.find(r=>r.id===sheet.id);assert.ok(r);assert.equal(r.lengthMm,sheet.blank.height);assert.equal(r.widthMm,sheet.blank.width);assert.deepEqual(r.cuts,sheet.cuts);assert.equal(r.sequence,sheet.sequence);
      const {x,y,width,height}=sheet.blank;
      // The chosen stock may extend beyond the segment's retained upper boundary.
      // For a compound segment, that boundary is its outgoing end-joint upper edge.
      const outgoing=s.joints?.find(j=>j.lowerSheetId===r.id),retainedTop=outgoing?outgoing.endMm:y+r.requiredLengthMm;
      near(retainedTop-y,r.requiredLengthMm,'segment demand '+r.id);
      const kept=boxClip(poly,x,x+width,y,retainedTop);const ka=area(kept);
      near(ka,area(sheet.keptPolygon??[[sheet.kept.x,sheet.kept.y],[sheet.kept.x+sheet.kept.width,sheet.kept.y],[sheet.kept.x+sheet.kept.width,sheet.kept.y+sheet.kept.height],[sheet.kept.x,sheet.kept.y+sheet.kept.height]]),'sheet retained '+r.id);
      if(r.retainedAreaMm2!==undefined)near(r.retainedAreaMm2,ka,'row retained '+r.id);
      assert.ok(height+1e-7>=r.requiredLengthMm);gross+=width*height;running+=height;retained+=ka;
    }
    // Between every pair of blank/contour x events, all coverage intervals vary linearly.
    // Check roof boundaries at both ends and midpoint against the union of active blank intervals.
    const xs=[...new Set([...poly.map(p=>p[0]),...d.sheets.flatMap(x=>[x.blank.x,x.blank.x+x.blank.width])])].sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i++)for(const t of [.000001,.5,.999999]){
      const x=xs[i-1]+(xs[i]-xs[i-1])*t,ys=[];
      for(let j=0;j<poly.length;j++){const a=poly[j],b=poly[(j+1)%poly.length];if(x>=Math.min(a[0],b[0])&&x<=Math.max(a[0],b[0])&&a[0]!==b[0])ys.push(a[1]+(x-a[0])/(b[0]-a[0])*(b[1]-a[1]));}
      if(ys.length<2)continue;const lo=Math.min(...ys),hi=Math.max(...ys);if(hi-lo<1e-8)continue;
      const intervals=d.sheets.filter(s=>x>s.blank.x&&x<s.blank.x+s.blank.width).map(s=>[s.blank.y,s.blank.y+s.requiredLengthMm]).sort((a,b)=>a[0]-b[0]);let end=lo;
      for(const [a,b]of intervals){if(b<end)continue;assert.ok(a<=end+1e-7,`uncovered vertical gap ${d.faceId} x=${x}`);end=Math.max(end,b);}assert.ok(end>=hi-1e-7,`short coverage ${d.faceId} x=${x}`);
    }
  }
  const cover=[...polygons.values()].reduce((n,p)=>n+area(p),0);near(s.metrics.coverAreaMm2,cover,'independent cover');near(s.metrics.grossAreaMm2,gross,'independent gross');near(s.metrics.runningLengthMm,running,'independent running');near(s.metrics.lapAreaMm2,retained-cover,'independent laps');near(s.metrics.removedAreaMm2,gross-retained,'independent removed');
  return {coverAreaMm2:cover,grossAreaMm2:gross,retainedAreaMm2:retained,lapAreaMm2:retained-cover,removedAreaMm2:gross-retained,blankCount:s.schedule.length,runningLengthMm:running};
}

try{
  for(const [file,calculator,inputKey]of [['verification/cover/snapshots.json',calculateCoverLayout,'calculationInput'],['verification/metal/snapshots.json',calculateMetalTileDraft,'metalInput']]){
    const entries=Object.entries(JSON.parse(await readFile(file,'utf8')));let successes=0,rejections=0;
    for(const [key,before]of entries){if(before.error){assert.throws(()=>calculator(before[inputKey]),e=>e.status===before.error.status&&e.message===before.error.message,key);rejections++;}else{const after=calculator(before[inputKey]);assert.deepEqual(after,before,key);assert.equal(JSON.stringify(after),JSON.stringify(before),key);successes++;}}
    report.historical.push({file,count:entries.length,successes,rejections,comparison:'deepStrictEqual and JSON byte equality',pass:true});
  }

  const U=1000000n,toQ=x=>{const[a,b='']=String(x).replace(',','.').split('.');return BigInt(a)*U+BigInt(b.padEnd(6,'0'));},mm=x=>Number(x)/1e6,mm2=x=>Number(x)/1e12,ceil=(a,b)=>(a+b-1n)/b;
  const fixture=()=>{const raw={...draftDefaults,widthMm:'9950.001',minMm:'500',maxMm:'8000',stepMm:'10'},survey=emptySurvey();survey.mode='SURVEY';for(const[id,ls]of [['F1',['5000','5201']],['F2',['6000','6103']]]){const f=survey.faces[id];f.commonDatum.start='EAVE_LINE';f.commonDatum.end='RIDGE_AXIS';f.observations.left.lengthMm=ls[0];f.observations.right.lengthMm=ls[1];}return {raw,survey};};
  function surveyOracle(raw,survey){const E=toQ(raw.widthMm),G=toQ(raw.grossWidthMm),W=toQ(raw.workingWidthMm),count=E<=G?1n:1n+ceil(E-G,W);const expected=[];let gross=0n,cover=0n,running=0n,lap=0n;
    for(const[id,f]of Object.entries(survey.faces)){const values=[];for(const[key,o]of Object.entries(f.observations)){if(key==='interior'&&!o.lengthMm&&!o.positionMm)continue;const d=f.datumMode==='COMMON'?f.commonDatum:o.datum;values.push(toQ(o.lengthMm)-(d.start==='COVER_EDGE'?toQ(d.includedEaveMm):0n)+(d.end==='COVER_EDGE'?toQ(d.includedRidgeMm):0n));}const structural=values.reduce((a,b)=>a>b?a:b),required=structural+toQ(raw.eaveMm)-toQ(raw.ridgeMm);let length=required+(survey.trimAllowanceMm?toQ(survey.trimAllowanceMm):0n);if(raw.minMm&&length<toQ(raw.minMm))length=toQ(raw.minMm);if(raw.stepMm)length=ceil(length,toQ(raw.stepMm))*toQ(raw.stepMm);const kept=E-(count-1n)*W;expected.push({faceId:id,count:Number(count),requiredLengthMm:mm(required),lengthMm:mm(length),lastUsefulWidthMm:mm(count===1n?E:kept-(G-W))});gross+=count*G*length;cover+=E*required;running+=count*length;lap+=(count-1n)*(G-W)*required;}
    return {faces:expected,metrics:{grossAreaMm2:mm2(gross),coverAreaMm2:mm2(cover),runningLengthMm:mm(running),lapAreaMm2:mm2(lap),removedAreaMm2:mm2(gross-cover-lap)}};
  }
  function surveyCase(name,f){if(f.survey.trimConfirmed)f.survey=confirmSurveyTrim(f.raw,f.survey);const before=JSON.stringify(f),expected=surveyOracle(f.raw,f.survey),s=calculateSurveyDraft(f.raw,f.survey);gates(s);assert.equal(JSON.stringify(f),before);for(const e of expected.faces){const a=s.faces.find(x=>x.faceId===e.faceId),edge=s.survey.edgeChecks.find(x=>x.faceId===e.faceId);assert.equal(a.count,e.count);near(a.requiredLengthMm,e.requiredLengthMm,name);near(a.lengthMm,e.lengthMm,name);near(edge.lastUsefulCoverageMm,e.lastUsefulWidthMm,name);for(const r of s.schedule.filter(r=>r.faceId===e.faceId)){near(r.lengthMm,e.lengthMm,name);near(r.requiredLengthMm,e.requiredLengthMm,name);}}
    for(const[k,v]of Object.entries(expected.metrics))near(s.metrics[k],v,name+' '+k);report.cases.push({name,input:f,expected,actual:{faces:s.faces,metrics:s.metrics,edgeChecks:s.survey.edgeChecks},pass:true});return s;
  }
  const narrow=surveyCase('Near-zero last useful width is kept, identified and not approved',fixture());near(narrow.survey.edgeChecks[0].lastUsefulCoverageMm,.001,'0.001 mm edge');assert.ok(narrow.diagnostics.some(d=>d.code==='NARROW_EDGE_UNVERIFIED'));assert.match(narrow.diagnostics.map(d=>d.message).join(' '),/креплен|не подтвержден/);
  {const f=fixture();Object.assign(f.survey.faces.F1.observations.interior,{lengthMm:'5357.123456',positionMm:'9930'});surveyCase('Interior maximum beats both side measurements',f);}
  {const f=fixture();Object.assign(f.raw,{eaveMm:'70',ridgeMm:'50'});const d=f.survey.faces.F1.commonDatum;Object.assign(d,{start:'COVER_EDGE',end:'COVER_EDGE',includedEaveMm:'70',includedRidgeMm:'50'});surveyCase('Already included eave and ridge are not counted twice',f);}
  {const f=fixture();Object.assign(f.raw,{eaveMm:'70',ridgeMm:'50'});const face=f.survey.faces.F1;face.datumMode='INDIVIDUAL';face.observations.left.datum={start:'EAVE_LINE',end:'RIDGE_AXIS',includedEaveMm:'',includedRidgeMm:''};face.observations.right.datum={start:'COVER_EDGE',end:'COVER_EDGE',includedEaveMm:'70',includedRidgeMm:'50'};surveyCase('Different explicitly known datums normalize before maximum',f);}
  {const f=fixture();Object.assign(f.survey,{trimAllowanceMm:'35',trimEnd:'UPPER',trimConfirmed:true});surveyCase('35 mm upper stock changes blank but preserves coverage',f);}
  {const f=fixture();Object.assign(f.raw,{widthMm:'2250.000001',stepMm:'0.001',minMm:'6200.001'});surveyCase('Minimum then thousandth grid and width threshold',f);}
  {const f=fixture();Object.assign(f.raw,{widthMm:'1150',stepMm:'30'});surveyCase('One full physical width is one sheet per face',f);}
  {const f=fixture();Object.assign(f.raw,{widthMm:'1150.000001'});surveyCase('One millionth above full width adds second sheet',f);}

  const reject=(name,fn,pattern)=>{let error;try{fn();}catch(e){error=e;}assert.ok(error,name+' must reject');if(pattern)assert.match(error.message,pattern);report.negative.push({name,message:error.message,field:error.field??null,pass:true});};
  for(const[name,mutate,rx]of [
    ['Unknown measurement point',f=>f.survey.faces.F1.commonDatum.start='UNKNOWN',/начало и конец/],
    ['Interior point lies outside changed width',f=>{Object.assign(f.survey.faces.F1.observations.interior,{lengthMm:'5350',positionMm:'9900'});f.raw.widthMm='9800';},/между левым и правым/],
    ['Partial observation',f=>f.survey.faces.F1.observations.right.lengthMm='',/Введите размер/],
    ['Interior position without measurement',f=>f.survey.faces.F2.observations.interior.positionMm='5000',/Введите размер/],
    ['Manufacturing grid exceeds maximum',f=>Object.assign(f.raw,{stepMm:'300',maxMm:'6200'}),/превышает/],
    ['Positive allowance without assertion',f=>Object.assign(f.survey,{trimAllowanceMm:'35',trimEnd:'UPPER'}),/подтвердите/],
    ['Lower trim unsupported',f=>Object.assign(f.survey,{trimAllowanceMm:'35',trimEnd:'LOWER',trimConfirmed:true}),/Нижняя подрезка/]
  ]){const f=fixture();mutate(f);reject(name,()=>calculateSurveyDraft(f.raw,f.survey),rx);}

  {const f=fixture();Object.assign(f.survey,{trimAllowanceMm:'35',trimEnd:'UPPER'});f.survey=confirmSurveyTrim(f.raw,f.survey);const original=JSON.stringify(f),states=[];
    for(const[field,value]of Object.entries({profile:'MP20',grossWidthMm:'1200',workingWidthMm:'1050',minMm:'600',maxMm:'7500',stepMm:'25'})){const changed={...f.raw,[field]:value};reject('Bound approval rejects changed '+field,()=>calculateSurveyDraft(changed,f.survey),/Повторно проверьте/);const fresh=confirmSurveyTrim(changed,f.survey);gates(calculateSurveyDraft(changed,fresh));states.push({field,value,staleRejected:true,freshAccepted:true});}
    reject('Bound approval rejects changed allowance',()=>calculateSurveyDraft(f.raw,{...f.survey,trimAllowanceMm:'36'}),/Повторно проверьте/);reject('Bound approval rejects other material',()=>calculateSurveyDraft(f.raw,f.survey,{material:'METAL_TILE'}),/только для профлиста/);
    const data={fields:{shape:'RECTANGLE',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19'},cover:{expanded:false,values:{}},sheetState:null,survey:f.survey};const p=makeProject({id:'stage14-test-only',name:'synthetic survey',data});const roundTrip=parseProjectArchive(serializeProjectArchive([p]))[0];assert.deepEqual(roundTrip,p);gates(calculateSurveyDraft(f.raw,roundTrip.data.survey));reject('Imported mismatched profile',()=>calculateSurveyDraft({...f.raw,profile:'MP20'},roundTrip.data.survey),/Повторно проверьте/);assert.equal(JSON.stringify(f),original);
    const changedGeometry={...f.raw,widthMm:'11000'};const evaluated=calculateSurveyDraft(changedGeometry,f.survey);assert.equal(evaluated.survey.raw.faces.F1.observations.left.lengthMm,'5000');assert.equal(evaluated.survey.edgeChecks[0].lastSheetId,'F1-10');states.push({geometryChanged:true,sourceObservationsPreserved:true,note:'Core assertion concerns profile/cut/allowance; browser UI reset is checked separately.'});report.sequences.push({name:'Confirm → change conditions → reject stale → reconfirm → JSON reopen → mismatched import',states,pass:true});
  }

  const defaults={S19:{L:12001,W:9001,r:4000,h:3000},S20:{L:12001,W:8001,r:4000,h:3000,c:3000},S11:{L:12001,W:8001,h:3000,a:3000},S12:{L:12001,W:8001,r:3500,h:2800,a:2000,c:2400},S13:{L:12001,W:8001,h:3000}};
  const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{const l=Math.hypot(...a);return a.map(x=>x/l);};
  function modelOracle(family,p){const{L,W,h}=p,r=p.r??W/2,a=family==='S19'||family==='S20'?0:p.a,c=family==='S19'?0:family==='S11'?a:p.c;const v={E0:[0,0,0],E1:[L,0,0],E2:[L,W,0],E3:[0,W,0]};let fs;if(family==='S13'){v.A=[L/2,W/2,h];fs=[['E0','E1','A'],['E1','E2','A'],['E2','E3','A'],['E3','E0','A']];}else{v.R0=[a,r,h];v.R1=[L-c,r,h];const all=[['E0','E1','R1','R0'],['E1','E2','R1'],['E2','E3','R0','R1'],['E3','E0','R0']];fs=family==='S19'?[all[0],all[2]]:family==='S20'?all.slice(0,3):all;}
    const polygons=new Map();for(let i=0;i<fs.length;i++){const face=fs[i].map(k=>v[k]),origin=face[0],u=unit(sub(face[1],origin)),normal=unit(cross(sub(face[1],origin),sub(face[2],origin))),vv=unit(cross(normal,u));polygons.set('F'+(i+1),face.map(q=>{const a=sub(q,origin);return [dot(a,u),dot(a,vv)];}));}return {vertices:v,polygons};
  }
  for(const[family,params]of Object.entries(defaults)){
    const raw={...structuredClone(connectedDefaults),template:family,params:Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)])),minMm:'500',maxMm:'12000',stepMm:'10'},oracle=modelOracle(family,params),simple=calculateConnectedRoofDraft(raw);const simpleLedger=ledger(simple,oracle.polygons);near(simple.metrics.roofAreaMm2,simpleLedger.coverAreaMm2,'3D original area '+family);assert.deepEqual(simple.geometryInput.model.vertices,oracle.vertices);report.cases.push({name:family+' independent 3D chart/strip geometry, including odd dimensions',input:raw,expected:simpleLedger,pass:true});
    for(const compound of [false,true]){const roof={...raw,maxMm:compound?'3000':'12000'},input={roof,boundary:boundaryFromEave(roof,'0','0'),material:'PROFILED_SHEET',metalProfile:null,rows:{...rowDefaults,mode:compound?'AUTO':'WHOLE',endLapMm:'200'}},s=calculateCoverLayout(input);const result=ledger(s,oracle.polygons);assert.equal(s.joints.length>0,compound);for(const j of s.joints){near(j.endMm-j.startMm,200,'explicit end lap');assert.equal(j.technology,'UNVERIFIED');assert.ok(s.schedule.some(r=>r.id===j.lowerSheetId)&&s.schedule.some(r=>r.id===j.upperSheetId));}for(const r of s.schedule){assert.ok(r.lengthMm<=Number(roof.maxMm));assert.equal(r.lengthMm%10,0);assert.equal(r.lengthRulesPassed,true);}if(family!=='S19')assert.ok(s.schedule.some(r=>r.cuts.some(c=>c.edge==='DIAGONAL')));report.cases.push({name:family+' '+(compound?'compound':'whole')+' RequiredCover and ledger',input,expected:result,actual:{joints:s.joints.length,sheets:s.schedule.length},pass:true});}
  }
  {const raw={...trapezoidDefaults,bottomMm:'6001',topMm:'4501',offsetMm:'503',heightMm:'4003',stepMm:'10'},poly=[[0,0],[6001,0],[5004,4003],[503,4003]],s=calculateTrapezoidDraft(raw),result=ledger(s,new Map([['F1',poly]]));near(result.coverAreaMm2,(6001+4501)*4003/2,'analytic trapezoid');report.cases.push({name:'Trapezoid independent polygon / diagonal cut / gross ledger',input:raw,expected:result,pass:true});}

  {const family='S19',params=defaults.S19,oracle=modelOracle(family,params),roof={...structuredClone(connectedDefaults),template:family,params:Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)]))};const profile={...structuredClone(metalProfileDefaults),minMm:'500',maxMm:'12000',orderLengthStepMm:'10',orderLengthOriginMm:'0',allowLowerTrim:'YES',allowUpperTrim:'YES'};const snapshots=[];
    for(const direction of ['LEFT_TO_RIGHT','RIGHT_TO_LEFT']){const input={roof,profile:{...profile,installationDirection:direction}},s=calculateMetalTileDraft(input);ledger(s,oracle.polygons);snapshots.push(s);report.cases.push({name:'Synthetic metal installation order '+direction,input,actual:{first:s.schedule[0].id,last:s.schedule.at(-1).id},pass:true});}
    const a=new Map(snapshots[0].schedule.map(r=>[r.id,r]));for(const r of snapshots[1].schedule){const before=a.get(r.id);assert.deepEqual(r.cut_contour,before.cut_contour);assert.equal(r.lengthMm,before.lengthMm);assert.equal(r.origin.u,before.origin.u);const count=snapshots[1].schedule.filter(x=>x.faceId===r.faceId).length;assert.equal(r.installationSequence,count-r.sequence+1);}report.sequences.push({name:'Switch installation direction: geometry stays fixed, installation sequence reverses',pass:true});
  }
  for(const[description,modify,required,expectedLength,expectedPass]of [
    ['Forbidden closed interval skips to next explicit grid',p=>p.forbiddenIntervals=[{fromMm:'5000',toMm:'5200',includeFrom:true,includeTo:true}],5100,5210,true],
    ['Grid rounding exceeds max and must fail',p=>p.maxMm='5105',5101,5101,false],
    ['All candidate lengths forbidden to max',p=>{p.maxMm='5200';p.forbiddenIntervals=[{fromMm:'5000',toMm:'5200',includeFrom:true,includeTo:true}];},5100,5100,false]
  ]){const p={...structuredClone(metalProfileDefaults),orderLengthStepMm:'10',orderLengthOriginMm:'0',allowUpperTrim:'YES',allowLowerTrim:'YES'};modify(p);const choice=chooseMetalLength({n:String(required*required),d:'1'},normalizeMetalProfile(p));assert.equal(choice.rulesPassed,expectedPass);assert.equal(choice.lengthMm,expectedLength);assert.equal(choice.profileStatus,'UNVERIFIED_PROFILE');report.cases.push({name:description,input:{profile:p,required},expected:{lengthMm:expectedLength,rulesPassed:expectedPass},actual:choice,pass:true});}
  {const raw={...draftDefaults,slope1Mm:'5101',maxMm:'5105',stepMm:'10'},s=calculateRectangularDraft(raw);assert.equal(s.factoryStatus,'EXPLICIT_LENGTH_RULES_FAILED');assert.equal(s.faces[0].lengthMm,5110);assert.equal(s.faces[0].exceedsMax,true);assert.equal(s.orderExportAllowed,false);report.cases.push({name:'Manual rectangle retains impossible candidate only with explicit failure status',input:raw,expected:{lengthMm:5110,exceedsMax:true,factoryStatus:'EXPLICIT_LENGTH_RULES_FAILED'},note:'UI and printing refusal/label verified by parent browser audit',pass:true});}
  report.status='PASS';
}catch(e){report.status='FAIL';report.failure={message:e.message,stack:e.stack};throw e;}
finally{report.durationMs=performance.now()-started;await writeFile(out+'/numbers.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,historical:report.historical.reduce((n,x)=>n+x.count,0),cases:report.cases.length,negative:report.negative.length,sequences:report.sequences.length,durationMs:report.durationMs,failure:report.failure?.message}));}
