// Independent exact arithmetic oracle for the new survey boundary.
// The reference below never imports or calls production normalization helpers.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {calculateSurveyDraft,emptySurvey,confirmSurveyTrim} from '../prototype/survey-draft.mjs';
import {draftDefaults,calculateRectangularDraft} from '../prototype/rectangular-draft.mjs';

const start=performance.now(),out=process.argv[2]??'verification/stage13',U=1000000n;
const parse=s=>{const [whole,fraction='']=s.trim().replace(',','.').split('.');return BigInt(whole)*U+BigInt(fraction.padEnd(6,'0'));};
const dec=v=>Number(v)/1e6,area=v=>Number(v)/1e12;
const grid=(n,d)=>(n/d+(n%d===0n?0n:1n))*d;
function reference(raw,survey){
  const width=parse(raw.widthMm),grossWidth=parse(raw.grossWidthMm),workingWidth=parse(raw.workingWidthMm);
  const eave=parse(raw.eaveMm),ridge=parse(raw.ridgeMm),trim=survey.trimAllowanceMm===''?0n:parse(survey.trimAllowanceMm);
  const count=width<=grossWidth?1n:1n+(width-grossWidth+workingWidth-1n)/workingWidth;
  const metrics={blankCount:0,runningLengthMm:0,coverAreaMm2:0,grossAreaMm2:0,lapAreaMm2:0,sideCutAreaMm2:0,roundingAreaMm2:0,roofAreaMm2:0};
  const faces=[];
  for(const faceId of ['F1','F2']){
    const face=survey.faces[faceId],observations=[];
    for(const [location,obs]of Object.entries(face.observations)){
      if(location==='interior'&&obs.lengthMm===''&&obs.positionMm==='')continue;
      const datum=face.datumMode==='COMMON'?face.commonDatum:obs.datum;
      const includedEave=datum.start==='EAVE_LINE'?0n:parse(datum.includedEaveMm);
      const includedRidge=datum.end==='RIDGE_AXIS'?0n:parse(datum.includedRidgeMm);
      const structural=parse(obs.lengthMm)-includedEave+includedRidge;
      observations.push({location,structural,coverage:structural+eave-ridge});
    }
    const structural=observations.reduce((max,o)=>o.structural>max?o.structural:max,0n);
    const coverage=structural+eave-ridge;
    const smallest=observations.reduce((min,o)=>o.coverage<min?o.coverage:min,observations[0].coverage);
    let blank=coverage+trim;
    if(raw.minMm!==''&&blank<parse(raw.minMm))blank=parse(raw.minMm);
    if(raw.stepMm!=='')blank=grid(blank,parse(raw.stepMm));
    let side=0n;for(let i=0n;i<count;i++){const remain=width-i*workingWidth,kept=remain<grossWidth?remain:grossWidth;side+=(grossWidth-kept)*coverage;}
    const lastKept=width-(count-1n)*workingWidth<grossWidth?width-(count-1n)*workingWidth:grossWidth;
    const lastLap=count===1n?0n:grossWidth-workingWidth;
    faces.push({faceId,count:Number(count),coverageLengthMm:dec(coverage),blankLengthMm:dec(blank),spreadMm:dec(coverage-smallest),lastKeptWidthMm:dec(lastKept),lastSideLapMm:dec(lastLap),lastUsefulCoverageMm:dec(lastKept-lastLap)});
    metrics.blankCount+=Number(count);metrics.runningLengthMm+=dec(count*blank);metrics.coverAreaMm2+=area(width*coverage);metrics.grossAreaMm2+=area(count*grossWidth*blank);metrics.roofAreaMm2+=area(width*structural);
    metrics.lapAreaMm2+=area((count-1n)*(grossWidth-workingWidth)*coverage);metrics.sideCutAreaMm2+=area(side);metrics.roundingAreaMm2+=area(count*grossWidth*(blank-coverage));
  }
  return {faces,metrics};
}
const datum=(start='EAVE_LINE',end='RIDGE_AXIS',eave='',ridge='')=>({start,end,includedEaveMm:eave,includedRidgeMm:ridge});
function fixture(left='5000',right='5200',second=['6100','6200']){
  const survey=emptySurvey();survey.mode='SURVEY';
  for(const [id,lengths]of [['F1',[left,right]],['F2',second]]){
    survey.faces[id].commonDatum=datum();survey.faces[id].observations.left.lengthMm=lengths[0];survey.faces[id].observations.right.lengthMm=lengths[1];
  }
  return {raw:{...draftDefaults,widthMm:'10000',eaveMm:'0',ridgeMm:'0'},survey};
}
const cases=[],negative=[];
const close=(actual,expected,label)=>assert.ok(Math.abs(actual-expected)<=Math.max(1e-7,Math.abs(expected)*1e-14),label+': '+actual+' != '+expected);
function run(name,input=fixture()){
  if(input.survey.trimConfirmed)input={...input,survey:confirmSurveyTrim(input.raw,input.survey)};
  const before=JSON.stringify(input),expected=reference(input.raw,input.survey),actual=calculateSurveyDraft(input.raw,input.survey);
  assert.equal(JSON.stringify(input),before,name+' input mutation');assert.equal(actual.orderExportAllowed,false);assert.equal(actual.status,'DRAFT');assert.equal(actual.factoryStatus,'UNVERIFIED_PROFILE');assert.ok(Object.isFrozen(actual));
  for(const face of expected.faces){
    const observed=actual.survey.faces.find(f=>f.faceId===face.faceId),layout=actual.faces.find(f=>f.faceId===face.faceId),edge=actual.survey.edgeChecks.find(e=>e.faceId===face.faceId);
    for(const key of ['coverageLengthMm','blankLengthMm','spreadMm'])close(observed[key],face[key],name+' '+face.faceId+' '+key);
    assert.equal(layout.count,face.count);close(layout.requiredLengthMm,face.coverageLengthMm,name+' required');close(layout.lengthMm,face.blankLengthMm,name+' chosen');
    for(const key of ['lastKeptWidthMm','lastSideLapMm','lastUsefulCoverageMm'])close(edge[key],face[key],name+' '+key);
    for(const row of actual.schedule.filter(r=>r.faceId===face.faceId)){
      close(row.requiredLengthMm,face.coverageLengthMm,name+' row coverage');close(row.lengthMm,face.blankLengthMm,name+' row blank');assert.ok(row.lengthMm>=row.requiredLengthMm+actual.survey.trimAllowanceMm-1e-7);
      const sheet=actual.drawings.find(d=>d.faceId===face.faceId).sheets.find(s=>s.id===row.id);assert.deepEqual(sheet.cuts,row.cuts);assert.equal(sheet.blank.height,row.lengthMm);assert.equal(sheet.kept.height,row.requiredLengthMm);
    }
  }
  for(const [key,v]of Object.entries(expected.metrics))close(actual.metrics[key],v,name+' '+key);
  close(actual.metrics.grossAreaMm2,actual.metrics.coverAreaMm2+actual.metrics.lapAreaMm2+actual.metrics.removedAreaMm2,name+' gross balance');
  cases.push({name,input,expected,actual:{faces:actual.survey.faces,edgeChecks:actual.survey.edgeChecks,metrics:actual.metrics},pass:true});return actual;
}
function reject(name,modify,reason){const input=fixture();modify(input);let caught;try{calculateSurveyDraft(input.raw,input.survey);}catch(error){caught=error;}assert.ok(caught,name+' must reject');assert.match(caught.message,reason,name);negative.push({name,input,expected:{reject:true,reason:String(reason)},actual:{message:caught.message,field:caught.field??null,code:caught.code??null},pass:true});}

run('Distinct surfaces: 5000/5200 versus 6100/6200, no interior assurance');
{const f=fixture();f.survey.faces.F1.observations.interior={...f.survey.faces.F1.observations.interior,lengthMm:'5300',positionMm:'5000'};const s=run('Known interior maximum 5300 included',f);assert.equal(s.survey.faces[0].coverageLengthMm,5300);assert.equal(s.survey.faces[0].interiorObserved,true);}
{const f=fixture('5200','5200',['6200','6200']);const s=run('Equal endpoints, no invented interior observation',f);assert.equal(s.survey.faces[0].spreadMm,0);assert.equal(s.survey.faces[0].interiorObserved,false);assert.match(s.diagnostics.map(d=>d.message).join(' '),/не гарантирует/);}
{const f=fixture('5070','5270');f.raw.eaveMm='70';f.survey.faces.F1.commonDatum=datum('COVER_EDGE','RIDGE_AXIS','70');const s=run('Already included 70 mm eave does not add twice',f);assert.equal(s.faces[0].requiredLengthMm,5270);assert.equal(s.survey.faces[0].observations[0].additionalEaveMm,0);}
{const f=fixture('4950','5150');f.raw.ridgeMm='50';f.survey.faces.F1.commonDatum=datum('EAVE_LINE','COVER_EDGE','','50');const s=run('Already included 50 mm ridge gap does not subtract twice',f);assert.equal(s.faces[0].requiredLengthMm,5150);assert.equal(s.survey.faces[0].observations[0].upperCorrectionMm,0);}
{const f=fixture('5020','5220');f.raw.eaveMm='70';f.raw.ridgeMm='50';f.survey.faces.F1.commonDatum=datum('COVER_EDGE','COVER_EDGE','70','50');run('Both included offsets cancel only once',f);}
{const f=fixture('5000','5220');f.raw.eaveMm='70';f.raw.ridgeMm='50';const face=f.survey.faces.F1;face.datumMode='INDIVIDUAL';face.observations.left.datum=datum();face.observations.right.datum=datum('COVER_EDGE','COVER_EDGE','70','50');run('Individual datums normalized before comparison',f);}
{const f=fixture();f.survey.trimAllowanceMm='80';f.survey.trimEnd='UPPER';f.survey.trimConfirmed=true;const s=run('Explicit 80 trim changes blank only',f);assert.equal(s.faces[0].requiredLengthMm,5200);assert.equal(s.faces[0].lengthMm,5280);}
{const f=fixture();f.raw.eaveMm='0,000001';f.raw.stepMm='0.001';const s=run('One millionth correction rounds upward to manufacturing grid',f);assert.equal(s.faces[0].requiredLengthMm,5200.000001);assert.equal(s.faces[0].lengthMm,5200.001);}
{const f=fixture();f.raw.minMm='7000';f.raw.stepMm='30';f.raw.maxMm='7050';run('Minimum then manufacturing grid rounds upward',f);}
{const f=fixture('5100','5100',['6200','6200']);const s=run('Owner reference: 20 sheets, 113 metres, 129.95 square metres',f);assert.equal(s.metrics.blankCount,20);assert.equal(s.metrics.runningLengthMm/1000,113);assert.equal(s.metrics.grossAreaMm2/1e6,129.95);assert.equal(s.survey.edgeChecks[0].lastKeptWidthMm,100);assert.equal(s.survey.edgeChecks[0].lastSideLapMm,50);assert.equal(s.survey.edgeChecks[0].lastUsefulCoverageMm,50);assert.ok(s.diagnostics.some(d=>d.code==='NARROW_EDGE_UNVERIFIED'));}
for(const width of ['0.001','50','1150','1150.000001','2250','1000000']){const f=fixture();f.raw.widthMm=width;if(width==='1000000'){f.raw.grossWidthMm='5000';f.raw.workingWidthMm='4900';}run('Width boundary '+width,f);}
for(const [eave,ridge]of [['0','0'],['70','50'],['70.000001','50.000001']])for(const interior of [false,true])for(const trim of ['','1','77']){
  const f=fixture();Object.assign(f.raw,{eaveMm:eave,ridgeMm:ridge,stepMm:'10',minMm:'500',maxMm:'7000'});Object.assign(f.survey,{trimAllowanceMm:trim,trimEnd:'UPPER',trimConfirmed:true});
  if(interior)for(const [id,length]of [['F1','5300.123456'],['F2','6250.654321']])Object.assign(f.survey.faces[id].observations.interior,{lengthMm:length,positionMm:'3333.333333'});
  run('Matrix eave '+eave+' ridge '+ridge+' interior '+interior+' trim '+trim,f);
}
reject('Unknown start is never zero',f=>{f.survey.faces.F1.commonDatum.start='UNKNOWN';},/укажите начало и конец/);
reject('Unknown end is never zero',f=>{f.survey.faces.F1.commonDatum.end='UNKNOWN';},/укажите начало и конец/);
reject('Included eave amount missing',f=>{f.survey.faces.F1.commonDatum.start='COVER_EDGE';},/Введите размер/);
reject('Included ridge amount missing',f=>{f.survey.faces.F1.commonDatum.end='COVER_EDGE';},/Введите размер/);
reject('Individual unknown datum not mixed into max',f=>{f.survey.faces.F1.datumMode='INDIVIDUAL';f.survey.faces.F1.observations.left.datum=datum();},/укажите начало и конец/);
reject('Missing endpoint is not zero',f=>{f.survey.faces.F1.observations.left.lengthMm='';},/Введите размер/);
reject('Partial interior measurement requires position',f=>{f.survey.faces.F1.observations.interior.lengthMm='5300';},/Введите размер/);
reject('Partial interior position requires length',f=>{f.survey.faces.F1.observations.interior.positionMm='5000';},/Введите размер/);
reject('Interior point at right edge rejected',f=>{Object.assign(f.survey.faces.F1.observations.interior,{lengthMm:'5300',positionMm:'10000'});},/между левым и правым/);
reject('Trim requires explicit end confirmation',f=>{f.survey.trimAllowanceMm='50';},/подтвердите допустимость верхней/);
reject('Lower trim is unsupported',f=>{Object.assign(f.survey,{trimAllowanceMm:'50',trimEnd:'LOWER',trimConfirmed:true});},/Нижняя подрезка/);
reject('Never round down to max',f=>{Object.assign(f.raw,{maxMm:'5200',stepMm:'10'});f.survey.faces.F2.observations.left.lengthMm='5000';f.survey.faces.F2.observations.right.lengthMm='5200';Object.assign(f.survey,{trimAllowanceMm:'1',trimEnd:'UPPER',trimConfirmed:true});f.survey=confirmSurveyTrim(f.raw,f.survey);},/превышает.*максимальную/);
reject('Grid can itself exceed max',f=>{Object.assign(f.raw,{maxMm:'6200',stepMm:'300'});},/превышает.*максимальную/);
reject('Negative length rejected',f=>{f.survey.faces.F1.observations.left.lengthMm='-5000';},/Введите размер/);
reject('Exponential length rejected',f=>{f.survey.faces.F1.observations.left.lengthMm='5e3';},/Введите размер/);
reject('More than six decimal digits rejected',f=>{f.raw.eaveMm='0.0000001';},/Введите размер/);
reject('Ridge removes all coverage',f=>{f.raw.ridgeMm='6000';},/убирают всю длину/);
reject('Too many sheet columns rejected',f=>{f.raw.widthMm='1000000';},/512 листов/);
reject('Malformed version is not accepted',f=>{f.survey.version=3;},/верси|схем|обмер/i);

// DTO guard must precede all raw reads; report a descriptor, never serialize a getter.
{const f=fixture();let invoked=false;Object.defineProperty(f.raw,'widthMm',{enumerable:true,get(){invoked=true;return '10000';}});assert.throws(()=>calculateSurveyDraft(f.raw,f.survey),/Повреждённый ввод/);assert.equal(invoked,false);negative.push({name:'Raw accessor rejected without executing it',input:'Enumerable widthMm getter descriptor',expected:{reject:true,accessorInvoked:false},actual:{reject:true,accessorInvoked:invoked},pass:true});}

// Legacy callers without a survey/allowance keep their exact result identity.
{const s=calculateRectangularDraft(draftDefaults),t=calculateRectangularDraft(draftDefaults,{trimAllowanceMm:'0'});assert.deepEqual(s,t);cases.push({name:'Omitted allowance and explicit zero legacy result are byte-identical',expected:'byte-identical',actual:JSON.stringify(s)===JSON.stringify(t),pass:true});}
await mkdir(out,{recursive:true});const report={status:'PASS',durationMs:performance.now()-start,oracle:'Independent BigInt fixed-point formula and sheet ledger; no production normalization used for expected values',cases,negative};await writeFile(out+'/numbers.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,cases:cases.length,negative:negative.length,durationMs:report.durationMs}));
