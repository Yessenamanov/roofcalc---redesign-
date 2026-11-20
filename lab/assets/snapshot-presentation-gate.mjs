/**
 * RoofCalc Lab: view-only guard for a frozen calculation result.
 * This module changes neither the original snapshot nor persistence.
 * Runtime integration MUST call invalidate() on every meaningful input edit,
 * failed calculation, project switch, conflict, and fresh snapshot replacement.
 */
export class StalePresentationError extends Error {}
const fail=(message)=>{throw new StalePresentationError(message);};
const validId=x=>typeof x==='string'&&/^[\p{L}\p{N}_:.\-]{1,100}$/u.test(x);
let counter=0;const IDs=new WeakMap();
export function presentationTicket(snapshot){
 if(!snapshot||typeof snapshot!=='object')fail('No frozen snapshot');
 if(!IDs.has(snapshot))IDs.set(snapshot,`ui-snapshot-${++counter}`);
 return IDs.get(snapshot);
}
export function createPresentationGate({getSnapshot,snapshot,rows}){
 if(typeof getSnapshot!=='function')fail('Missing current-snapshot accessor');
 if(!snapshot||typeof snapshot!=='object'||getSnapshot()!==snapshot)fail('Snapshot not current at mount');
 if(!Object.isFrozen(snapshot))fail('Mutable snapshot cannot anchor a safe presentation');
 if(Array.isArray(snapshot.schedule)&&!Object.isFrozen(snapshot.schedule))fail('Mutable schedule cannot anchor a safe presentation');
 if(!Array.isArray(rows)||rows.length===0)fail('Sheet roster missing');
 const ids=rows.map(r=>r?.sheetID??r?.id);
 if(ids.some(x=>!validId(x))||new Set(ids).size!==ids.length)fail('Invalid or duplicate sheet IDs');
 const registry=new Set(ids),ticket=presentationTicket(snapshot);
 let invalidated=false;
 function isCurrent(){return !invalidated&&getSnapshot()===snapshot;}
 function assertCurrent(){if(!isCurrent())fail('Stale view — no drawing, selection or printing');return snapshot;}
 return Object.freeze({ticket,ids:Object.freeze([...ids]),isCurrent,assertCurrent,
  assertSheet(selectedId){assertCurrent();if(!registry.has(selectedId))fail('Selected sheet not in current snapshot');return selectedId;},
  assertScene(scene){assertCurrent();if(!scene||scene.snapshotId!==ticket)fail('Scene belongs to another snapshot');
   if(scene.selectedSheetId!=null){assertCurrent();if(!registry.has(scene.selectedSheetId))fail('Selected sheet not in current snapshot');}
   for(const polygon of scene.polygons??[])if(polygon.sheetId!=null&&!registry.has(polygon.sheetId))fail('Foreign sheet ID in scene');
   return scene;},
  invalidate(){invalidated=true;}
 });
}
