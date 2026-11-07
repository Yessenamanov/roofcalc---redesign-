// Versioned user-input DTO only. Calculation results and approval flags never enter it.
export const PROJECT_SCHEMA_VERSION=2;
export const ARCHIVE_FORMAT='roofcalc-projects';
export const ARCHIVE_VERSION=1;
export const PROJECT_LIMITS=Object.freeze({archiveBytes:32*1024*1024,projectBytes:128*1024,projects:200,valueBytes:16*1024,nameLength:200});
export const MAX_ARCHIVE_BYTES=PROJECT_LIMITS.archiveBytes;
export const PROJECT_FIELD_IDS=Object.freeze([
  'shape','mode','rule','fault','width','slope1','slope2','gross-width','working-width','eave','ridge','min-length','max-length','step-length','supply-mode',
  'trap-bottom','trap-top','trap-height','trap-offset','material','family',
  ...['L','W','r','h','a','c'].map(k=>'connected-'+k),
  ...['preset','grossWidthMm','workingWidthMm','modulePitchMm','modulePhaseMm','minMm','maxMm','orderLengthStepMm','orderLengthOriginMm','lowerEndPhaseMm','upperEndPhaseMm','allowLowerTrim','allowUpperTrim','installationDirection','forbidden'].map(k=>'metal-'+k),
  ...['eave','ridge','mode','endLapMm','maxParts','metalJoint'].map(k=>'cover-'+k)
]);
const fieldIds=new Set(PROJECT_FIELD_IDS),encoder=new TextEncoder();
export class ProjectDataError extends Error{
  constructor(message,code='INVALID_DATA'){super(message);this.name='ProjectDataError';this.code=code;}
}
const fail=(message,code)=>{throw new ProjectDataError(message,code);};
function record(value,label){
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))fail(label+': ожидается объект.');
  for(const key of Reflect.ownKeys(value))if(typeof key!=='string'||['__proto__','constructor','prototype'].includes(key)||!Object.getOwnPropertyDescriptor(value,key)?.enumerable||!('value' in Object.getOwnPropertyDescriptor(value,key)))fail(label+': недопустимое поле.');
  return value;
}
function keys(value,expected,label){record(value,label);if(Object.keys(value).length!==expected.length||expected.some(k=>!Object.hasOwn(value,k)))fail(label+': неверный набор полей.');}
function rawString(value,label){if(typeof value!=='string'||encoder.encode(value).byteLength>PROJECT_LIMITS.valueBytes)fail(label+': строка слишком велика или имеет неверный тип.');return value;}
function text(value,label,max){if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value))fail(label+': неверный текст.');return value;}
function id(value){if(typeof value!=='string'||!/^[-_a-zA-Z0-9]{1,128}$/.test(value))fail('Некорректный идентификатор объекта.');return value;}
function timestamp(value){if(typeof value!=='string'||value.length!==24||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)fail('Некорректная дата объекта.');return value;}
function size(value,max,label){if(encoder.encode(JSON.stringify(value)).byteLength>max)fail(label+': превышен допустимый размер.','TOO_LARGE');}
// Survey observations stay raw, including incomplete and invalid user drafts.
// The calculation layer validates their physical meaning; storage validates shape.
function surveyDatum(value){
  keys(value,['start','end','includedEaveMm','includedRidgeMm'],'Точки обмера');
  if(!['EAVE_LINE','COVER_EDGE','UNKNOWN'].includes(value.start)||!['RIDGE_AXIS','COVER_EDGE','UNKNOWN'].includes(value.end))fail('Неизвестные точки обмера.');
  return {start:value.start,end:value.end,includedEaveMm:rawString(value.includedEaveMm,'Включённый выпуск'),includedRidgeMm:rawString(value.includedRidgeMm,'Включённый отступ')};
}
export function validateSurvey(value){
  record(value,'Обмер');
  if(![1,2].includes(value.version))fail('Версия полевого обмера не поддерживается. Исходные данные сохранены без изменений.','UNSUPPORTED_SURVEY');
  keys(value,['version','mode','trimAllowanceMm','trimEnd','trimConfirmed','faces',...(value.version===2?['trimProfileKey']:[])],'Обмер');
  if(value.version===2&&value.trimProfileKey!==null)rawString(value.trimProfileKey,'Профиль подтверждения подрезки');
  if(!['MANUAL','SURVEY'].includes(value.mode)||!['UNKNOWN','UPPER','LOWER'].includes(value.trimEnd)||typeof value.trimConfirmed!=='boolean')fail('Некорректный режим обмера или подрезки.');
  keys(value.faces,['F1','F2'],'Обмеры скатов');const faces={};
  for(const id of ['F1','F2']){
    const face=value.faces[id];keys(face,['datumMode','commonDatum','observations'],'Обмер ската');
    if(!['COMMON','INDIVIDUAL'].includes(face.datumMode))fail('Некорректный режим точек обмера.');
    keys(face.observations,['left','right','interior'],'Измерения ската');const observations={};
    for(const side of ['left','right','interior']){
      const observation=face.observations[side];keys(observation,side==='interior'?['lengthMm','positionMm','datum']:['lengthMm','datum'],'Измерение');
      observations[side]={lengthMm:rawString(observation.lengthMm,'Измеренная длина'),...(side==='interior'?{positionMm:rawString(observation.positionMm,'Положение замера')}:{}),datum:surveyDatum(observation.datum)};
    }
    faces[id]={datumMode:face.datumMode,commonDatum:surveyDatum(face.commonDatum),observations};
  }
  return {version:value.version,mode:value.mode,trimAllowanceMm:rawString(value.trimAllowanceMm,'Запас на подрезку'),trimEnd:value.trimEnd,trimConfirmed:value.trimConfirmed,faces,...(value.version===2?{trimProfileKey:value.trimProfileKey}:{})};
}
export const projectSchemaVersion=data=>Object.hasOwn(data,'survey')?2:1;
export function validateProjectData(value){
  record(value,'Данные объекта');const hasSurvey=Object.hasOwn(value,'survey');
  keys(value,hasSurvey?['fields','cover','sheetState','survey']:['fields','cover','sheetState'],'Данные объекта');record(value.fields,'Поля');
  for(const key of ['shape','mode','material','family'])if(!Object.hasOwn(value.fields,key))fail('Не сохранено поле '+key+'.');
  const fields={};for(const [key,v]of Object.entries(value.fields)){if(!fieldIds.has(key))fail('Недопустимое поле '+key+'.');fields[key]=rawString(v,key);}
  keys(value.cover,['expanded','values'],'Настройки скатов');if(typeof value.cover.expanded!=='boolean')fail('Неверное состояние настроек скатов.');record(value.cover.values,'Скаты');
  const values={};for(const [face,v]of Object.entries(value.cover.values)){if(!/^F[1-4]$/.test(face))fail('Неизвестный скат '+face+'.');keys(v,['eaveMm','ridgeMm'],'Скат '+face);values[face]={eaveMm:rawString(v.eaveMm,'Выпуск'),ridgeMm:rawString(v.ridgeMm,'Отступ')};}
  let sheetState=null;if(value.sheetState!==null){keys(value.sheetState,['shape','mode'],'Режим листов');sheetState={shape:rawString(value.sheetState.shape,'Форма'),mode:rawString(value.sheetState.mode,'Режим')};}
  const result={fields,cover:{expanded:value.cover.expanded,values},sheetState,...(hasSurvey?{survey:validateSurvey(value.survey)}:{})};size(result,PROJECT_LIMITS.projectBytes,'Объект');return result;
}
export function validateProject(value){
  record(value,'Объект');if(![1,2].includes(value.schemaVersion))fail('Эта версия приложения не поддерживает схему объекта. Исходные данные сохранены без изменений.','UNSUPPORTED_SCHEMA');
  keys(value,['id','name','createdAt','updatedAt','schemaVersion','revision','data'],'Объект');
  if(!Number.isSafeInteger(value.revision)||value.revision<1)fail('Некорректная ревизия объекта.');
  const data=validateProjectData(value.data);
  if(value.schemaVersion!==projectSchemaVersion(data))fail('Схема объекта не соответствует сохранённым исходным данным.','UNSUPPORTED_SCHEMA');
  const result={id:id(value.id),name:text(value.name,'Название',PROJECT_LIMITS.nameLength),createdAt:timestamp(value.createdAt),updatedAt:timestamp(value.updatedAt),schemaVersion:value.schemaVersion,revision:value.revision,data};
  if(result.updatedAt<result.createdAt)fail('Дата изменения раньше даты создания.');size(result,PROJECT_LIMITS.projectBytes,'Объект');return result;
}
export function createProjectId(){
  if(!globalThis.crypto?.randomUUID)fail('Браузер не поддерживает безопасное создание идентификаторов.','UNAVAILABLE');
  return globalThis.crypto.randomUUID();
}
export function makeProject({name,data,id:projectId=createProjectId(),now=new Date().toISOString()}){
  return validateProject({id:projectId,name,createdAt:now,updatedAt:now,schemaVersion:projectSchemaVersion(data),revision:1,data});
}
export function validateProjectArchive(value){
  keys(value,['format','version','projects'],'Файл резервной копии');
  if(value.format!==ARCHIVE_FORMAT)fail('Это не файл объектов калькулятора.');
  if(value.version!==ARCHIVE_VERSION)fail('Версия резервной копии не поддерживается.','UNSUPPORTED_ARCHIVE');
  if(!Array.isArray(value.projects)||value.projects.length>PROJECT_LIMITS.projects)fail('В архиве должно быть не более '+PROJECT_LIMITS.projects+' объектов.','TOO_LARGE');
  const projects=value.projects.map(validateProject),ids=new Set();for(const project of projects){if(ids.has(project.id))fail('В архиве повторяется идентификатор объекта.');ids.add(project.id);}
  size(value,PROJECT_LIMITS.archiveBytes,'Архив');return projects;
}
export function parseProjectArchive(source){
  if(typeof source!=='string')fail('Ожидается текст JSON.');if(encoder.encode(source).byteLength>PROJECT_LIMITS.archiveBytes)fail('Файл больше 32 МБ.','TOO_LARGE');
  let parsed;try{parsed=JSON.parse(source);}catch{fail('Повреждённый JSON: файл не удалось прочитать.','INVALID_JSON');}
  return validateProjectArchive(parsed);
}
export function serializeProjectArchive(projects){
  const archive={format:ARCHIVE_FORMAT,version:ARCHIVE_VERSION,projects};validateProjectArchive(archive);const source=JSON.stringify(archive,null,2);
  if(encoder.encode(source).byteLength>PROJECT_LIMITS.archiveBytes)fail('Архив больше 32 МБ. Экспортируйте объекты отдельными файлами.','TOO_LARGE');return source;
}
