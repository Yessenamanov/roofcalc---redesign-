// Source preview module allowlist is checked independently of the portable build.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {createPreviewServer} from '../prototype/serve-preview.mjs';
const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port,seen=new Set();
async function check(path){if(seen.has(path))return;seen.add(path);const r=await fetch(base+path);assert.equal(r.status,200,path);const text=await r.text();for(const m of text.matchAll(/(?:from\s*|import\s*)['"]([^'"]+\.mjs)['"]/g)){const url=new URL(m[1],base+path);assert.equal(url.origin,base);await check(url.pathname);}}
try{await check('/');for(const path of ['/PROJECT_CONTEXT.md','/prototype/project-store.test.mjs','/.env','/../PROJECT_CONTEXT.md'])assert.equal((await fetch(base+path)).status,404);assert.equal((await fetch(base+'/',{method:'POST'})).status,405);await writeFile('verification/stage17/preview.json',JSON.stringify({status:'PASS',modules:[...seen],readOnly:true,privateFilesDenied:true},null,2));console.log('Source preview PASS: '+seen.size+' modules / read-only allowlist');}finally{await new Promise(r=>server.close(r));}
