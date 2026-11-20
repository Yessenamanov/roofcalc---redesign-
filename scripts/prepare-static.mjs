import {readFile,writeFile,mkdir,readdir,lstat,realpath} from 'node:fs/promises';
import {resolve,dirname,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';

const ROOT = fileURLToPath(new URL('../',import.meta.url));
export const runtimeFiles = [
  ...['geometry','gable-preview','multi-slope-preview','physical-sheet-sim','physical-sheet-validator'].map(n=>'poc/'+n+'.mjs'),
  ...['physical-sheet-adapter','rectangular-draft','trapezoid-draft','connected-roof-draft','metal-tile-draft','metal-tile-rules','metal-tile-ui','required-cover','cover-layout','cover-ui','cover-print','workspace-ui','roofing-language'].map(n=>'prototype/'+n+'.mjs'),
  ...['project-data','project-store','project-form','project-library','project-raw-backup','survey-draft','survey-ui'].map(n=>'prototype/'+n+'.mjs'),
  ...['standard-sheet-draft','standard-sheet-ui','trapezoid-stock-draft','trapezoid-stock-ui'].map(n=>'prototype/'+n+'.mjs'),
  ...['connected-stock-draft','connected-stock-ui'].map(n=>'prototype/'+n+'.mjs'),
  ...['source-allocation-draft','source-allocation-ui'].map(n=>'prototype/'+n+'.mjs'),
  ...['metal-physical-draft','metal-physical-ui'].map(n=>'prototype/'+n+'.mjs'),
  'delivery/pwa-client.mjs'
];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const utf8 = s => Buffer.from(s,'utf8');
const mime = path => path.endsWith('.mjs') ? ['text/javascript','application/javascript'] : path.endsWith('.html') ? ['text/html'] : path.endsWith('.png') ? ['image/png'] : ['application/manifest+json','application/json'];

// Native PNG encoder: reproducible app identity, no added packages or remote assets.
function crc(bytes) { let c=0xffffffff; for(const byte of bytes){c^=byte;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0; }
function chunk(name,data){const type=utf8(name),out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);type.copy(out,4);data.copy(out,8);out.writeUInt32BE(crc(Buffer.concat([type,data])),data.length+8);return out;}
function icon(size) {
  const data=Buffer.alloc((size*4+1)*size),ink=[24,87,117,255],paper=[255,255,255,255];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size;
    const roof=Math.abs(v-(.29+Math.abs(u-.5)*.72))<.032 && u>.21 && u<.79;
    const walls=(Math.abs(u-.3)<.025||Math.abs(u-.7)<.025)&&v>.47&&v<.72;
    const base=v>.69&&v<.74&&u>.28&&u<.72;
    const rib=Math.abs(u-.5)<.018&&v>.34&&v<.7;
    const color=roof||walls||base||rib?paper:ink;
    data.set(color,y*(size*4+1)+1+x*4);
  }
  const header=Buffer.alloc(13);header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(data)),chunk('IEND',Buffer.alloc(0))]);
}

export async function prepareStatic(out=resolve(ROOT,'dist')) {
  out=resolve(out);
  // Never wipe directories. Refuse existing files outside our output allowlist.
  const outputPath=relative(ROOT,out),parts=outputPath.split(sep);
  if(!outputPath||isAbsolute(outputPath)||parts.some(part=>part==='..'||part.toLowerCase()==='.git'))throw new Error('Output must be a dedicated directory inside this project');
  const root=await realpath(ROOT);
  async function checkDirectories(components){
    let dir=root;
    for(const part of components){
      dir=resolve(dir,part);
      const stat=await lstat(dir).catch(error=>{if(error.code!=='ENOENT')throw error;return null;});
      if(!stat)return;
      if(stat.isSymbolicLink()||!stat.isDirectory()||relative(dir,await realpath(dir)))throw new Error('Output directory redirects or is not a directory: '+dir);
    }
  }
  await checkDirectories(parts);
  out=resolve(root,...parts);
  const bytes=new Map();
  for(const path of runtimeFiles) bytes.set(path,await readFile(resolve(ROOT,path)));
  bytes.set('icons/roof-192.png',icon(192));bytes.set('icons/roof-512.png',icon(512));
  // Omit id deliberately: its default is the resolved start_url. A relative id
  // resolves against the origin, unlike start_url, and would merge / and /app/.
  bytes.set('manifest.webmanifest',utf8(JSON.stringify({name:'Кровельный инженер',short_name:'Кровля',description:'Предварительный расчёт кровельных листов, схемы и ведомости',lang:'ru',start_url:'./',scope:'./',display:'standalone',background_color:'#eef1f3',theme_color:'#185775',icons:[{src:'./icons/roof-192.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:'./icons/roof-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]},null,2)+'\n'));
  let html=await readFile(resolve(ROOT,'prototype/physical-sheet-sim.html'),'utf8');
  html=html.replaceAll("from '/prototype/","from './prototype/");
  html=html.replace('<link rel="icon" href="data:,">','<link rel="icon" href="./icons/roof-192.png" type="image/png"><link rel="apple-touch-icon" href="./icons/roof-192.png"><link rel="manifest" href="./manifest.webmanifest"><meta name="theme-color" content="#185775"><meta name="roof-build" content="__VERSION__">');
  html=html.replace('</head>','<style>.delivery-panel{margin:0;padding:0 26px;background:#fff;border-bottom:1px solid var(--line);font-size:12px}.delivery-panel>summary{min-height:36px;padding:8px 0;font-size:12px;color:var(--muted)}.delivery-details{max-width:75ch;padding:5px 0 12px}.delivery-details button{margin:0 8px 10px 0}.delivery-details p{margin-bottom:10px}@media(max-width:520px){.delivery-panel{padding:0 16px}}@media print{.delivery-panel{display:none!important}}</style></head>');
  html=html.replace('</body>','<script type="module" src="./delivery/pwa-client.mjs"></script></body>');
  const template=await readFile(resolve(ROOT,'delivery/service-worker.js'),'utf8');
  const hash=createHash('sha256').update(template).update(html);
  for(const [path,body]of bytes)hash.update(path).update(body);
  const version=hash.digest('hex').slice(0,24);
  bytes.set('index.html',utf8(html.replace('__VERSION__',version)));
  const resources=[...bytes].map(([path,body])=>({path,sha256:sha(body),types:mime(path)}));
  bytes.set('sw.js',utf8(template.replace('__ROOF_BUILD__',JSON.stringify({version,resources}))));
  async function list(dir,prefix=''){let result=[];for(const e of await readdir(dir,{withFileTypes:true})){if(e.isSymbolicLink())throw new Error('Output symlinks are forbidden');const p=prefix+e.name;if(e.isDirectory())result.push(...await list(resolve(dir,e.name),p+'/'));else result.push(p);}return result;}
  try { for(const path of await list(out))if(!bytes.has(path))throw new Error('Unexpected existing output file: '+path); } catch(e) { if(e.code!=='ENOENT')throw e; }
  await mkdir(out,{recursive:true});
  for(const [path,body]of bytes){
    const destination=resolve(out,path),dir=dirname(destination),components=relative(root,dir).split(sep);
    await checkDirectories(components);
    await mkdir(dir,{recursive:true});
    await checkDirectories(components);
    await writeFile(destination,body);
  }
  return {version,out,files:[...bytes].map(([path,body])=>({path,sha256:sha(body),size:body.length}))};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(await prepareStatic(process.argv[2]),null,2)); }
  catch(error){console.error(error.message);process.exitCode=1;}
}
