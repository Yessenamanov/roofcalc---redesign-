import assert from 'node:assert/strict';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareStatic} from './prepare-static.mjs';
import * as data from '../prototype/project-data.mjs';
const out=resolve('verification/stage18a'),hash=b=>createHash('sha256').update(b).digest('hex'),read=path=>readFile(resolve(path));
const baseline=JSON.parse(await read(resolve(out,'baseline-sha256.json'))),allowed=new Set(['PROJECT_CONTEXT.md','prototype/physical-sheet-sim.html','prototype/standard-sheet-ui.mjs','prototype/serve-preview.mjs','scripts/prepare-static.mjs']);
const protectedFiles=[];for(const [path,sha]of Object.entries(baseline))if(!allowed.has(path)){assert.equal(hash(await read(path)),sha,path);protectedFiles.push({path,sha256:sha});}
const kit=resolve(out,'kit/Stage18_Main_DesignKit'),manifest=JSON.parse(await read(resolve(kit,'MANIFEST.sha256.json')));for(const file of manifest.files){const b=await read(resolve(kit,file.path));assert.equal(hash(b),file.sha256,file.path);assert.equal(b.length,file.bytes);}
const app=resolve(out,'app'),sw=(await read(resolve(app,'sw.js'))).toString('utf8'),build=JSON.parse(sw.match(/const BUILD = (\{.*\});/)[1]);
for(const resource of build.resources)assert.equal(hash(await read(resolve(app,resource.path))),resource.sha256,resource.path);
const rebuild=await prepareStatic(resolve(out,'rebuild'));assert.equal(rebuild.version,build.version);for(const file of rebuild.files)assert.deepEqual(await read(resolve(app,file.path)),await read(resolve(rebuild.out,file.path)),file.path);
async function files(dir,prefix=''){const list=[];for(const item of await readdir(dir,{withFileTypes:true})){const path=prefix+item.name;if(item.isDirectory())list.push(...await files(resolve(dir,item.name),path+'/'));else list.push(path);}return list;}
const accepted=resolve(out,'accepted'),before=await files(accepted),after=await files(app),changed=[],added=[];
for(const path of before){assert.ok(after.includes(path));if(hash(await read(resolve(accepted,path)))!==hash(await read(resolve(app,path))))changed.push(path);}
for(const path of after)if(!before.includes(path))added.push(path);
assert.deepEqual(changed.sort(),['index.html','prototype/standard-sheet-ui.mjs','sw.js']);assert.deepEqual(added.sort(),['prototype/connected-stock-draft.mjs','prototype/connected-stock-ui.mjs']);
const fixtures=JSON.parse(await read('verification/compatibility-2026-10-25/fixtures.json')),old=await import(pathToFileURL(resolve('verification/compatibility-2026-10-25/stage13/prototype/project-data.mjs')));
assert.deepEqual(data.parseProjectArchive(data.serializeProjectArchive(fixtures)),fixtures);
const downgrade=[];for(const fixture of fixtures){data.validateProject(fixture);if(fixture.data.fields['supply-mode']||fixture.data.survey?.version===2){assert.throws(()=>old.validateProject(fixture));downgrade.push({id:fixture.id,status:'SAFE_STOP'});}else old.validateProject(fixture);}
await writeFile(resolve(out,'protected-sha256.json'),JSON.stringify(protectedFiles,null,2));
const report={status:'PASS',build:build.version,protectedFilesUnchanged:protectedFiles.length,kitManifestFiles:manifest.files.length,serviceWorkerHashes:build.resources.length,byteExactRebuild:rebuild.files.length,runtimeDelta:{changed,added,deleted:[]},jsonRoundTrip:fixtures.length,downgrade};
await writeFile(resolve(out,'integrity.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
