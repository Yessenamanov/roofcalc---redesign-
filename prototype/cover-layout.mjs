// Nominal surface layout on the accepted connected charts. No factory authority.
import {calculateRequiredCover} from './required-cover.mjs';
import {ConnectedInputError} from './connected-roof-draft.mjs';
import {isPhysicalDTO,freezeSnapshot} from '../poc/physical-sheet-validator.mjs';
import {normalizeMetalProfile,chooseMetalLength,moduleLines} from './metal-tile-rules.mjs';

export const rowDefaults=freezeSnapshot({mode:'AUTO',endLapMm:'',maxParts:'8',metalJoint:'UNKNOWN'});
export function explainCandidateFailure(code){return ({END_LAP_REQUIRED:'Для составного ряда нужен явно заданный положительный торцевой нахлёст.',NO_POSITIVE_USEFUL_LENGTH:'После вычета нахлёстов не остаётся положительного полезного участка либо стык выходит за контур.',EMPTY_PART:'Одна из частей не пересекает покрытие.',MIN_MAX_STEP:'Выбранная длина после min и шага превышает max.',MODULE_PITCH_REQUIRED_FOR_COMPOUND:'Для составной металлочерепицы нужен шаг модуля.',MODULE_START_PHASE_UNREPRESENTABLE:'Фаза начала части не представима в заданной модульной сетке.',MODULE_JOINT_PHASE_CONFLICT:'Положение стыка не совпадает с явно заданной фазой.',UPPER_OR_DIAGONAL_CUT_FORBIDDEN:'Нужна явно запрещённая верхняя или диагональная подрезка.'})[code]??code;}
const fail=(message,field,status='INVALID')=>{throw new ConnectedInputError(message,field,status);};
const keys=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join()===ks.slice().sort().join();
export const polygonArea=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0))/2;
function signedArea(p){return p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0)/2;}
export function halfPlane(p,value,project){
  const out=[];
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length],va=value(a),vb=value(b),ia=va>=0,ib=vb>=0;
    if(ia)out.push(a.slice());
    if(ia!==ib){const t=va/(va-vb);let hit=va===0?a.slice():vb===0?b.slice():t<=.5?[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]:[b[0]+(1-t)*(a[0]-b[0]),b[1]+(1-t)*(a[1]-b[1])];if(project)hit=project(hit);out.push(hit);}
  }
  return out.filter((p,i)=>!i||p[0]!==out[i-1][0]||p[1]!==out[i-1][1]);
}
export function clipBox(p,x0,x1,y0=-1e7,y1=1e7){
  for(const [axis,bound,sign]of [[0,x0,1],[0,x1,-1],[1,y0,1],[1,y1,-1]])p=halfPlane(p,p=>sign*(p[axis]-bound),p=>{p[axis]=bound;return p;});
  return p;
}
function outsidePieces(blank,cover,top){
  let remaining=blank;const pieces=[],sign=signedArea(cover)>=0?1:-1,planes=[];
  // Use original cover edges, never edges reconstructed from rounded clipped
  // vertices. A near-duplicate clip intersection cannot invent a cutting plane.
  for(let i=0;i<cover.length;i++){
    const a=cover[i],b=cover[(i+1)%cover.length];planes.push(p=>sign*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])));
  }
  planes.push(p=>top-p[1]);
  for(const fn of planes){
    const out=halfPlane(remaining,p=>-fn(p));if(polygonArea(out)>0)pieces.push(out);
    remaining=halfPlane(remaining,fn);
  }
  return pieces;
}
function decimal(s,name,optional=false){
  if(optional&&s==='')return null;
  if(typeof s!=='string'||!/^\d{1,6}(?:\.\d{1,6})?$/.test(s)||!Number.isFinite(Number(s))||Number(s)>100000)fail(name+': нужны неотрицательные миллиметры до 100 000.',name);
  return Number(s);
}
// Exact square of the represented binary64 demand for the existing metal rule API.
function squaredDTO(x){
  const v=new DataView(new ArrayBuffer(8));v.setFloat64(0,x);const bits=v.getBigUint64(0),e=Number((bits>>52n)&2047n)-1023-52;
  let n=(bits&((1n<<52n)-1n))|(1n<<52n),d=1n;if(e>=0)n<<=BigInt(e);else d<<=BigInt(-e);
  return {n:String(n*n),d:String(d*d)};
}
const mod=(x,m)=>((x%m)+m)%m;
const metrics=()=>({blankCount:0,runningLengthMm:0,roofAreaMm2:0,coverAreaMm2:0,grossAreaMm2:0,retainedAreaMm2:0,
  sideLapAreaMm2:0,endLapAreaMm2:0,lapAreaMm2:0,geometricCutAreaMm2:0,roundingAreaMm2:0,removedAreaMm2:0,jointCount:0});

export function calculateCoverLayout(raw){
  if(!isPhysicalDTO(raw)||!keys(raw,['roof','boundary','material','metalProfile','rows']))fail('Нужен полный ввод roof / boundary / material / metalProfile / rows.');
  if(!['PROFILED_SHEET','METAL_TILE'].includes(raw.material))fail('Неизвестный материал.','material');
  if(!keys(raw.rows,Object.keys(rowDefaults))||!['AUTO','WHOLE'].includes(raw.rows.mode)||!['UNKNOWN','ALIGNED_MODULE_STARTS'].includes(raw.rows.metalJoint))fail('Повреждены условия составного ряда.','rows');
  const lap=decimal(raw.rows.endLapMm,'endLapMm',true),maxParts=decimal(raw.rows.maxParts,'maxParts');
  if(!Number.isInteger(maxParts)||maxParts<1||maxParts>8)fail('Разрешено от 1 до 8 частей в ряду.','maxParts');
  const isMetal=raw.material==='METAL_TILE';
  if(!isMetal&&raw.metalProfile!==null)fail('Металлопрофиль металлочерепицы нельзя применять к профлисту.','metalProfile');
  const p=isMetal?normalizeMetalProfile(raw.metalProfile):null;
  if(isMetal&&(raw.roof.profile!=='CUSTOM'||['minMm','maxMm','stepMm'].some(k=>raw.roof[k]!=='')))fail('У металлочерепицы отдельные правила длины.','roof');
  if(p&&(String(p.grossWidthMm)!==raw.roof.grossWidthMm||String(p.workingWidthMm)!==raw.roof.workingWidthMm))fail('Ширины профиля и крыши не совпадают.','metalProfile');
  const surface=calculateRequiredCover(raw.roof,raw.boundary),G=Number(raw.roof.grossWidthMm),W=Number(raw.roof.workingWidthMm);
  const min=p?.minMm??(raw.roof.minMm===''?null:Number(raw.roof.minMm)),max=p?.maxMm??(raw.roof.maxMm===''?null:Number(raw.roof.maxMm)),step=isMetal?null:(raw.roof.stepMm===''?null:Number(raw.roof.stepMm));
  const out={kind:'CONNECTED_ROOF_DRAFT',stage:'REQUIRED_COVER_COMPOUND',status:'DRAFT',factoryStatus:'UNVERIFIED_PROFILE',material:raw.material,
    orderExportAllowed:false,offcutReuseAllowed:false,compoundRowsAllowed:true,input:structuredClone(raw.roof),calculationInput:structuredClone(raw),
    geometryInput:surface.geometryInput,edges:surface.edges,requiredCover:surface,materialProfile:p,drawings:[],faces:[],schedule:[],groups:[],metrics:metrics(),joints:[],diagnostics:[...(surface.diagnostics??[])],
    source:'План и профиль введены пользователем; номинальная модель. Обмер, заводские и монтажные разрешения не подтверждены.',
    lengthRules:isMetal?'Применены отдельные синтетические правила металлочерепицы.':'Пользовательские min/max и сетка k × step от нуля. Пустое условие неизвестно.',
    optimization:{checkedCandidates:0,candidateLimit:4096,perRowLimit:24,maxParts,complete:false,claim:'Лучший среди проверенных кандидатов; глобальный оптимум не доказан.',rows:[]}};
  const globalWarnings=new Set();let totalSheets=0,totalModuleLines=0;
  function lengthChoice(demand,start,anchor,partIndex,compound){
    if(!p){let length=Math.max(demand,min??0);if(step!==null)length=Math.ceil(length/step)*step;
      return {length,passed:length>0&&(max===null||length<=max),reason:'MIN_MAX_STEP',lines:[]};}
    const relativeStart=start-anchor;
    const local={...p,modulePhaseMm:p.modulePitchMm!==null&&p.modulePhaseMm!==null?mod(p.modulePhaseMm-mod(relativeStart,p.modulePitchMm),p.modulePitchMm):p.modulePhaseMm};
    // Existing rule normalization takes integer phases. Compound synthetic starts
    // are snapped to whole module periods; unknown technology is simulated only
    // when an exact integer local phase can be represented by that contract.
    if(local.modulePhaseMm!==null&&!Number.isInteger(local.modulePhaseMm))return {passed:false,reason:'MODULE_START_PHASE_UNREPRESENTABLE'};
    if(compound&&raw.rows.metalJoint==='ALIGNED_MODULE_STARTS'&&(p.modulePitchMm===null||p.modulePhaseMm===null||mod(relativeStart,p.modulePitchMm)!==0))return {passed:false,reason:'MODULE_JOINT_PHASE_CONFLICT'};
    const c=chooseMetalLength(squaredDTO(demand),local);for(const w of c.warnings)globalWarnings.add(w);
    return {length:c.lengthMm,passed:c.rulesPassed,reason:c.reason,localProfile:local};
  }
  for(const face of surface.drawings){
    const poly=face.coverPolygon,minX=Math.min(...poly.map(p=>p[0])),maxX=Math.max(...poly.map(p=>p[0]));
    const count=maxX-minX<=G?1:1+Math.ceil((maxX-minX-G)/W);
    if(count>512)fail('Больше 512 полос на скат.','workingWidthMm','UNSUPPORTED');
    const fm=metrics(),drawing={...structuredClone(face),sheets:[],joints:[]};let previousRight=minX;
    for(let col=0;col<count;col++){
      const x=minX+col*W,right=Math.min(x+G,maxX),band=clipBox(poly,x,right),ar=polygonArea(band);
      if(ar<=0)fail('Полоса не имеет положительной площади.','rows','UNSUPPORTED');
      const low=Math.min(...band.map(p=>p[1])),high=Math.max(...band.map(p=>p[1])),height=high-low;
      const rowId=face.faceId+'-R'+String(col+1).padStart(2,'0'),choices=[];let lengthFailure=null;
      for(let k=1;k<=(raw.rows.mode==='WHOLE'?1:maxParts);k++)for(const policy of k===1?['WHOLE']:['EQUAL','LOW_FIRST','HIGH_FIRST']){
        if(++out.optimization.checkedCandidates>out.optimization.candidateLimit)fail('Лимит 4096 кандидатов исчерпан. Увеличьте ширину полосы или уменьшите число частей.','rows','UNSUPPORTED');
        let reason=null;
        if(k>1&&(lap===null||lap<=0))reason='END_LAP_REQUIRED';
        if(k>1&&max!==null&&lap>=max)reason='NO_POSITIVE_USEFUL_LENGTH';
        if(k>1&&isMetal&&p.modulePitchMm===null)reason='MODULE_PITCH_REQUIRED_FOR_COMPOUND';
        const intervals=[];
        if(!reason){
          const nominal=(height+(k-1)*(lap??0))/k,ends=[];
          for(let j=1;j<k;j++){
            let end=low+j*nominal-(j-1)*lap;
            if(policy==='LOW_FIRST'&&max!==null)end=low+j*max-(j-1)*lap;
            if(policy==='HIGH_FIRST'&&max!==null)end=high-(k-j)*(max-lap);
            // Preserve one global module pattern; every new blank starts at an
            // integer multiple of pitch from the required eave datum (y=0).
            if(isMetal)end=low+Math.floor((end-lap-low)/p.modulePitchMm)*p.modulePitchMm+lap;
            ends.push(end);
          }
          const starts=[low,...ends.map(e=>e-lap)],tops=[...ends,high];
          for(let j=0;j<k;j++){
            const start=starts[j],top=tops[j],demand=top-start;
            if(demand<=0||j&&top<=tops[j-1]||j<k-1&&top>=high||j&&start<=starts[j-1]){reason='NO_POSITIVE_USEFUL_LENGTH';break;}
            const kept=clipBox(band,x,right,start,top);
            if(polygonArea(kept)<=0){reason='EMPTY_PART';break;}
            const choice=lengthChoice(demand,start,low,j,k>1);
            if(!choice.passed){reason=choice.reason;
              // Error-only evidence from the existing choice, never a second calculation.
              if(!p&&k===1&&reason==='MIN_MAX_STEP')lengthFailure={faceId:face.faceId,rowId,requiredLengthMm:demand,selectedLengthMm:choice.length,maxLengthMm:max};
              break;}
            const needsTopCut=choice.length>demand||kept.some(pt=>pt[1]!==start&&pt[1]!==top);
            if(p&&p.allowUpperTrim==='NO'&&needsTopCut){reason='UPPER_OR_DIAGONAL_CUT_FORBIDDEN';break;}
            intervals.push({start,top,demand,kept,...choice});
          }
        }
        choices.push({parts:k,policy,accepted:reason===null,reason,grossAreaMm2:reason?null:intervals.reduce((s,x)=>s+G*x.length,0),intervals});
      }
      const candidates=choices.filter(c=>c.accepted).sort((a,b)=>a.grossAreaMm2-b.grossAreaMm2||a.parts-b.parts||a.policy.localeCompare(b.policy));
      out.optimization.rows.push({faceId:face.faceId,rowId,candidates:choices.map(({intervals,...c})=>({...c,lengthsMm:intervals.map(x=>x.length),startsMm:intervals.map(x=>x.start)})),selected:candidates[0]?{parts:candidates[0].parts,policy:candidates[0].policy}:null});
      if(!candidates.length){const error=new ConnectedInputError(rowId+': среди проверенных кандидатов нет полного покрытия при заданных правилах. '+[...new Set(choices.map(c=>explainCandidateFailure(c.reason)))].join(' '),'rows','INVALID');if(lengthFailure)error.lengthFailure=lengthFailure;throw error;}
      const chosen=candidates[0];let previousTop=low;
      for(let j=0;j<chosen.intervals.length;j++){
        if(++totalSheets>4096)fail('Больше 4096 листов в расчёте.','rows','UNSUPPORTED');
        const part=chosen.intervals[j],id=face.faceId+'-'+String(col+1).padStart(2,'0')+(chosen.parts>1?'.'+(j+1):''),{start,top,demand,kept,length}=part;
        const moduleLinesMm=p?moduleLines(length,part.localProfile).map(y=>y+start):[];
        totalModuleLines+=moduleLinesMm.length;if(totalModuleLines>20000)fail('Больше 20 000 модульных линий на крыше. Увеличьте шаг модуля.','modulePitchMm','UNSUPPORTED');
        const retained=polygonArea(kept),endPolygon=clipBox(kept,x,right,start,previousTop),endArea=j?polygonArea(endPolygon):0;
        const fresh=clipBox(kept,x,right,previousTop,top),sidePolygon=clipBox(fresh,x,previousRight),sideArea=col?polygonArea(sidePolygon):0;
        const cuts=[];
        for(let z=0;z<kept.length;z++){
          const a=kept[z],b=kept[(z+1)%kept.length];
          if((a[0]===x&&b[0]===x)||(a[0]===x+G&&b[0]===x+G)||(a[1]===start&&b[1]===start)||(a[1]===start+length&&b[1]===start+length))continue;
          cuts.push({edge:a[0]===b[0]?'RIGHT':a[1]===b[1]?'TOP':'DIAGONAL',x1:a[0],y1:a[1],x2:b[0],y2:b[1]});
        }
        const cut=G*demand-retained,round=G*(length-demand),blank={x,y:start,width:G,height:length};
        const rect=[[x,start],[x+G,start],[x+G,start+length],[x,start+length]],removed=outsidePieces(rect,poly,top);
        const row={id,faceId:face.faceId,sequence:col+1,rowId,part:j+1,parts:chosen.parts,origin:{u:x,v:start},widthMm:G,lengthMm:length,requiredLengthMm:demand,
          lengthRulesPassed:true,conditionalLength:true,exceedsMax:false,cuts,cut_contour:kept,retainedAreaMm2:retained,sideLapAreaMm2:sideArea,endLapAreaMm2:endArea,
          lapAreaMm2:sideArea+endArea,cutAreaMm2:cut,roundingAreaMm2:round,moduleLinesMm,phaseAnchor:'REQUIRED_EAVE'};
        const center=kept.reduce((a,b)=>[a[0]+b[0]/kept.length,a[1]+b[1]/kept.length],[0,0]);
        drawing.sheets.push({...row,blank,keptPolygon:kept,overlapPolygons:[...(sideArea>0?[sidePolygon]:[]),...(endArea>0?[endPolygon]:[])],removedPolygons:removed,label:{x:center[0],y:center[1]}});out.schedule.push(row);
        for(const [key,value]of Object.entries({blankCount:1,runningLengthMm:length,grossAreaMm2:G*length,retainedAreaMm2:retained,sideLapAreaMm2:sideArea,endLapAreaMm2:endArea,lapAreaMm2:sideArea+endArea,geometricCutAreaMm2:cut,roundingAreaMm2:round,removedAreaMm2:cut+round,jointCount:j?1:0}))fm[key]+=value;
        if(j){const jp=clipBox(band,x,right,start,previousTop),joint={id:rowId+'-J'+j,rowId,faceId:face.faceId,lowerSheetId:drawing.sheets.at(-2).id,upperSheetId:id,startMm:start,endMm:previousTop,endLapMm:previousTop-start,polygon:jp,technology:'UNVERIFIED'};out.joints.push(joint);drawing.joints.push(joint);}
        previousTop=top;
      }
      previousRight=right;
    }
    fm.roofAreaMm2=polygonArea(face.measuredPolygon);fm.coverAreaMm2=polygonArea(poly);
    out.drawings.push(drawing);out.faces.push({faceId:face.faceId,count:drawing.sheets.length,metrics:fm,requiredLengthMm:face.cover.height,lengthMm:Math.max(...drawing.sheets.map(s=>s.lengthMm)),exceedsMax:false});
    for(const key of Object.keys(fm))out.metrics[key]+=fm[key];
  }
  if(p){for(const warning of globalWarnings)out.diagnostics.push({code:'UNVERIFIED_PROFILE',message:warning});}
  if(p){
    const byId=new Map(out.schedule.map(s=>[s.id,s]));
    for(const drawing of out.drawings){
      drawing.installationDirection=p.installationDirection;
      const ordered=drawing.sheets.slice().sort((a,b)=>(p.installationDirection==='RIGHT_TO_LEFT'?b.sequence-a.sequence:a.sequence-b.sequence)||a.part-b.part);
      ordered.forEach((sheet,i)=>{sheet.installationSequence=i+1;byId.get(sheet.id).installationSequence=i+1;});
    }
    out.schedule.sort((a,b)=>a.faceId.localeCompare(b.faceId)||a.installationSequence-b.installationSequence);
  }
  if(out.joints.length)out.diagnostics.push({code:isMetal?'METAL_JOINT_GEOMETRY_ONLY':'JOINT_SUPPORT_UNVERIFIED',message:isMetal?'Составные ряды металлочерепицы: только геометрическая DRAFT-симуляция с общей модульной фазой. Заводской замок, окончания стыка и монтаж не подтверждены.':'Торцевой нахлёст введён пользователем. Положение обрешётки и монтажная допустимость стыков не подтверждены.'});
  for(const row of out.schedule){const key=String(row.lengthMm);let g=out.groups.find(g=>g.key===key);if(!g){g={key,lengthMm:row.lengthMm,count:0,ids:[]};out.groups.push(g);}g.count++;g.ids.push(row.id);}
  const bound=Math.max(surface.validation.numericAreaErrorBoundMm2,16384*Number.EPSILON*Math.max(1,out.metrics.grossAreaMm2)*out.schedule.length);
  for(const m of [out.metrics,...out.faces.map(f=>f.metrics)]){
    if(Math.abs(m.grossAreaMm2-m.coverAreaMm2-m.sideLapAreaMm2-m.endLapAreaMm2-m.geometricCutAreaMm2-m.roundingAreaMm2)>bound||Math.min(m.geometricCutAreaMm2,m.roundingAreaMm2,m.sideLapAreaMm2,m.endLapAreaMm2)<-bound)
      fail('NUMERIC_BALANCE_UNPROVEN: баланс вне вычислительной границы.','rows','UNSUPPORTED');
  }
  out.validation={coverageProven:true,materialBalanceProven:true,sharedTopologyProven:true,numericAreaErrorBoundMm2:bound};
  return freezeSnapshot(out);
}
