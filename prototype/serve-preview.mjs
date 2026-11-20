import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import {runtimeFiles} from '../scripts/prepare-static.mjs';

// Share the app's module allowlist, keeping the PWA client under /app/.
const files=new Map([
  ...runtimeFiles.filter(path=>/^(?:prototype|poc)\/[\w-]+\.mjs$/.test(path))
    .map(path=>['/'+path,[new URL('../'+path,import.meta.url),'text/javascript; charset=utf-8']]),
  ['/',[new URL('./physical-sheet-sim.html',import.meta.url),'text/html; charset=utf-8']],
  ['/prototype/gable-preview.html',[new URL('./gable-preview.html',import.meta.url),'text/html; charset=utf-8']],
  ['/prototype/multi-slope-preview.html',[new URL('./multi-slope-preview.html',import.meta.url),'text/html; charset=utf-8']],
  ['/prototype/physical-sheet-sim.html',[new URL('./physical-sheet-sim.html',import.meta.url),'text/html; charset=utf-8']]
]);
const labFiles = new Map([
  ['gable-6m.html','text/html'], ['gable-6m.mjs','text/javascript'], ['gable-6m.css','text/css'],
  ['index.html', 'text/html'], ['live.mjs', 'text/javascript'], ['live.css', 'text/css'],
  ['full-draft.mjs', 'text/javascript'], ['full-draft.css', 'text/css'],
  ...['styles', 'print', 'trusted-existing-svg', 'one-page'].map(name => ['assets/'+name+'.css', 'text/css']),
  ...['snapshot-presentation-gate', 'trusted-existing-svg'].map(name => ['assets/'+name+'.mjs', 'text/javascript']),
  ...['roof', 'shape_S19', '03_measure_s19_01', '03_measure_s19_02', '05_material_profile_01',
    's19_plan_symbols', 's19_section_symbols', 's19_width_symbols', 'print', 'back']
    .map(name => ['assets/'+name+'.svg', 'image/svg+xml'])
].map(([path, type]) => ['/lab/'+path, [new URL('../lab/'+path,import.meta.url), type+'; charset=utf-8']]));
const fullDraftPage = '/lab/';
files.set('/prototype/gable-6000-cut-plan.mjs',[new URL('./gable-6000-cut-plan.mjs',import.meta.url),'text/javascript; charset=utf-8']);
labFiles.set(fullDraftPage, files.get('/'));
for (const shape of ['S19','S20','S11','S12','S13','RECTANGLE','TRAPEZOID']) {
  for (const name of ['tile', 'plan_desktop', 'plan_mobile', 'section_desktop', 'section_mobile']) {
    const path = 'assets/measure/'+shape+'_'+name+'.svg';
    labFiles.set('/lab/'+path, [new URL('../lab/'+path, import.meta.url), 'image/svg+xml']);
  }
}
const ridgeGuide = 'assets/measure/ridge-gap.svg';
labFiles.set('/lab/'+ridgeGuide,[new URL('../lab/'+ridgeGuide,import.meta.url),'image/svg+xml; charset=utf-8']);

// The Lab mounts a different presentation around the same preview runtime.
// Keep the legacy route and the PWA build input byte-for-byte unchanged.
function renderFullDraft(html) {
  const anchors = [
    ['</head>', '<link rel="stylesheet" href="/lab/full-draft.css"></head>'],
    ['<body>', '<body class="lab-full">'],
    ['syncMode();calculate();\nworkspaceUI=', 'syncMode();\nworkspaceUI='],
    ['projectForm=createProjectForm(', `const {mountFullDraft}=await import('/lab/full-draft.mjs');
const fullDraft=mountFullDraft({getSnapshot:()=>snapshot,workspaceUI,setupConnectedParams,syncMode,invalidate,calculate,select,coverUI,surveyUI});
projectForm=createProjectForm(`],
    ['await mountProjectLibrary({form:projectForm,workspace:workspaceUI});', `const library=await mountProjectLibrary({form:fullDraft.projectBinding(projectForm),workspace:workspaceUI,lab:true});
fullDraft.watchProjects(library);`]
  ];
  for (const [anchor, replacement] of anchors) {
    if (html.split(anchor).length !== 2) throw new Error('Full DRAFT preview binding changed');
    html = html.replace(anchor, replacement);
  }
  return html;
}
// The preview stays available at /. The prepared portable PWA is isolated at /app/.
const staticTypes=path=>path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.webmanifest')?'application/manifest+json':path.endsWith('.png')?'image/png':'text/javascript; charset=utf-8';
for(const path of [...runtimeFiles,'index.html','sw.js','manifest.webmanifest','icons/roof-192.png','icons/roof-512.png']) {
  files.set('/app/'+path,[new URL('../dist/'+path,import.meta.url),staticTypes(path)]);
}
files.set('/app/',files.get('/app/index.html'));
export function createPreviewServer() {
  const server=createServer(async(req,res)=>{
    const isLab=req.url==='/lab' || req.url.startsWith('/lab/');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',req.url.startsWith('/app/')
      ? "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
      : isLab
        ? "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
        : "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
    const port=server.address()?.port;
    if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host)) {res.writeHead(403);res.end('Local host only');return;}
    if(!['GET','HEAD'].includes(req.method)) {res.writeHead(405,{Allow:'GET, HEAD'});res.end('Read only');return;}
    if(isLab&&port===4198) {res.writeHead(404);res.end('Lab requires a separate origin');return;}
    if(req.url==='/lab') {res.writeHead(308,{Location:'/lab/'});res.end();return;}
    if(req.url==='/app') {res.writeHead(308,{Location:'/app/'});res.end();return;}
    const entry=(isLab?labFiles:files).get(req.url);
    if(!entry) {res.writeHead(404);res.end('Not found');return;}
    try {
      let body=await readFile(entry[0]);
      if (req.url===fullDraftPage) {
        const html=renderFullDraft(body.toString('utf8').replace(/\r\n/g,'\n'));
        const script=html.match(/<script type="module">([\s\S]+)<\/script>/)?.[1];
        if (!script) throw new Error('Full DRAFT runtime missing');
        const hash=createHash('sha256').update(script).digest('base64');
        res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'sha256-"+hash+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
        body=Buffer.from(html);
      }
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
