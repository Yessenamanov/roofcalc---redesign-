// A bounded, inert JSON-tree archive. This is deliberately not a project import format.
export const RAW_FORMAT='roofcalc-raw-backup';
export const RAW_VERSION=1;
export const RAW_BASELINE_SHA256='6cbc88d336dceffe6f752676ad899562d241742e2e1689c74b3c7f407e0976ab';
export const RAW_LIMITS=Object.freeze({fileBytes:64*1024*1024,projects:200,meta:201,entryBytes:1024*1024,stringUnits:262144,depth:32,container:10000,entryNodes:20000,fileNodes:1000000});
const utf8=new TextEncoder(),hex=/^[0-9a-f]{64}$/;
export class RawBackupError extends Error{
  constructor(message,code='STOP_STRUCTURE'){super(message);this.name='RawBackupError';this.code=code;}
}
const stop=(code,path,reason)=>{throw new RawBackupError(code+' '+path+': '+reason,code);};
const byteLength=text=>utf8.encode(text).byteLength;

function encode(value,{key=false,maxDepth=RAW_LIMITS.depth,maxNodes=RAW_LIMITS.entryNodes,maxBytes=RAW_LIMITS.entryBytes}={}){
  const seen=new Set();let nodes=0,bytes=0;
  function piece(text){bytes+=byteLength(text);if(bytes>maxBytes)stop('STOP_LIMIT','$','byte length');return text;}
  function string(s,path){if(s.length>RAW_LIMITS.stringUnits)stop('STOP_LIMIT',path,'string length');return piece(JSON.stringify(s));}
  function visit(v,depth,path,isKey){
    if(++nodes>maxNodes||depth>maxDepth)stop('STOP_LIMIT',path,'node count or depth');
    if(typeof v==='string')return string(v,path);
    if(typeof v==='number'){if(!Number.isFinite(v)||Object.is(v,-0))stop('STOP_TYPE',path,'number');return piece(JSON.stringify(v));}
    if(!isKey&&(v===null||typeof v==='boolean'))return piece(v===null?'null':String(v));
    if(!v||typeof v!=='object')stop('STOP_TYPE',path,'unsupported value type');
    if(seen.has(v))stop('STOP_STRUCTURE',path,'cycle or repeated reference');seen.add(v);
    const array=Array.isArray(v),proto=Object.getPrototypeOf(v);
    if(proto!==(array?Array.prototype:Object.prototype)||isKey&&!array)stop('STOP_TYPE',path,'unsupported object type');
    const keys=Reflect.ownKeys(v);
    if(array){
      const length=Object.getOwnPropertyDescriptor(v,'length');
      if(!length||length.get||length.set||!Number.isSafeInteger(length.value))stop('STOP_STRUCTURE',path,'array length');
      if(length.value>RAW_LIMITS.container)stop('STOP_LIMIT',path,'array size');
      if(keys.length!==length.value+1)stop('STOP_STRUCTURE',path,'sparse array or extra property');
      piece('[]'+','.repeat(Math.max(0,length.value-1)));
      const parts=[];
      for(let i=0;i<length.value;i++){
        const d=Object.getOwnPropertyDescriptor(v,String(i));
        if(!d||!d.enumerable||!Object.hasOwn(d,'value'))stop('STOP_STRUCTURE',path+'['+i+']','array property');
        parts.push(visit(d.value,depth+1,path+'['+i+']',isKey));
      }
      return '['+parts.join(',')+']';
    }
    if(keys.length>RAW_LIMITS.container)stop('STOP_LIMIT',path,'object size');
    for(const k of keys){const d=Object.getOwnPropertyDescriptor(v,k);if(typeof k!=='string'||!d.enumerable||!Object.hasOwn(d,'value'))stop('STOP_STRUCTURE',path,'non-data property');}
    const parts=[];
    piece('{}'+':'.repeat(keys.length)+','.repeat(Math.max(0,keys.length-1)));
    for(const k of keys.sort())parts.push(string(k,path)+':'+visit(Object.getOwnPropertyDescriptor(v,k).value,depth+1,path+'.'+JSON.stringify(k),false));
    return '{'+parts.join(',')+'}';
  }
  return {text:visit(value,0,'$',key),nodes};
}
export function encodeRawValue(value,options){return encode(value,options).text;}
export function encodeRawEntry(entry,{budget}={}){
  exact(entry,['key','value'],'entry');
  const key=encode(entry.key,{key:true}),value=encode(entry.value),nodes=key.nodes+value.nodes+1;
  if(nodes>RAW_LIMITS.entryNodes)stop('STOP_LIMIT','entry','node count');
  const text='{"key":'+key.text+',"value":'+value.text+'}',bytes=byteLength(text);
  if(bytes>RAW_LIMITS.entryBytes)stop('STOP_LIMIT','entry','byte length');
  if(budget){budget.nodes=(budget.nodes??0)+nodes;budget.bytes=(budget.bytes??0)+bytes;if(budget.nodes>RAW_LIMITS.fileNodes||budget.bytes>RAW_LIMITS.fileBytes)stop('STOP_LIMIT','snapshot','total size');}
  return text;
}
function exact(value,names,path){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)stop('STOP_STRUCTURE',path,'expected plain object');
  const keys=Reflect.ownKeys(value);
  if(keys.length!==names.length||names.some(k=>!Object.hasOwn(value,k)))stop('STOP_STRUCTURE',path,'unexpected fields');
  for(const k of keys){const d=Object.getOwnPropertyDescriptor(value,k);if(typeof k!=='string'||!d.enumerable||!Object.hasOwn(d,'value'))stop('STOP_STRUCTURE',path,'non-data property');}
}
const copy=value=>JSON.parse(encodeRawValue(value,{maxDepth:RAW_LIMITS.depth+12,maxNodes:RAW_LIMITS.fileNodes,maxBytes:RAW_LIMITS.fileBytes}));
const own=(value,key)=>value&&typeof value==='object'&&Object.hasOwn(value,key);
function diagnostic(value,key){return own(value,key)?{present:true,value:copy(value[key])}:{present:false};}
function compareKeys(a,b){
  const rank=v=>typeof v==='number'?0:typeof v==='string'?1:2,ar=rank(a),br=rank(b);
  if(ar!==br)return ar-br;
  if(ar<2)return a===b?0:a<b?-1:1;
  for(let i=0;i<Math.min(a.length,b.length);i++){const cmp=compareKeys(a[i],b[i]);if(cmp)return cmp;}
  return a.length-b.length;
}
async function sha(bytes){
  if(!globalThis.crypto?.subtle)stop('STOP_INCOMPLETE','crypto','SHA-256 unavailable');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
}
function checkSource(source){
  exact(source,['dbName','dbVersion','stores'],'source');
  if(typeof source.dbName!=='string'||!source.dbName||source.dbVersion!==1||!Array.isArray(source.stores)||source.stores.length!==2)stop('STOP_STRUCTURE','source','unknown database');
  for(const name of ['projects','meta']){
    const desc=source.stores.find(s=>s?.name===name);exact(desc,['name','keyPath','autoIncrement','indexes'],'store');
    if(desc.keyPath!==(name==='projects'?'id':'key')||desc.autoIncrement!==false||!Array.isArray(desc.indexes)||desc.indexes.length)stop('STOP_STRUCTURE','source','unknown schema');
  }
}
function checkTimes(times){
  exact(times,['requestedAt','startedAt','completedAt'],'times');
  for(const key of Object.keys(times))if(typeof times[key]!=='string'||!Number.isFinite(Date.parse(times[key]))||new Date(times[key]).toISOString()!==times[key])stop('STOP_STRUCTURE','times','invalid timestamp');
  if(times.requestedAt>times.startedAt||times.startedAt>times.completedAt)stop('STOP_STRUCTURE','times','timestamp order');
}
function metadata(input={}){
  // These labels describe the reader evidence. UNKNOWN never becomes source identity proof.
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.getPrototypeOf(input)!==Object.prototype)stop('STOP_STRUCTURE','metadata','expected evidence object');
  const result={origin:'UNKNOWN',profileRef:'UNKNOWN',evidenceKind:'UNKNOWN',readerBuild:'UNKNOWN',readerHash:'UNKNOWN',serviceWorker:'UNKNOWN',baselineSha256:RAW_BASELINE_SHA256};
  for(const key of Object.keys(input)){if(!Object.hasOwn(result,key))stop('STOP_STRUCTURE','metadata','unexpected field');result[key]=input[key];}
  for(const key of Object.keys(result))if(typeof result[key]!=='string'||!result[key])stop('STOP_STRUCTURE','metadata','expected nonempty evidence label');
  if(result.baselineSha256!==RAW_BASELINE_SHA256||result.readerHash!=='UNKNOWN'&&!hex.test(result.readerHash))stop('STOP_STRUCTURE','metadata','reader or baseline hash');
  return result;
}
async function buildEnvelope(snapshot,options){
  exact(snapshot,['source','times','projects','meta'],'snapshot');checkSource(snapshot.source);checkTimes(snapshot.times);
  const budget={nodes:0,bytes:0},rows={projects:[],meta:[]},entries={projects:[],meta:[]};
  for(const store of ['projects','meta']){
    const list=snapshot[store];if(!Array.isArray(list)||list.length>RAW_LIMITS[store])stop('STOP_LIMIT',store,'record count');
    for(let ordinal=0;ordinal<list.length;ordinal++){
      const entry=list[ordinal],text=encodeRawEntry(entry,{budget});
      if(ordinal&&compareKeys(list[ordinal-1].key,entry.key)>=0)stop('STOP_STRUCTURE',store,'duplicate or unordered typed key');
      const keyText=encodeRawValue(entry.key,{key:true}),valueText=encodeRawValue(entry.value);
      rows[store].push(JSON.parse(text));
      entries[store].push({ordinal,key:JSON.parse(keyText),byteLength:byteLength(text),sha256:await sha(utf8.encode(text)),keySha256:await sha(utf8.encode(keyText)),valueSha256:await sha(utf8.encode(valueText)),diagnostics:{id:diagnostic(entry.value,'id'),schemaVersion:diagnostic(entry.value,'schemaVersion'),revision:diagnostic(entry.value,'revision'),supplyMode:diagnostic(entry.value?.data?.fields,'supply-mode'),survey:diagnostic(entry.value?.data,'survey')}});
    }
  }
  const draftInput=options.draft??{state:'NONE'};let draft;
  if(draftInput.state==='NONE'){exact(draftInput,['state'],'draft');draft={state:'NONE'};}
  else if(draftInput.state==='CLEAN_MATCH'){
    exact(draftInput,['state','key','revision','localStamp'],'draft');
    if(!Number.isSafeInteger(draftInput.localStamp)||draftInput.localStamp<0)stop('STOP_STRUCTURE','draft','local stamp');
    const entry=rows.projects.find(row=>compareKeys(row.key,draftInput.key)===0);
    if(!entry||!own(entry.value,'revision')||!Object.is(entry.value.revision,draftInput.revision))stop('STOP_CAS','draft','active row mismatch');
    draft={state:'CLEAN_MATCH',key:copy(draftInput.key),revision:copy(draftInput.revision),localStamp:draftInput.localStamp,sha256:await sha(utf8.encode(encodeRawValue(entry.value)))};
  }else stop('STOP_STRUCTURE','draft','unknown state');
  const manifest={source:{...copy(snapshot.source),...metadata(options.source)},times:copy(snapshot.times),counts:{projects:rows.projects.length,meta:rows.meta.length},entries,payloadSha256:await sha(utf8.encode(encodeRawValue(rows,{maxDepth:RAW_LIMITS.depth+4,maxNodes:RAW_LIMITS.fileNodes,maxBytes:RAW_LIMITS.fileBytes})))};
  return {format:RAW_FORMAT,version:RAW_VERSION,manifest,snapshot:rows,draft};
}
export async function serializeRawBackup(snapshot,options={}){
  // Traverse all caller-owned objects synchronously before the first hash await.
  const frozen=copy(snapshot),safeOptions=copy(options);
  const envelope=await buildEnvelope(frozen,safeOptions),text=encodeRawValue(envelope,{maxDepth:RAW_LIMITS.depth+12,maxNodes:RAW_LIMITS.fileNodes,maxBytes:RAW_LIMITS.fileBytes}),bytes=utf8.encode(text);
  if(bytes.byteLength>RAW_LIMITS.fileBytes)stop('STOP_LIMIT','file','byte length');
  return {text,bytes,sha256:await sha(bytes),envelope,snapshot:frozen};
}

// Bound lexical nesting, strings and token count before JSON.parse allocates a tree.
function preScan(text){
  let depth=0,tokens=0;
  for(let i=0;i<text.length;i++){
    const c=text[i];if(/\s/.test(c))continue;
    if(++tokens>RAW_LIMITS.fileNodes*4)stop('STOP_LIMIT','file','token count');
    if(c==='"'){
      let units=0,closed=false;
      while(++i<text.length){const char=text[i];if(char==='"'){closed=true;break;}if(char==='\\'){if(text[++i]==='u')i+=4;}if(++units>RAW_LIMITS.stringUnits)stop('STOP_LIMIT','file','string length');}
      if(!closed)stop('STOP_STRUCTURE','file','unterminated string');
    }else if(c==='{'||c==='['){if(++depth>RAW_LIMITS.depth+12)stop('STOP_LIMIT','file','depth');}
    else if(c==='}'||c===']'){if(--depth<0)stop('STOP_STRUCTURE','file','unbalanced structure');}
    else if(c!==','&&c!==':'){while(i+1<text.length&&!/[\s,\]}:]/.test(text[i+1]))i++;}
  }
  if(depth)stop('STOP_STRUCTURE','file','unbalanced structure');
}
function inputBytes(input){
  if(typeof input==='string')return utf8.encode(input);
  if(input instanceof Uint8Array)return input;
  if(input instanceof ArrayBuffer)return new Uint8Array(input);
  stop('STOP_FILE','file','expected UTF-8 bytes');
}
function equalBytes(a,b){return a.byteLength===b.byteLength&&a.every((v,i)=>v===b[i]);}
export async function parseRawBackup(input){
  const bytes=inputBytes(input);if(!bytes.byteLength||bytes.byteLength>RAW_LIMITS.fileBytes)stop('STOP_LIMIT','file','byte length');
  let text;try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}catch{stop('STOP_STRUCTURE','file','invalid UTF-8');}
  preScan(text);let envelope;try{envelope=JSON.parse(text);}catch{stop('STOP_STRUCTURE','file','invalid JSON');}
  exact(envelope,['format','version','manifest','snapshot','draft'],'file');
  if(envelope.format!==RAW_FORMAT||envelope.version!==RAW_VERSION)stop('STOP_STRUCTURE','file','unknown format or version');
  const canonical=utf8.encode(encodeRawValue(envelope,{maxDepth:RAW_LIMITS.depth+12,maxNodes:RAW_LIMITS.fileNodes,maxBytes:RAW_LIMITS.fileBytes}));
  if(!equalBytes(canonical,bytes))stop('STOP_STRUCTURE','file','noncanonical or duplicate JSON keys');
  exact(envelope.manifest,['source','times','counts','entries','payloadSha256'],'manifest');
  exact(envelope.snapshot,['projects','meta'],'snapshot');
  const source=envelope.manifest.source;exact(source,['dbName','dbVersion','stores','origin','profileRef','evidenceKind','readerBuild','readerHash','serviceWorker','baselineSha256'],'manifest.source');
  const metadataInput={};for(const k of ['origin','profileRef','evidenceKind','readerBuild','readerHash','serviceWorker','baselineSha256'])metadataInput[k]=source[k];
  let draft=envelope.draft;
  if(draft?.state==='CLEAN_MATCH'){
    exact(draft,['state','key','revision','localStamp','sha256'],'draft');
    draft={state:draft.state,key:draft.key,revision:draft.revision,localStamp:draft.localStamp};
  }
  const expected=await buildEnvelope({source:{dbName:source.dbName,dbVersion:source.dbVersion,stores:source.stores},times:envelope.manifest.times,...envelope.snapshot},{source:metadataInput,draft});
  if(encodeRawValue(expected,{maxDepth:RAW_LIMITS.depth+12,maxNodes:RAW_LIMITS.fileNodes,maxBytes:RAW_LIMITS.fileBytes})!==text)stop('STOP_INCOMPLETE','manifest','hash, count, diagnostics or draft mismatch');
  return envelope;
}
export async function verifyRawReadback(input,expected){
  const bytes=inputBytes(input);
  if(!expected?.bytes||typeof expected.sha256!=='string'||bytes.byteLength!==expected.bytes.byteLength)stop('STOP_FILE','readback','file size differs or operation expired');
  const digest=await sha(bytes);
  if(digest!==expected.sha256||!equalBytes(bytes,expected.bytes))stop('STOP_FILE','readback','file hash differs');
  const envelope=await parseRawBackup(bytes);
  const held={projects:expected.snapshot.projects,meta:expected.snapshot.meta};
  if(encodeRawValue(envelope.snapshot,{maxDepth:RAW_LIMITS.depth+4,maxNodes:RAW_LIMITS.fileNodes,maxBytes:RAW_LIMITS.fileBytes})!==encodeRawValue(held,{maxDepth:RAW_LIMITS.depth+4,maxNodes:RAW_LIMITS.fileNodes,maxBytes:RAW_LIMITS.fileBytes}))stop('STOP_INCOMPLETE','readback','source fields differ');
  // A matching file proves this snapshot, never ownership of the browser profile.
  return {status:'RAW_BACKUP_VERIFIED_AT_SNAPSHOT',sourceIdentityStatus:'STOP_SOURCE_IDENTITY',sha256:digest,byteLength:bytes.byteLength,envelope};
}
