import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectForm} from './project-form.mjs';
import {emptySurvey} from './survey-draft.mjs';

test('form restores legacy lengths without creating observations and preserves versioned raw survey drafts',()=>{
  const previous=globalThis.document;
  const initial={shape:'RECTANGLE',mode:'CUSTOM',material:'PROFILED_SHEET',family:'S19',width:'10000',slope1:'5100',slope2:'6200'};
  const elements=Object.fromEntries(Object.entries(initial).map(([id,value])=>[id,{tagName:'INPUT',value}]));
  globalThis.document={getElementById:id=>elements[id]??null,querySelectorAll:()=>[]};
  let currentSurvey=emptySurvey(),cover={expanded:false,values:{}},state=null,calculations=0;
  const surveyUI={capture:()=>structuredClone(currentSurvey),restore:raw=>{currentSurvey=raw?structuredClone(raw):emptySurvey();}};
  try{
    const form=createProjectForm({coverUI:{capture:()=>structuredClone(cover),restore:raw=>{cover=structuredClone(raw);}},surveyUI,
      setupConnectedParams(){},syncMode(){},invalidate(){},calculate(){calculations++;},getSheetState:()=>state,setSheetState:value=>{state=value;}});
    const old={fields:{...initial},cover:{expanded:false,values:{}},sheetState:null};
    form.restore(old);assert.deepEqual(form.capture(),old);assert.equal(currentSurvey.mode,'MANUAL');
    for(const face of Object.values(currentSurvey.faces))for(const o of Object.values(face.observations)){assert.equal(o.lengthMm,'');assert.equal(o.datum.start,'UNKNOWN');assert.equal(o.datum.end,'UNKNOWN');}
    const newer={...old,survey:emptySurvey()};newer.survey.mode='SURVEY';newer.survey.faces.F1.observations.interior={lengthMm:'5300,12',positionMm:'4200',datum:{start:'COVER_EDGE',end:'COVER_EDGE',includedEaveMm:'70',includedRidgeMm:'50'}};
    form.restore(newer);assert.deepEqual(form.capture(),newer);currentSurvey.faces.F1.observations.interior.lengthMm='';assert.equal(newer.survey.faces.F1.observations.interior.lengthMm,'5300,12');
    const emptyV2={...old,survey:emptySurvey()};form.restore(emptyV2);assert.deepEqual(form.capture(),emptyV2);
    form.restore(old);assert.deepEqual(form.capture(),old);assert.equal(calculations,4);
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
