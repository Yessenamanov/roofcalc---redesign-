// Read-only regression replay. Run from Stage18D unzipped runtime ROOT:
//    node --input-type=module -e "import('./prototype/connected-roof-draft.mjs').then(async ({calculateConnectedRoofDraft,connectedDefaults}) => { const r=calculateConnectedRoofDraft({...structuredClone(connectedDefaults),template:'S20',params:{L:'12000',W:'8000',r:'4000',h:'3000',c:'3000'},stepMm:'10'}); console.log(JSON.stringify({counts:r.faces.map(x=>x.count),selectedMm:r.schedule.reduce((s,x)=>s+x.lengthMm,0),area:r.metrics.coverAreaMm2,edges:r.edges.map(x=>x.kind),status:r.status,orderExportAllowed:r.orderExportAllowed})); })" 
// Expected: counts 11/8/11, selectedRunningLengthMm 120550, cover 121970562.74847715,
// edges EXTERIOR=5, RIDGE=1, HIP=2, DRAFT, orderExportAllowed=false.
// This script is documentation, not modifying the baseline or creating an S20 stock result.
