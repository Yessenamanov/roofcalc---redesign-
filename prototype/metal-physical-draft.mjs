// Transient presentation only. The accepted CoverLayout owns lengths and IDs.
import {halfPlane,clipBox} from './cover-layout.mjs';
import {moduleLines,normalizeMetalProfile} from './metal-tile-rules.mjs';
import {metalCatalogPresets} from './metal-tile-ui.mjs';
import {freezeSnapshot,isPhysicalDTO} from '../poc/physical-sheet-validator.mjs';

export class MetalPhysicalError extends Error {
  constructor(code,message){super(message);this.name='MetalPhysicalError';this.code=code;}
}
const fail=(code,message)=>{throw new MetalPhysicalError(code,message);};
// Translate before the area sum: global u*y products lose the sign of thin
// positive regions. This changes no coordinates or accepted length decisions.
const signed=p=>p.length?p.reduce((s,a,i)=>{const b=p[(i+1)%p.length],o=p[0];return s+(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);},0)/2:0;
const polygonArea=p=>Math.abs(signed(p));
const near=(a,b,scale=1)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1,scale)*Number.EPSILON*32768;
const check=(yes,message)=>{if(!yes)fail('CORRUPT_PHYSICAL_SNAPSHOT',message);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function polygon(p){check(Array.isArray(p)&&p.length>=3&&p.every(q=>Array.isArray(q)&&q.length===2&&q.every(Number.isFinite))&&signed(p)>0,'Повреждены или обращены вершины контура.');return p;}
function intersection(p,cover){for(let i=0;i<cover.length;i++){const a=cover[i],b=cover[(i+1)%cover.length];p=halfPlane(p,q=>(b[0]-a[0])*(q[1]-a[1])-(b[1]-a[1])*(q[0]-a[0]));}return p;}
const local=(p,r)=>p.map(([x,y])=>[x-r.origin.u,y-r.origin.v]);

export function buildMetalPhysical(s,{supplyMode='CUT_TO_SIZE',currentSnapshot=s}={}){
  check(s===currentSnapshot,'Устаревший результат: физическая схема и печать закрыты.');
  check(s&&Object.isFrozen(s)&&isPhysicalDTO(s),'Нужен неизменяемый конечный результат без неконечных значений.');
  check(s.status==='DRAFT'&&s.factoryStatus==='UNVERIFIED_PROFILE'&&s.orderExportAllowed===false&&s.offcutReuseAllowed===false,'Подменены заводской статус или разрешения.');
  if(s.material!=='METAL_TILE'||s.kind!=='CONNECTED_ROOF_DRAFT'||s.input?.template!=='S20')fail('UNSUPPORTED_PHYSICAL_SCOPE','Физическая карточка металлочерепицы поддержана для трёхскатной S20. Базовый предварительный расчёт сохранён.');
  check(!s.supply,'Подменён способ снабжения: требуется «Листы под размер».');
  if(supplyMode!=='CUT_TO_SIZE')fail('UNSUPPORTED_PHYSICAL_SCOPE','Физическая карточка металлочерепицы доступна в режиме «Листы под размер».');
  const raw=s.calculationInput,p=s.materialProfile;
  check(raw?.material==='METAL_TILE'&&same(raw.roof,s.input)&&same(normalizeMetalProfile(raw.metalProfile),p),'Профиль или исходный ввод расходится с результатом.');
  if(s.joints?.length||s.schedule.some(r=>r.parts!==1)||Object.values(raw.boundary.faces).some(b=>Number(b.eaveMm)!==0||Number(b.ridgeMm)!==0))fail('UNSUPPORTED_PHYSICAL_SCOPE','Физическая карточка требует цельных листов без торцевых стыков, добавленных свесов и отступов. Базовая раскладка продолжает работать.');
  const G=p.grossWidthMm,W=p.workingWidthMm;
  const syntheticM1=G===1190&&W===1100&&p.modulePitchMm===350&&p.modulePhaseMm===50;
  // Nominal geometry can match a catalog tuple even for CUSTOM. It cannot identify a family.
  const catalog=p.modulePhaseMm===null&&metalCatalogPresets.some(({gross,working,pitch})=>G===Number(gross)&&W===Number(working)&&p.modulePitchMm===Number(pitch));
  if(!syntheticM1&&!catalog)fail('UNSUPPORTED_PHYSICAL_PROFILE','Для этих ширин, шага или фазы расширенная карточка листа недоступна. Базовый расчёт сохранён.');
  if(p.minMm!==null||p.maxMm!==null||p.orderLengthStepMm!==null||p.orderLengthOriginMm!==null||p.lowerEndPhaseMm!==null||p.upperEndPhaseMm!==null||p.forbiddenIntervals.length||
    (catalog&&[p.allowLowerTrim,p.allowUpperTrim,p.installationDirection].some(value=>value!=='UNKNOWN')))fail('UNSUPPORTED_PHYSICAL_SCOPE','Физическая карточка этого этапа требует геометрических длин без заданных ограничений длины, правил торцов и монтажа. Базовый расчёт сохранён.');
  check(s.validation?.coverageProven===true&&s.validation.materialBalanceProven===true&&s.schedule.length>0,'Полное покрытие и баланс не подтверждены.');
  check(s.drawings.length===3&&same(s.drawings.map(d=>d.faceId),['F1','F2','F3']),'Потерян скат S20.');
  check(same(s.faces.map(f=>f.faceId),['F1','F2','F3']),'Потерян скат в итогах.');
  const ids=new Map(),rows=[];
  for(const d of s.drawings){
    const cover=polygon(d.coverPolygon),base=s.requiredCover.drawings.find(f=>f.faceId===d.faceId);
    check(base&&same(cover,base.coverPolygon)&&same(d.eave,base.eave)&&same(d.measuredPolygon,base.measuredPolygon),'Контур ската расходится с исходным покрытием.');
    const faceRows=s.schedule.filter(r=>r.faceId===d.faceId).sort((a,b)=>a.sequence-b.sequence),count=d.cover.width<=G?1:1+Math.ceil((d.cover.width-G)/W);
    check(faceRows.length===count&&d.sheets.length===count&&s.faces.find(f=>f.faceId===d.faceId).count===count,'Пропущены листы или добавлена лишняя полоса.');
    let faceCover=0;
    for(const [i,r]of faceRows.entries()){
      check(r.id===d.faceId+'-'+String(i+1).padStart(2,'0')&&!ids.has(r.id),'Повторён или изменён sheetID.');ids.set(r.id,r.lengthMm);
      check(r.sequence===i+1&&r.part===1&&r.origin.u===i*W&&r.origin.v===0&&r.widthMm===G&&r.lengthMm>0&&r.requiredLengthMm>0&&near(r.requiredLengthMm,r.lengthMm,r.lengthMm)&&r.lengthRulesPassed===true&&r.conditionalLength===true&&!r.exceedsMax,'Повреждены локальная база, ширина или условная длина.');
      const sheet=d.sheets.find(q=>q.id===r.id);check(sheet,'Потеряна связь листа с чертежом.');
      for(const key of Object.keys(r))check(same(r[key],sheet[key]),r.id+': ведомость расходится с чертежом: '+key);
      const kept=polygon(r.cut_contour);check(same(kept,sheet.keptPolygon),'Подменён сохраняемый контур.');
      const expected=clipBox(cover,r.origin.u,r.origin.u+G,0,r.lengthMm),scale=G*r.lengthMm;
      check(near(polygonArea(expected),polygonArea(kept),scale)&&near(polygonArea(intersection(kept,expected)),polygonArea(kept),scale),'Сохраняемый контур не покрывает физическую полосу.');
      check(near(Math.max(...kept.map(q=>q[1])),r.requiredLengthMm,r.lengthMm),'Условная длина не совпадает с верхом контура.');
      check(same(r.moduleLinesMm,moduleLines(r.lengthMm,p)),'Модульная разметка устарела после смены шага или фазы.');
      const K=local(kept,r),B=[[0,0],[G,0],[G,r.lengthMm],[0,r.lengthMm]];
      check(K.every(([x,y])=>x>=-1e-7&&x<=G+1e-7&&y>=-1e-7&&y<=r.lengthMm+1e-7),'Локальный контур вышел из огибающей.');
      // Use accepted partition polygons, never infer manufacturing operations.
      const removed=sheet.removedPolygons.filter(q=>polygonArea(q)>0).map((q,j)=>({id:r.id+'-GEOM-R'+String(j+1).padStart(2,'0'),sheetID:r.id,polygon:local(polygon(q),r),areaMm2:polygonArea(q),reusable:false}));
      const pieces=[K,...removed.map(o=>o.polygon)];
      for(let a=0;a<pieces.length;a++){
        check(near(polygonArea(intersection(pieces[a],B)),polygonArea(pieces[a]),scale),'Область удаления вне огибающей.');
        for(let b=0;b<a;b++)check(near(polygonArea(intersection(pieces[a],pieces[b])),0,scale),'Геометрические области перекрываются.');
      }
      const retained=polygonArea(K),removedArea=removed.reduce((n,o)=>n+o.areaMm2,0);
      check(near(retained,r.retainedAreaMm2,scale)&&near(retained+removedArea,scale,scale)&&near(r.lapAreaMm2,r.sideLapAreaMm2,scale)&&r.endLapAreaMm2===0,'Не сходится полный баланс листа.');
      const lap=sheet.overlapPolygons.map(q=>local(polygon(q),r));
      check(near(lap.reduce((n,q)=>n+polygonArea(q),0),r.sideLapAreaMm2,scale),'Боковой нахлёст учтён неверно.');
      const expectedLap=i?clipBox(K,0,G-W):[];
      check(r.sideLapAreaMm2>=0&&near(polygonArea(expectedLap),r.sideLapAreaMm2,scale)&&lap.length<=1&&lap.every(q=>expectedLap.length>=3&&near(polygonArea(intersection(q,expectedLap)),polygonArea(q),scale)),'Подменена область бокового нахлёста.');
      faceCover+=retained-r.sideLapAreaMm2;
      const top=K.filter((q,j)=>q[1]>0&&K[(j+1)%K.length][1]>=0).slice().sort((a,b)=>a[0]-b[0]);
      const marks=top.map((q,j)=>({label:String.fromCharCode(65+j),x:q[0],y:q[1]}));
      const retainedWidthMm=Math.max(...K.map(q=>q[0]))-Math.min(...K.map(q=>q[0]));
      rows.push({sheetID:r.id,faceId:r.faceId,origin:r.origin,widthMm:G,lengthMm:r.lengthMm,retainedWidthMm,blank:B,keptPolygon:K,overlapPolygons:lap,removed,marks,moduleLinesMm:r.moduleLinesMm,retainedAreaMm2:retained,removedAreaMm2:removedArea,grossAreaMm2:scale,sideLapAreaMm2:r.sideLapAreaMm2,newCoverAreaMm2:retained-r.sideLapAreaMm2,edgeRisk:(retainedWidthMm<G?'Сохраняемая ширина до '+retainedWidthMm+' мм при боковом нахлёсте '+(G-W)+' мм. ':'')+'Крепление и допустимость кромок, в том числе узких частей, не подтверждены.'});
    }
    check(near(faceCover,polygonArea(cover),s.metrics.grossAreaMm2),'Есть разрыв покрытия или неверный нахлёст на скате.');
  }
  check(ids.size===s.schedule.length,'Неизвестный скат в ведомости.');
  check(s.metrics.blankCount===ids.size&&near(rows.reduce((n,r)=>n+r.lengthMm,0),s.metrics.runningLengthMm,s.metrics.runningLengthMm),'Не сходятся количество или метраж.');
  const grouped=new Set();
  for(const g of s.groups){
    check(g.count===g.ids.length&&g.count>0,'Повреждена группа длин.');
    for(const id of g.ids){check(!grouped.has(id)&&ids.get(id)===g.lengthMm,'Группы длин расходятся с ведомостью.');grouped.add(id);}
  }
  check(grouped.size===ids.size,'В группах длин отсутствуют листы.');
  for(const [key,value]of [['grossAreaMm2',rows.reduce((n,r)=>n+r.grossAreaMm2,0)],['retainedAreaMm2',rows.reduce((n,r)=>n+r.retainedAreaMm2,0)],['removedAreaMm2',rows.reduce((n,r)=>n+r.removedAreaMm2,0)],['coverAreaMm2',rows.reduce((n,r)=>n+r.newCoverAreaMm2,0)]])check(near(value,s.metrics[key],s.metrics.grossAreaMm2),'Не сходится итог крыши: '+key);
  return freezeSnapshot({status:'DRAFT',factoryStatus:'UNVERIFIED_PROFILE',orderExportAllowed:false,offcutReuseAllowed:false,kerf:'UNKNOWN',sourceAvailable:'NOT_VERIFIED',manufacturedLength:'NOT_VERIFIED',rows,metrics:s.metrics});
}
