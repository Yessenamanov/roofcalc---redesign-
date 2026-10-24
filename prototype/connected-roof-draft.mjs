// Connected, nominal profiled-sheet DRAFT. POC05 owns topology and surface charts.
// Its virtual profile/strips carry NO physical authority into this module.
import {templateInput, templateDefinitions, calculateMultiSlopePreview} from '../poc/multi-slope-preview.mjs';
import {isPhysicalDTO, freezeSnapshot} from '../poc/physical-sheet-validator.mjs';

export const connectedTemplates=templateDefinitions;
export const connectedDefaults=freezeSnapshot({template:'S19',params:Object.fromEntries(Object.entries(templateDefinitions[0].defaults).map(([k,v])=>[k,String(v)])),
  profile:'CUSTOM',grossWidthMm:'1150',workingWidthMm:'1100',minMm:'',maxMm:'',stepMm:''});
export class ConnectedInputError extends Error {
  constructor(message,field,status='INVALID'){super(message);this.field=field;this.status=status;}
}
const fail=(message,field,status)=>{throw new ConnectedInputError(message,field,status);};
const keys=(v,expected)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===expected.slice().sort().join();
const gcd=(a,b)=>{a=a<0n?-a:a;while(b)[a,b]=[b,a%b];return a;};
function q(n,d=1n){if(d<0n){n=-n;d=-d;}const g=gcd(n,d);return {n:n/g,d:d/g};}
// Number dimensions reaching this boundary are validated integer/half mm.
const halfSafe=n=>Number.isSafeInteger(n)||Number.isSafeInteger(n*2);
const Q=n=>typeof n==='number'&&!Number.isSafeInteger(n)?q(BigInt(n*2),2n):q(BigInt(n)),add=(a,b)=>q(a.n*b.d+b.n*a.d,a.d*b.d),sub=(a,b)=>q(a.n*b.d-b.n*a.d,a.d*b.d),
  mul=(a,b)=>q(a.n*b.n,a.d*b.d),div=(a,b)=>q(a.n*b.d,a.d*b.n),cmp=(a,b)=>a.n*b.d-b.n*a.d,
  num=a=>Number(a.n)/Number(a.d),dto=a=>({n:String(a.n),d:String(a.d)}),parse=a=>q(BigInt(a.n),BigInt(a.d));
function area(p){let sum=Q(0);for(let i=0;i<p.length;i++){const b=p[(i+1)%p.length];sum=add(sum,sub(mul(p[i][0],b[1]),mul(b[0],p[i][1])));}return q(sum.n<0n?-sum.n:sum.n,sum.d*2n);}
const clean=p=>p.filter((a,i)=>i===0||cmp(a[0],p[i-1][0])!==0n||cmp(a[1],p[i-1][1])!==0n);
function closedClean(p){const out=clean(p);if(out.length>1&&cmp(out[0][0],out.at(-1)[0])===0n&&cmp(out[0][1],out.at(-1)[1])===0n)out.pop();return out;}
function normalize(raw){
  if(!isPhysicalDTO(raw)||!keys(raw,Object.keys(connectedDefaults)))fail('Повреждённый ввод связной крыши. Верните начальные размеры.');
  const def=connectedTemplates.find(t=>t.id===raw.template);
  if(!def)fail('UNSUPPORTED: поддержаны двухскатная, трёхскатная, вальмовая и шатровая крыши.','template','UNSUPPORTED');
  if(!keys(raw.params,Object.keys(def.defaults)))fail('Нужен полный набор размеров выбранной крыши без дополнительных полей.','params');
  if(!['CUSTOM','MP20'].includes(raw.profile))fail('Неизвестный профиль.','profile');
  const integer=(s,key,optional=false)=>{
    if(optional&&s==='')return null;
    if(typeof s!=='string'||!/^\d{1,6}$/.test(s.trim())||Number(s)<1||Number(s)>100000)
      fail('Размер '+key+': введите целые миллиметры от 1 до 100 000.',key);
    return Number(s);
  };
  const params=Object.fromEntries(Object.entries(raw.params).map(([k,s])=>[k,integer(s,k)]));
  const values=Object.fromEntries(['grossWidthMm','workingWidthMm','minMm','maxMm','stepMm'].map(k=>[k,integer(raw[k],k,['minMm','maxMm','stepMm'].includes(k))]));
  if(values.workingWidthMm>values.grossWidthMm)fail('Рабочая ширина не может быть больше полной.','workingWidthMm');
  if(values.minMm!==null&&values.maxMm!==null&&values.minMm>values.maxMm)fail('Минимальная длина больше максимальной.','minMm');
  if(raw.profile==='MP20'&&(values.grossWidthMm!==1150||values.workingWidthMm!==1100))fail('Номинальные ширины МП-20-R: 1150 / 1100 мм.','profile');
  const geometryInput=templateInput(raw.template,params);
  if(geometryInput.templateError)fail('UNSUPPORTED: конёк должен находиться внутри плана, его отступы в сумме меньше длины.','params','UNSUPPORTED');
  return {...values,params,geometryInput};
}
// Exact squared comparisons choose the smallest k*step >= true required length.
// No float ceil at an irrational/grid boundary. Unknown step stays unrounded.
function chooseLength(square,min,step){
  const lower=Math.max(1,min??1);
  if(step===null)return Math.max(min??0,Math.sqrt(num(square)));
  let lo=BigInt(Math.ceil(lower/step)),hi=lo;
  const enough=k=>k*k*BigInt(step)*BigInt(step)*square.d>=square.n;
  while(!enough(hi))hi*=2n;
  while(lo<hi){const m=(lo+hi)/2n;if(enough(m))hi=m;else lo=m+1n;}
  return Number(lo)*step;
}
const metricKeys=['blankCount','runningLengthMm','roofAreaMm2','coverAreaMm2','grossAreaMm2','retainedAreaMm2','lapAreaMm2','geometricCutAreaMm2','roundingAreaMm2','removedAreaMm2'];
const emptyMetrics=()=>Object.fromEntries(metricKeys.map(k=>[k,0]));

export function calculateConnectedRoofDraft(raw){
  const v=normalize(raw),{geometryInput,grossWidthMm:G,workingWidthMm:W,minMm:min,maxMm:max,stepMm:step}=v;
  const topology=calculateMultiSlopePreview(geometryInput);
  if(topology.geometry?.geometryStatus!=='GEOMETRY_VALID'||!topology.validation.coverageProven)
    fail('Геометрия не подтверждена: '+topology.diagnostics.at(-1)?.code,'params','UNSUPPORTED');
  const faces=[],drawings=[],schedule=[],diagnostics=[],metrics=emptyMetrics();
  for(const chart of topology.faces){
    const polygon=chart.polygonUw.map(p=>[parse(p.u),parse(p.w)]),factor=parse(chart.vScaleSquared),scale=Math.sqrt(num(factor));
    const B=Math.max(...polygon.map(p=>num(p[0]))),H=Math.max(...polygon.map(p=>num(p[1])));
    const upper=polygon.filter(p=>p[1].n>0n).sort((a,b)=>cmp(a[0],b[0])<0n?-1:1);
    const X=num(upper[0][0]),T=num(upper.at(-1)[0])-X;
    // Templates have a level external eave and one level contained top/apex.
    // Fail closed if a future POC template changes that narrower contract.
    if(!Number.isSafeInteger(B)||!halfSafe(H)||!halfSafe(X)||!halfSafe(T)||X<0||X+T>B||
       polygon.some(p=>p[1].n!==0n&&cmp(p[1],Q(H))!==0n)||polygon.filter(p=>p[1].n===0n).length!==2)
      fail('UNSUPPORTED: нужен горизонтальный карниз и одно верхнее основание либо вершина внутри его ширины.','params','UNSUPPORTED');
    const count=B<=G?1:1+Math.ceil((B-G)/W);
    if(count>512)fail(chart.id+': больше 512 листов. Увеличьте рабочую ширину.','workingWidthMm','UNSUPPORTED');
    const height=x=>x<0||x>B?Q(0):x<X?div(mul(Q(H),Q(x)),Q(X)):x>X+T?div(mul(Q(H),Q(B-x)),Q(B-X-T)):Q(H);
    // At a vertical end, add its drop to zero before extending beyond the roof.
    const chain=(a,b)=>[...new Set([a,...[X,X+T,B].filter(x=>x>a&&x<b),b])]
      .flatMap(x=>x===B&&b>B?[[Q(x),height(x)],[Q(x),Q(0)]]:[[Q(x),height(x)]]);
    const contour=(a,b)=>closedClean([[Q(a),Q(0)],[Q(b),Q(0)],...chain(a,b).reverse()]);
    const surface=p=>p.map(pt=>[num(pt[0]),num(pt[1])*scale]);
    const faceMetrics=emptyMetrics(),sheets=[];let retainedPlan=Q(0),lapPlan=Q(0),coverPlan=Q(0),right=0;
    for(let i=0;i<count;i++){
      const a=i*W,b=Math.min(a+G,B),kept=contour(a,b),ar=area(kept),top=chain(a,b);
      if(ar.n<=0n||a>right)throw Error('Positive-area coverage gap');
      const maxW=top.map(p=>p[1]).reduce((a,b)=>cmp(a,b)>0n?a:b),square=mul(mul(maxW,maxW),factor);
      const required=Math.sqrt(num(square)),length=chooseLength(square,min,step),id=chart.id+'-'+String(i+1).padStart(2,'0');
      const exceedsMax=max!==null&&(step!==null?length>max:cmp(square,Q(max*max))>0n||(min!==null&&min>max));
      if(exceedsMax)diagnostics.push({code:'MAX_LENGTH_EXCEEDED',faceId:chart.id,sheetId:id,message:id+': требуется '+length+' мм, больше max '+max+' мм. Цельный лист по этим ограничениям недопустим; составные ряды выключены.'});
      const overlap=i?[contour(a,Math.min(b,right))]:[],overlapArea=overlap.reduce((s,p)=>add(s,area(p)),Q(0));
      const addedArea=area(contour(right,b));coverPlan=add(coverPlan,addedArea);right=b;
      retainedPlan=add(retainedPlan,ar);lapPlan=add(lapPlan,overlapArea);
      const cutPlan=sub(mul(Q(G),maxW),ar),cutArea=num(cutPlan)*scale;
      // This subtraction uses numeric sqrt, never a geometric predicate. Its
      // explicit arithmetic bound is returned below, distinct from survey error.
      const roundingArea=G*Math.max(0,length-required),cuts=[];
      for(let j=1;j<top.length;j++){
        const p=top[j-1],t=top[j];
        if(cmp(p[0],t[0])===0n)continue;
        if(cmp(p[1],t[1])!==0n||num(p[1])*scale<length)cuts.push({edge:cmp(p[1],t[1])!==0n?'DIAGONAL':'TOP',x1:num(p[0]),y1:num(p[1])*scale,x2:num(t[0]),y2:num(t[1])*scale});
      }
      if(b<a+G&&height(b).n>0n)cuts.push({edge:'RIGHT',x1:b,y1:0,x2:b,y2:num(height(b))*scale});
      const removed=[];
      const removedShape=closedClean([[Q(a),maxW],[Q(a+G),maxW],...chain(a,a+G).reverse()]);
      if(cmp(area(removedShape),cutPlan)!==0n||cutPlan.n<0n)throw Error('Exact cut balance failed');
      if(cutPlan.n)removed.push(surface(removedShape));
      if(roundingArea>0)removed.push([[a,required],[a+G,required],[a+G,length],[a,length]]);
      const row={id,faceId:chart.id,sequence:i+1,origin:{u:a,v:0},widthMm:G,requiredLengthMm:required,lengthMm:length,
        requiredLengthSquaredMm2:dto(square),conditionalLength:min!==null||step!==null,exceedsMax,cuts,
        cut_contour:surface(kept),retainedAreaMm2:num(ar)*scale,lapAreaMm2:num(overlapArea)*scale,cutAreaMm2:cutArea,roundingAreaMm2:roundingArea};
      schedule.push(row);sheets.push({...row,blank:{x:a,y:0,width:G,height:length},keptPolygon:surface(kept),overlapPolygons:overlap.map(surface),removedPolygons:removed,
        label:{x:(a+b)/2,y:required*.3}});
      for(const [k,n]of Object.entries({blankCount:1,runningLengthMm:length,grossAreaMm2:G*length,retainedAreaMm2:row.retainedAreaMm2,
        lapAreaMm2:row.lapAreaMm2,geometricCutAreaMm2:cutArea,roundingAreaMm2:roundingArea,removedAreaMm2:cutArea+roundingArea}))faceMetrics[k]+=n;
    }
    const expected=area(polygon);
    if(right!==B||cmp(coverPlan,expected)!==0n||cmp(retainedPlan,add(expected,lapPlan))!==0n)throw Error('Exact per-face coverage/accounting failed');
    faceMetrics.roofAreaMm2=faceMetrics.coverAreaMm2=num(expected)*scale;
    faces.push({faceId:chart.id,count,requiredLengthMm:H*scale,lengthMm:Math.max(...sheets.map(s=>s.lengthMm)),exceedsMax:sheets.some(s=>s.exceedsMax),metrics:faceMetrics});
    drawings.push({faceId:chart.id,cover:{x:0,y:0,width:B,height:H*scale},coverPolygon:surface(polygon),polygonUw:polygon.map(pt=>pt.map(dto)),vScaleSquared:chart.vScaleSquared,
      vertexIds:chart.vertexIds,eave:chart.eave,sheets,validation:{exactProjectedCoverAreaMm2:dto(expected),exactProjectedLapAreaMm2:dto(lapPlan),exactProjectedRetainedAreaMm2:dto(retainedPlan)}});
    for(const k of metricKeys)metrics[k]+=faceMetrics[k];
  }
  const edges=topology.edges.map((e,i)=>{
    const [a,b]=e.vertexIds,points=[geometryInput.model.vertices[a],geometryInput.model.vertices[b]];
    const faceIds=geometryInput.model.faces.flatMap((f,j)=>f.some((x,k)=>x===a&&f[(k+1)%f.length]===b||x===b&&f[(k+1)%f.length]===a)?['F'+(j+1)]:[]);
    return {id:'EDGE-'+(i+1),vertexIds:e.vertexIds,kind:e.kind,faceIds,lengthMm:Math.hypot(...points[0].map((n,j)=>n-points[1][j]))};
  });
  const groups=[];for(const row of schedule){
    // Equality of unrounded radicals is exact equality of rational squared
    // lengths, not equality of their rounded display strings.
    const minChosen=min!==null&&cmp(parse(row.requiredLengthSquaredMm2),Q(min*min))<=0n;
    const key=step!==null||minChosen?'MM:'+row.lengthMm:'SQ:'+row.requiredLengthSquaredMm2.n+'/'+row.requiredLengthSquaredMm2.d;
    let group=groups.find(g=>g.key===key);if(!group){group={key,lengthMm:row.lengthMm,count:0,ids:[]};groups.push(group);}group.count++;group.ids.push(row.id);
  }
  const numericAreaErrorBoundMm2=512*Number.EPSILON*Math.max(1,metrics.grossAreaMm2,metrics.roofAreaMm2)*schedule.length;
  if(Math.abs(metrics.roofAreaMm2-topology.geometry.areaM2*1e6)>numericAreaErrorBoundMm2||
     Math.abs(metrics.grossAreaMm2-metrics.coverAreaMm2-metrics.lapAreaMm2-metrics.removedAreaMm2)>numericAreaErrorBoundMm2)
    throw Error('Numeric surface accounting outside declared arithmetic bound');
  return freezeSnapshot({kind:'CONNECTED_ROOF_DRAFT',status:'DRAFT',factoryStatus:diagnostics.length?'EXPLICIT_LENGTH_RULES_FAILED':'UNVERIFIED_PROFILE',
    geometryStatus:'CONNECTED_NOMINAL_COVERAGE_CHECKED',orderExportAllowed:false,offcutReuseAllowed:false,compoundRowsAllowed:false,
    input:structuredClone(raw),geometryInput,edges,faces,drawings,schedule,groups,metrics,diagnostics,
    validation:{coverageProven:true,materialBalanceProven:true,sharedTopologyProven:true,numericAreaErrorBoundMm2,coreAreaBoundsM2:topology.geometry.numericBounds.areaM2},
    source:raw.profile==='MP20'?'МП-20-R: номинальные ширины 1150/1100 мм, PRODUCT_CARD. Exact SKU, монтаж и диагональные резы не подтверждены.':'Пользовательские ширины. Связная номинальная геометрия по плану, обмер и монтаж не подтверждены.',
    lengthRules:step!==null?'Явная сетка k × '+step+' мм от 0; min/max заданы пользователем.':'Сетка неизвестна: математический минимум'+(min!==null?' с явно заданным min.':', доступность заводских длин не подтверждена.')});
}
export function createConnectedSession(){let raw=structuredClone(connectedDefaults),result=null;
  return Object.freeze({get result(){return result;},update(next){result=null;raw=isPhysicalDTO(next)?structuredClone(next):null;},calculate(){result=null;result=calculateConnectedRoofDraft(raw);return result;}});
}
