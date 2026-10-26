// Material rules extend the accepted connected geometry without changing it.
import {calculateConnectedRoofDraft, ConnectedInputError} from './connected-roof-draft.mjs';
import {isPhysicalDTO, freezeSnapshot} from '../poc/physical-sheet-validator.mjs';
import {normalizeMetalProfile, chooseMetalLength, moduleLines, MetalProfileInputError} from './metal-tile-rules.mjs';

export function calculateMetalTileDraft(raw){
  if(!isPhysicalDTO(raw)||!raw||Object.keys(raw).sort().join()!=='profile,roof')
    throw new ConnectedInputError('Нужны только roof и profile: полный ввод связной крыши и металлочерепицы.');
  const profile=normalizeMetalProfile(raw.profile);
  // Caller cannot smuggle the old profiled-sheet length rules into this material.
  if(raw.roof?.profile!=='CUSTOM'||['minMm','maxMm','stepMm'].some(k=>raw.roof?.[k]!==''))
    throw new ConnectedInputError('Правила профлиста не применяются к металлочерепице. Задайте их в параметрах материала.','profile');
  if(raw.roof.grossWidthMm!==raw.profile.grossWidthMm||raw.roof.workingWidthMm!==raw.profile.workingWidthMm)
    throw new ConnectedInputError('Ширины крыши и выбранного профиля должны совпадать.','profile');
  const result=structuredClone(calculateConnectedRoofDraft(raw.roof));
  result.material='METAL_TILE';result.metalInput=structuredClone(raw);result.materialProfile=profile;
  result.diagnostics=[{code:'UNVERIFIED_PROFILE',message:'Синтетическая модель металлочерепицы. Завод, монтажные кромки, положение ступеньки и допустимость геометрических резов реального SKU не подтверждены.'}];
  result.schedule=[];result.groups=[];const warnings=new Set();let lineCount=0;
  for(const drawing of result.drawings){
    const B=drawing.cover.width;
    for(const sheet of drawing.sheets){
      const choice=chooseMetalLength(sheet.requiredLengthSquaredMm2,profile);
      for(const warning of choice.warnings)warnings.add(warning);
      let passed=choice.rulesPassed,reason=choice.reason;
      const length=choice.lengthMm,required=sheet.requiredLengthMm;
      const geometricRemoved=sheet.removedPolygons.slice(); // Base has no length rules.
      const cuts=sheet.cuts.slice();
      // Added stock above the geometric minimum always requires an upper cut.
      if(length>required){
        geometricRemoved.push([[sheet.blank.x,required],[sheet.blank.x+sheet.widthMm,required],[sheet.blank.x+sheet.widthMm,length],[sheet.blank.x,length]]);
        for(let i=0;i<sheet.keptPolygon.length;i++){
          const a=sheet.keptPolygon[i],b=sheet.keptPolygon[(i+1)%sheet.keptPolygon.length];
          if(a[1]===required&&b[1]===required&&a[0]!==b[0]&&!cuts.some(c=>c.edge==='TOP'&&c.y1===required&&c.y2===required))
            cuts.push({edge:'TOP',x1:a[0],y1:a[1],x2:b[0],y2:b[1]});
        }
      }
      const upperCut=cuts.some(c=>c.edge==='TOP'||c.edge==='DIAGONAL');
      if(upperCut&&profile.allowUpperTrim==='NO'){
        passed=false;reason='Для покрытия нужен верхний или диагональный рез, но верхняя подрезка явно запрещена.';
      }
      if(!passed)result.diagnostics.push({code:'EXPLICIT_LENGTH_RULES_FAILED',sheetId:sheet.id,faceId:sheet.faceId,message:sheet.id+': '+reason});
      const lines=moduleLines(length,profile);lineCount+=lines.length;
      if(lineCount>20000)throw new MetalProfileInputError('Больше 20 000 модульных линий на крыше: увеличьте шаг модуля или рабочую ширину.','modulePitchMm','UNSUPPORTED');
      Object.assign(sheet,{lengthMm:length,conditionalLength:choice.conditionalLength,lengthRulesPassed:passed,lengthReason:reason,
        exceedsMax:profile.maxMm!==null&&length>profile.maxMm,cuts,blank:{...sheet.blank,height:length},removedPolygons:geometricRemoved,
        roundingAreaMm2:sheet.widthMm*Math.max(0,length-required),moduleLinesMm:lines,phaseAnchor:'EAVE'});
      sheet.installationSequence=profile.installationDirection==='RIGHT_TO_LEFT'?drawing.sheets.length-sheet.sequence+1:sheet.sequence;
      const {blank,keptPolygon,overlapPolygons,removedPolygons,label,...row}=sheet;
      result.schedule.push(row);
    }
    drawing.installationDirection=profile.installationDirection;
    const face=result.faces.find(f=>f.faceId===drawing.faceId),m=face.metrics;
    m.runningLengthMm=drawing.sheets.reduce((s,x)=>s+x.lengthMm,0);
    m.grossAreaMm2=m.runningLengthMm*profile.grossWidthMm;
    m.roundingAreaMm2=drawing.sheets.reduce((s,x)=>s+x.roundingAreaMm2,0);
    m.removedAreaMm2=m.geometricCutAreaMm2+m.roundingAreaMm2;
    face.lengthMm=Math.max(...drawing.sheets.map(s=>s.lengthMm));face.exceedsMax=drawing.sheets.some(s=>s.exceedsMax);
  }
  result.schedule.sort((a,b)=>a.faceId.localeCompare(b.faceId)||a.installationSequence-b.installationSequence);
  for(const key of Object.keys(result.metrics))result.metrics[key]=result.faces.reduce((s,f)=>s+f.metrics[key],0);
  for(const row of result.schedule){
    const square=row.requiredLengthSquaredMm2;
    const key=(row.conditionalLength?'MM:'+row.lengthMm:'SQ:'+square.n+'/'+square.d)+(row.lengthRulesPassed?':CONDITIONAL':':FAILED');
    let g=result.groups.find(g=>g.key===key);if(!g){g={key,lengthMm:row.lengthMm,count:0,ids:[],lengthRulesPassed:row.lengthRulesPassed};result.groups.push(g);}g.count++;g.ids.push(row.id);
  }
  for(const message of warnings)result.diagnostics.push({code:'UNVERIFIED_PROFILE',message});
  result.factoryStatus=result.schedule.some(s=>!s.lengthRulesPassed)?'EXPLICIT_LENGTH_RULES_FAILED':'UNVERIFIED_PROFILE';
  result.source='Металлочерепица: явно синтетический параметризованный профиль, пользовательские значения. Общая фаза от карниза y=0. Геометрические полосы от левой базы. Направление задаёт только порядок монтажа, не перенос сетки к другой кромке; реальная сторона нахлёста не подтверждена.';
  result.lengthRules='Минимальная длина по ВСЕЙ физической полосе; применяются только заданные min/max, сетка с явным origin, интервалы и правила торцов. Модуль и сетка заказных длин независимы. Длины условны, заводской допуск не подтверждён.';
  result.validation.numericAreaErrorBoundMm2=512*Number.EPSILON*Math.max(1,result.metrics.grossAreaMm2,result.metrics.roofAreaMm2)*result.schedule.length;
  if(Math.abs(result.metrics.grossAreaMm2-result.metrics.coverAreaMm2-result.metrics.lapAreaMm2-result.metrics.geometricCutAreaMm2-result.metrics.roundingAreaMm2)>result.validation.numericAreaErrorBoundMm2)
    throw Error('Metal material balance outside arithmetic bound');
  return freezeSnapshot(result);
}
