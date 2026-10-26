// A deliberately fictional rectangle candidate generator, separate from proof.
import {calculateMultiSlopePreview,templateInput} from './multi-slope-preview.mjs';
import {syntheticProfile,realProfile,validatePhysicalCandidate,freezeSnapshot,snapshotKey,isPhysicalDTO} from './physical-sheet-validator.mjs';
export {syntheticProfile,realProfile};

const R=(a=0,b=0)=>({a:String(a),b:String(b)}),zero=()=>R();
const testBoundary=()=>({value:0,state:'TEST_ONLY',source:'TEST_ONLY_PHYSICAL_A_V1',revision:'1',conditions:'RESEARCH_ONLY'});
export function s19Input(){return {...templateInput('S19'),coverAssumption:'TEST_ONLY_EQUAL_MATHEMATICAL_SURFACE',boundaries:Object.fromEntries(['eave','ridge','left','right','abutment'].map(k=>[k,testBoundary()]))};}
const numeric=x=>Number(x.a)+Number(x.b)*Math.sqrt(34);
const plus=(x,y)=>R(BigInt(x.a)+BigInt(y.a),BigInt(x.b)+BigInt(y.b));
const times=(x,n)=>R(BigInt(x.a)*BigInt(n),BigInt(x.b)*BigInt(n));
const less=(x,y)=>plus(x,times(y,-1));
const tally=xs=>xs.reduce(plus,zero());
const rectArea=r=>times(less(r.y1,r.y0),r.x1-r.x0);
const asRect=(x0,x1,y0,y1)=>({x0,x1,y0,y1});
function heightFor(run,rise){
  const sq=BigInt(run)**2n+BigInt(rise)**2n;
  for(const factor of [1,34]){
    const guess=Math.round(Math.sqrt(Number(sq)/factor));
    if(BigInt(guess)**2n*BigInt(factor)===sq)return factor===1?R(guess):R(0,guess);
  }
  return null;
}
function orderLength(height){
  // Propose a 10 mm length, with an exact squared comparison for radicals.
  // This is a proposal only: it does NOT confer factory allow-list membership.
  let n=Math.ceil(numeric(height)/10)*10;
  const fits=l=>height.b==='0'?BigInt(l)>=BigInt(height.a):height.a==='0'&&BigInt(l)**2n>=34n*BigInt(height.b)**2n;
  while(!fits(n))n+=10;while(n>=10&&fits(n-10))n-=10;return n;
}
export function generateCandidate(input=s19Input(),rules=syntheticProfile()){
  // Clone/validate through the established bounded POC05 entry before reading
  // roof coordinates. Boundary semantics are deliberately outside that API.
  let inputKey='',ruleKey='';
  const safe=isPhysicalDTO(input)&&isPhysicalDTO(rules);
  if(safe){inputKey=snapshotKey(input);ruleKey=snapshotKey(rules);}
  const c={version:'PHYSICAL_SHEET_POC06_V1',inputKey,ruleKey,requiredCover:[],blanks:[],placements:[],cuts:[],footprints:[],joints:[],claimedMetrics:null};
  if(!safe||!input||!rules||rules.id!=='TEST_ONLY_PHYSICAL_A_V1')return freezeSnapshot(c);
  rules=structuredClone(rules);
  const baseline=calculateMultiSlopePreview({model:input.model,eaves:input.eaves});
  c.virtualBaseline={version:baseline.version,stripCount:baseline.summary?.stripCount??null,geometryStatus:baseline.geometry?.geometryStatus??null};
  if(!baseline.summary||input.model.faces.length!==2)return freezeSnapshot(c);
  const inputCopy=structuredClone(input);
  for(let fi=0;fi<2;fi++){
    const ids=inputCopy.model.faces[fi],edge=inputCopy.eaves[fi];
    if(ids.length!==4)return freezeSnapshot(c);
    const vertices=inputCopy.model.vertices,a=vertices[edge[0]],b=vertices[edge[1]],axis=a[0]===b[0]?1:0,other=1-axis;
    const top=ids.filter(id=>!edge.includes(id)).map(id=>vertices[id]);
    if(top.length!==2||top[0][other]!==top[1][other]||top[0][2]!==top[1][2]||![a[axis],b[axis]].every(x=>top.some(p=>p[axis]===x)))return freezeSnapshot(c);
    const width=Math.abs(b[axis]-a[axis]),height=heightFor(top[0][other]-a[other],top[0][2]-a[2]);
    if(!height||width<1||width>1000000)return freezeSnapshot(c);
    const faceId='F'+(fi+1),cover=asRect(0,width,zero(),height),ordered=orderLength(height);
    const count=Math.max(1,Math.ceil((width-1150)/1100)+1);if(count>128)return freezeSnapshot(c);
    c.requiredCover.push({faceId,rect:cover,assumption:inputCopy.coverAssumption,boundaries:structuredClone(inputCopy.boundaries??{})});
    for(let i=0;i<count;i++){
      const id=faceId+'-'+String(i+1).padStart(2,'0'),x=i*1100,keepWidth=Math.min(1150,width-x),length=R(ordered),kept=asRect(0,keepWidth,zero(),height),operations=[],removed=[];
      c.blanks.push({id,faceId,widthMm:1150,lengthMm:ordered,profileId:rules.id,ruleRevision:rules.revision?.value,source:'FACTORY',edges:{left:'OVER_CAPILLARY',right:'UNDER_CAPILLARY',bottom:'FACTORY_START',top:'FACTORY_END'},face:'UP',profileDirection:'BOTTOM_TO_TOP',lockOrientation:'RIGHT_UNDER_LEFT_OVER'});
      c.placements.push({blankId:id,faceId,origin:{u:x,v:zero()},widthDirection:[1,0],lengthDirection:[0,1],sequence:i+1});
      if(keepWidth<1150){operations.push({edge:'RIGHT',rule:'rightTrim',at:keepWidth});removed.push(asRect(keepWidth,1150,zero(),length));}
      if(snapshotKey(height)!==snapshotKey(length)){operations.push({edge:'TOP',rule:'topTrim',at:height});removed.push(asRect(0,keepWidth,height,length));}
      c.cuts.push({blankId:id,kept,operations,removed});
      const actual=asRect(x,x+keepWidth,zero(),height),overlap=i?[asRect(x,x+50,zero(),height)]:[],newCover=[asRect(x+(i?50:0),x+keepWidth,zero(),height)];
      c.footprints.push({blankId:id,faceId,rect:actual,overlap,newCover});
      if(i){const previous=c.blanks[c.blanks.length-2].id;c.joints.push({id:previous+'>'+id,type:'SIDE',sheets:[previous,id],edges:['RIGHT','LEFT'],rect:overlap[0],direction:'LEFT_TO_RIGHT',support:'NO_END_JOINTS',seal:'NONE_IN_SYNTHETIC_MODEL',phase:'NONE_IN_SYNTHETIC_MODEL',rule:'sideLap',evidence:'TEST_ONLY'});}
    }
  }
  const gross=tally(c.blanks.map(b=>R(b.widthMm*b.lengthMm))),retained=tally(c.cuts.map(k=>rectArea(k.kept)));
  c.claimedMetrics={blankCount:c.blanks.length,runningLengthMm:R(c.blanks.reduce((n,b)=>n+b.lengthMm,0)),grossAreaMm2:gross,coverAreaMm2:tally(c.requiredCover.map(f=>rectArea(f.rect))),retainedAreaMm2:retained,removedAreaMm2:less(gross,retained),lapAreaMm2:tally(c.joints.map(j=>rectArea(j.rect)))};
  return freezeSnapshot(c);
}

function drawingSnapshot(candidate){
  const displayRect=r=>({x:r.x0,y:numeric(r.y0),width:r.x1-r.x0,height:numeric(less(r.y1,r.y0))});
  return candidate.requiredCover.map(cover=>({faceId:cover.faceId,cover:displayRect(cover.rect),ridge:'R0–R1',
    sheets:candidate.blanks.filter(b=>b.faceId===cover.faceId).flatMap(b=>{
      const p=candidate.placements.find(p=>p.blankId===b.id),cut=candidate.cuts.find(c=>c.blankId===b.id),foot=candidate.footprints.find(f=>f.blankId===b.id);if(!p||!cut||!foot)return [];
      const translate=r=>({...displayRect(r),x:r.x0+p.origin.u,y:numeric(plus(r.y0,p.origin.v))});
      return [{id:b.id,lengthMm:b.lengthMm,sequence:p.sequence,blank:{x:p.origin.u,y:numeric(p.origin.v),width:b.widthMm,height:b.lengthMm},kept:displayRect(foot.rect),overlaps:foot.overlap.map(displayRect),removed:cut.removed.map(translate),cuts:cut.operations.map(op=>op.edge==='RIGHT'?{edge:op.edge,x1:p.origin.u+op.at,x2:p.origin.u+op.at,y1:0,y2:b.lengthMm}:{edge:op.edge,x1:p.origin.u,x2:p.origin.u+cut.kept.x1,y1:numeric(op.at),y2:numeric(op.at)})}];
    })}));
}
export function simulatePhysicalSheets(input=s19Input(),rules=syntheticProfile(),fault='NONE'){
  let candidate=generateCandidate(input,rules);
  if(fault!=='NONE'&&candidate.blanks.length){
    const mutated=structuredClone(candidate);
    if(fault==='MISSING')mutated.blanks.splice(5,1);
    else if(fault==='SHIFT')mutated.placements[0].origin.u=1;
    else if(fault==='LOCK')mutated.blanks[1].edges.left='UNDER_CAPILLARY';
    else if(fault==='CUT')mutated.cuts[1].kept.x0=1;
    else mutated.inputKey='UNKNOWN_FAULT';
    candidate=freezeSnapshot(mutated);
  }
  const validation=validatePhysicalCandidate(candidate,input,rules);
  const synthetic=rules?.id==='TEST_ONLY_PHYSICAL_A_V1'&&rules.sku?.value===null;
  const schedule=synthetic?candidate.blanks.map(b=>({id:b.id,faceId:b.faceId,widthMm:b.widthMm,lengthMm:b.lengthMm,sequence:candidate.placements.find(p=>p.blankId===b.id)?.sequence??null,cuts:candidate.cuts.find(c=>c.blankId===b.id)?.operations??[]})):[];
  const cutNotes=[];
  for(const row of schedule)for(const operation of row.cuts){const removedMm=operation.edge==='RIGHT'?R(row.widthMm-operation.at):less(R(row.lengthMm),operation.at);const group=cutNotes.find(n=>n.faceId===row.faceId&&n.edge===operation.edge&&snapshotKey(n.removedMm)===snapshotKey(removedMm));if(group)group.count++;else cutNotes.push({faceId:row.faceId,edge:operation.edge,removedMm,count:1});}
  return freezeSnapshot({version:'PHYSICAL_SHEET_POC06_V1',status:validation.status,simulationStatus:validation.simulationStatus,usage:'TEST_ONLY',orderExportAllowed:false,input:isPhysicalDTO(input)?structuredClone(input):null,rules:isPhysicalDTO(rules)?structuredClone(rules):null,candidate,validation,schedule,cutNotes,drawings:synthetic?drawingSnapshot(candidate):[]});
}
