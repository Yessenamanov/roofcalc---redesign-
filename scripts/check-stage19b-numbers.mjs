import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {calculateCoverLayout,rowDefaults} from '../verification/stage19b/packaged/prototype/cover-layout.mjs';
import {boundaryFromEave} from '../verification/stage19b/packaged/prototype/required-cover.mjs';
import {buildMetalPhysical} from '../verification/stage19b/packaged/prototype/metal-physical-draft.mjs';
import assert from 'node:assert/strict';
const root='verification/stage19b',cases=JSON.parse(await readFile(root+'/design/Stage19B_Main_DesignKit/oracle/metal_cases_19b.json','utf8')),results=[];
for(const c of cases){const s=calculateCoverLayout({roof:c.roof,material:'METAL_TILE',metalProfile:c.metalProfile,boundary:boundaryFromEave(c.roof,'0','0'),rows:{...rowDefaults,mode:'WHOLE'}});assert.deepEqual(s.metrics,c.metrics);for(const expected of c.rows){const actual=s.schedule.find(r=>r.id===expected.id);assert.deepEqual(actual.cut_contour,expected.polygon);assert.deepEqual(actual.moduleLinesMm,expected.moduleLinesMm);assert.equal(actual.lengthMm,expected.lengthMm);}
 results.push({...c,metrics:s.metrics,rows:s.schedule.map(r=>({id:r.id,faceId:r.faceId,lengthMm:r.lengthMm,requiredLengthMm:r.requiredLengthMm,origin:r.origin,polygon:r.cut_contour,moduleLinesMm:r.moduleLinesMm,retainedAreaMm2:r.retainedAreaMm2,lapAreaMm2:r.lapAreaMm2,part:r.part,parts:r.parts,conditionalLength:r.conditionalLength}))});
 if(c.family==='S20'&&c.key==='M1'){await writeFile(root+'/S20-M1-snapshot.json',JSON.stringify(s,null,2));await writeFile(root+'/S20-M1-physical.json',JSON.stringify(buildMetalPhysical(s),null,2));}
 console.log(c.family,c.key,'PASS',s.schedule.length,s.metrics.grossAreaMm2/1e6);
}
await mkdir(root+'/runtime-oracle/oracle',{recursive:true});await mkdir(root+'/runtime-oracle/source',{recursive:true});await writeFile(root+'/runtime-oracle/oracle/metal_cases_19b.json',JSON.stringify(results,null,2));await copyFile(root+'/design/Stage19B_Main_DesignKit/source/verify_independent.py',root+'/runtime-oracle/source/verify_independent.py');
await writeFile(root+'/numbers.json',JSON.stringify(results.map(c=>({family:c.family,key:c.key,faces:c.faces,metrics:c.metrics})),null,2));
