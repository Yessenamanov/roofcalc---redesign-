import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {calculateCoverLayout} from '../prototype/cover-layout.mjs';
import {calculateMetalTileDraft} from '../prototype/metal-tile-draft.mjs';
const snapshots=JSON.parse(await readFile(new URL('../verification/cover/snapshots.json',import.meta.url),'utf8'));
let successful=0,rejected=0,sheets=0,joints=0;
for(const [name,before]of Object.entries(snapshots)) {
  if(before.error) {
    assert.throws(()=>calculateCoverLayout(before.calculationInput),error=>error.status===before.error.status&&error.message===before.error.message,name);
    rejected++;
  } else {
    const after=calculateCoverLayout(before.calculationInput);
    assert.deepEqual(after,before,name);
    assert.equal(JSON.stringify(after),JSON.stringify(before),name+' serialized snapshot');
    successful++;sheets+=after.schedule.length;joints+=after.joints.length;
  }
}
const report={snapshots:Object.keys(snapshots).length,successful,rejected,sheets,joints,match:'deepStrictEqual including full snapshot, IDs, cuts, overlaps, gates'};
const metal=JSON.parse(await readFile(new URL('../verification/metal/snapshots.json',import.meta.url),'utf8'));
for(const [name,before]of Object.entries(metal)){
  const after=calculateMetalTileDraft(before.metalInput);assert.deepEqual(after,before,name);
  assert.equal(JSON.stringify(after),JSON.stringify(before),name+' serialized snapshot');
}
report.serializedSnapshots='JSON.stringify byte-identical (including property order)';
report.metalSnapshots=Object.keys(metal).length;
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
