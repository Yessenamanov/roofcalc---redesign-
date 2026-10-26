import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {runtimeFiles} from '../scripts/prepare-static.mjs';

// Fixed allowlist: this server cannot expose project documents or arbitrary paths.
const files=new Map([
  ...['project-data','project-store','project-form','project-library','survey-draft','survey-ui'].map(name=>['/prototype/'+name+'.mjs',[new URL('./'+name+'.mjs',import.meta.url),'text/javascript; charset=utf-8']]),
  ['/prototype/roofing-language.mjs',[new URL('./roofing-language.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ...['required-cover.mjs','cover-layout.mjs','cover-ui.mjs','cover-print.mjs','workspace-ui.mjs'].map(name=>['/prototype/'+name,[new URL('./'+name,import.meta.url),'text/javascript; charset=utf-8']]),
  ['/',[new URL('./physical-sheet-sim.html',import.meta.url),'text/html; charset=utf-8']],
  ['/prototype/gable-preview.html',[new URL('./gable-preview.html',import.meta.url),'text/html; charset=utf-8']],
  ['/poc/gable-preview.mjs',[new URL('../poc/gable-preview.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/prototype/multi-slope-preview.html',[new URL('./multi-slope-preview.html',import.meta.url),'text/html; charset=utf-8']],
  ['/poc/multi-slope-preview.mjs',[new URL('../poc/multi-slope-preview.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/prototype/physical-sheet-sim.html',[new URL('./physical-sheet-sim.html',import.meta.url),'text/html; charset=utf-8']],
  ['/prototype/physical-sheet-adapter.mjs',[new URL('./physical-sheet-adapter.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/prototype/trapezoid-draft.mjs',[new URL('./trapezoid-draft.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ...['standard-sheet-draft','standard-sheet-ui','trapezoid-stock-draft','trapezoid-stock-ui','connected-stock-draft','connected-stock-ui'].map(name=>['/prototype/'+name+'.mjs',[new URL('./'+name+'.mjs',import.meta.url),'text/javascript; charset=utf-8']]),
  ...['source-allocation-draft','source-allocation-ui'].map(name=>['/prototype/'+name+'.mjs',[new URL('./'+name+'.mjs',import.meta.url),'text/javascript; charset=utf-8']]),
  ['/prototype/metal-tile-draft.mjs',[new URL('./metal-tile-draft.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/prototype/metal-tile-rules.mjs',[new URL('./metal-tile-rules.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/prototype/metal-tile-ui.mjs',[new URL('./metal-tile-ui.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/prototype/connected-roof-draft.mjs',[new URL('./connected-roof-draft.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/prototype/rectangular-draft.mjs',[new URL('./rectangular-draft.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/poc/physical-sheet-sim.mjs',[new URL('../poc/physical-sheet-sim.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/poc/physical-sheet-validator.mjs',[new URL('../poc/physical-sheet-validator.mjs',import.meta.url),'text/javascript; charset=utf-8']],
  ['/poc/geometry.mjs',[new URL('../poc/geometry.mjs',import.meta.url),'text/javascript; charset=utf-8']]
]);
// The preview stays available at /. The prepared portable PWA is isolated at /app/.
const staticTypes=path=>path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.webmanifest')?'application/manifest+json':path.endsWith('.png')?'image/png':'text/javascript; charset=utf-8';
for(const path of [...runtimeFiles,'index.html','sw.js','manifest.webmanifest','icons/roof-192.png','icons/roof-512.png']) {
  files.set('/app/'+path,[new URL('../dist/'+path,import.meta.url),staticTypes(path)]);
}
files.set('/app/',files.get('/app/index.html'));
export function createPreviewServer() {
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',req.url.startsWith('/app/')
      ? "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
      : "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
    const port=server.address()?.port;
    if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host)) {res.writeHead(403);res.end('Local host only');return;}
    if(!['GET','HEAD'].includes(req.method)) {res.writeHead(405,{Allow:'GET, HEAD'});res.end('Read only');return;}
    if(req.url==='/app') {res.writeHead(308,{Location:'/app/'});res.end();return;}
    const entry=files.get(req.url);
    if(!entry) {res.writeHead(404);res.end('Not found');return;}
    try {
      const body=await readFile(entry[0]);
      res.writeHead(200,{'Content-Type':entry[1],'Content-Length':body.length});
      res.end(req.method==='HEAD'?undefined:body);
    } catch {res.writeHead(500);res.end('Preview file unavailable');}
  });
  return server;
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const port=process.argv[2]===undefined?4174:Number(process.argv[2]);
  if(!Number.isInteger(port)||port<1024||port>65535) {console.error('Port must be an integer in 1024..65535');process.exitCode=1;}
  else {
    const server=createPreviewServer();
    server.on('error',error=>{console.error('Preview server:',error.code);process.exitCode=1;});
    server.listen(port,'127.0.0.1',()=>console.log(`TEST_ONLY / НЕ ДЛЯ ЗАКАЗА: http://127.0.0.1:${port}/`));
  }
}
