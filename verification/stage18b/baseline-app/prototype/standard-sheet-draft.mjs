// Additive stock ledger. The established core owns geometry and length selection.
import {freezeSnapshot,isPhysicalDTO} from '../poc/physical-sheet-validator.mjs';
import {DraftInputError} from './rectangular-draft.mjs';

export const STOCK_LENGTH_MM=6000;
export class StockInputError extends DraftInputError {}
const fail=message=>{throw new StockInputError(message,'supply-mode');};
const rectangle=b=>[[b.x,b.y],[b.x+b.width,b.y],[b.x+b.width,b.y+b.height],[b.x,b.y+b.height]];
const close=(a,b)=>Math.abs(a-b)<=64*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b));
function bounds(p){const xs=p.map(v=>v[0]),ys=p.map(v=>v[1]);return {x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};}
function boxPolygon(p){
  if(!Array.isArray(p)||p.length!==4||p.some(v=>!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite)))fail('Для листов 6 м поддержаны только два прямоугольных ската.');
  const b=bounds(p),expected=rectangle(b);
  if(b.width<=0||b.height<=0||!expected.every(v=>p.some(a=>close(a[0],v[0])&&close(a[1],v[1]))))fail('Контур не является прямоугольником. Режим 6 м пока недоступен для этой крыши.');
  return b;
}
export function withStandardSheets(base,{material='PROFILED_SHEET'}={}){
  if(!isPhysicalDTO(base)||!base||material!=='PROFILED_SHEET'||base.material==='METAL_TILE')fail('Стандартные листы 6 м поддержаны только для профлиста. Выберите «Листы под размер».');
  if(base.supply)fail('Складской расчёт уже содержит исходные заготовки. Повторная обработка запрещена.');
  if(!['RECTANGULAR_DRAFT','CONNECTED_ROOF_DRAFT'].includes(base.kind)||base.drawings?.length!==2||base.kind==='CONNECTED_ROOF_DRAFT'&&base.input?.template!=='S19')fail('Режим 6 м пока поддерживает только два прямоугольных ската. Выберите «Листы под размер» для этой формы.');
  if(base.status!=='DRAFT'||base.factoryStatus==='EXPLICIT_LENGTH_RULES_FAILED'||base.joints?.length||!base.schedule?.length||base.schedule.some(r=>(r.parts??1)!==1||r.lengthRulesPassed===false||r.exceedsMax))fail('Для режима 6 м нужны цельные листы без стыков и нарушений ограничений длины. Проверьте параметры раскроя.');
  const schedule=[],operations=[],offcuts=[],byId=new Map();
  let purchased=0,retained=0,main=0,finish=0,width=0,running=0,lap=0;
  const expectedIds=new Set(base.schedule.map(r=>r.id));
  for(const drawing of base.drawings){
    const faceBox=boxPolygon(drawing.coverPolygon??rectangle(drawing.cover));
    for(const sheet of drawing.sheets){
      if(!expectedIds.has(sheet.id)||byId.has(sheet.id))fail('Нарушена связь физических листов со снимком расчёта.');
      const footprint=boxPolygon(sheet.keptPolygon??rectangle(sheet.kept)),G=sheet.widthMm,L=sheet.lengthMm,H=sheet.requiredLengthMm;
      if(![G,L,H].every(Number.isFinite)||G<=0||H<=0||L<H||L>STOCK_LENGTH_MM)fail('Лист '+sheet.id+': требуется '+L+' мм после запаса и правил длины. Заготовка 6000 мм не подходит. Стык автоматически не создаётся; выберите «Листы под размер» или измените исходные условия.');
      if(!close(footprint.height,H)||footprint.width>G||!close(footprint.x,sheet.blank.x)||!close(footprint.y,sheet.blank.y))fail('Сохраняемая часть листа не соответствует поддержанному прямоугольному раскрою.');
      const id=sheet.id,sourceId=id+'-B6000',cutOperations=[],pieces=[];
      const sourceBlank={id:sourceId,sheetID:id,lengthMm:STOCK_LENGTH_MM,widthMm:G,availability:'ASSUMED_STOCK',profileStatus:'UNVERIFIED_PROFILE'};
      function cut(kind,axis,atMm,piece){
        if(piece.width<=0||piece.height<=0)return;
        const operationID=id+'-C'+(cutOperations.length+1),offcutID=id+'-O'+(pieces.length+1);
        const op={id:operationID,sheetID:id,sourceBlankID:sourceId,sequence:cutOperations.length+1,kind,axis,atMm,kerfMm:null,status:'UNVERIFIED_PROFILE',offcutID};
        const offcut={id:offcutID,sheetID:id,sourceBlankID:sourceId,cutOperationID:operationID,kind,lengthMm:piece.height,widthMm:piece.width,localBox:piece,areaMm2:piece.width*piece.height,orientation:'AS_SOURCE',edges:'UNKNOWN',reuseAllowed:false,usableDimensionsGuaranteed:false};
        cutOperations.push(op);pieces.push(offcut);operations.push(op);offcuts.push(offcut);
      }
      // Order matters: disjoint pieces; the corner is counted only in the top strip.
      cut('SOURCE_LENGTH','LENGTH',L,{x:0,y:L,width:G,height:STOCK_LENGTH_MM-L});
      cut('FINISH_LENGTH','LENGTH',H,{x:0,y:H,width:G,height:L-H});
      cut('WIDTH','WIDTH',footprint.width,{x:footprint.width,y:0,width:G-footprint.width,height:H});
      const overlapWidth=sheet.sequence===1?0:Number(base.input.workingWidthMm)?Math.max(0,G-Number(base.input.workingWidthMm)):0;
      const row={...base.schedule.find(r=>r.id===id),sheetID:id,sourceBlank,
        requiredCover:{lengthMm:H,widthMm:footprint.width,additionalCoverageWidthMm:footprint.width-overlapWidth,polygon:rectangle(footprint)},
        cutTarget:{lengthMm:L,widthMm:G,ruleSource:'EXISTING_CORE_LENGTH_CHOICE',allowanceMm:base.survey?.trimAllowanceMm??0},
        installedFootprint:{...footprint,lengthMm:footprint.height,widthMm:footprint.width,polygon:sheet.keptPolygon??rectangle(sheet.kept),status:'PROPOSED_UNVERIFIED_CUTS'},
        cutOperations,offcuts:pieces,installationStatus:'UNVERIFIED_PROFILE',sideLapWidthMm:overlapWidth,
        facePosition:sheet.sequence,edgePosition:sheet.sequence===1?(drawing.sheets.length===1?'FIRST_AND_LAST':'FIRST'):sheet.sequence===drawing.sheets.length?'LAST':'MIDDLE'};
      const sheetRetained=footprint.width*H,sheetLap=overlapWidth*H;
      purchased+=G*STOCK_LENGTH_MM;running+=STOCK_LENGTH_MM;retained+=sheetRetained;lap+=sheetLap;
      main+=G*(STOCK_LENGTH_MM-L);finish+=G*(L-H);width+=(G-footprint.width)*H;
      byId.set(id,row);schedule.push(row);
    }
    if(!close(faceBox.width, drawing.cover.width)||!close(faceBox.height,drawing.cover.height))fail('Размер ската расходится с его контуром.');
  }
  if(schedule.length!==expectedIds.size||schedule.length!==base.schedule.length)fail('Не все физические листы связаны с заготовками 6000 мм.');
  const bound=Math.max(base.validation?.numericAreaErrorBoundMm2??0,16384*Number.EPSILON*purchased*schedule.length);
  if(Math.abs(purchased-retained-main-finish-width)>bound||Math.abs(retained-base.metrics.coverAreaMm2-lap)>bound)fail('Не удалось подтвердить баланс металла стандартных заготовок.');
  return freezeSnapshot({...base,supply:{version:1,mode:'STANDARD_6000',sourceLengthMm:STOCK_LENGTH_MM,reuseAllowed:false,kerfMm:null,offcutDimensions:'NOMINAL_ZERO_KERF_NOT_GUARANTEED',cutApproval:'UNVERIFIED_PROFILE'},
    schedule,cutOperations:operations,offcuts,
    drawings:base.drawings.map(d=>({...d,sheets:d.sheets.map(s=>({...s,...byId.get(s.id)}))})),
    // Preserve original geometry/core metrics for independent reconciliation, never as procurement totals.
    cutToSizeMetrics:base.metrics,
    optimization:null,cutToSizeOptimization:base.optimization??null,
    metrics:{...base.metrics,blankCount:schedule.length,runningLengthMm:running,grossAreaMm2:purchased,retainedAreaMm2:retained,lapAreaMm2:lap,sideLapAreaMm2:lap,endLapAreaMm2:0,sourceLengthOffcutAreaMm2:main,finishingLengthOffcutAreaMm2:finish,sideCutAreaMm2:width,roundingAreaMm2:finish,removedAreaMm2:main+finish+width},
    stockValidation:{oneSourcePerSheet:true,materialBalanceProven:true,numericAreaErrorBoundMm2:bound},
    diagnostics:[...base.diagnostics,{code:'STOCK_CUTS_UNVERIFIED',message:'Заготовки по 6000 мм учтены целиком. Все резы и крепление крайних полос требуют проверки для конкретного профиля. Остатки номинальные: ширина реза неизвестна, повторное применение выключено.'}],
    orderExportAllowed:false,factoryStatus:'UNVERIFIED_PROFILE'});
}
