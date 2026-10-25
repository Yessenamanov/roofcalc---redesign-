import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMetalProfile,metalProfileDefaults} from './metal-tile-rules.mjs';
import {calculateConnectedRoofDraft,connectedDefaults} from './connected-roof-draft.mjs';
import {boundaryFromEave} from './required-cover.mjs';
import {explainCandidateFailure} from './cover-layout.mjs';
import {inputErrorText,diagnosticText,roofingText,faceLabel,PRELIMINARY_WARNING} from './roofing-language.mjs';

function caught(fn){try{fn();}catch(error){return error;}throw Error('Expected rejected input');}
test('real numeric input errors name the field without exposing internal property names',()=>{
  const cases=[
    ()=>normalizeMetalProfile({...metalProfileDefaults,modulePitchMm:'x'}),
    ()=>calculateConnectedRoofDraft({...connectedDefaults,params:{...connectedDefaults.params,L:''}}),
    ()=>boundaryFromEave(connectedDefaults,'-1','0')
  ];
  for(const run of cases){const error=caught(run),before=structuredClone({message:error.message,field:error.field}),text=inputErrorText(error);
    assert.match(text,/миллиметры/);assert.doesNotMatch(text,/modulePitchMm|eaveMm|Размер L:|Размер Длина/);
    assert.deepEqual({message:error.message,field:error.field},before);
  }
});
test('candidate length rejection reads naturally without changing its diagnostic source',()=>{
  const reason=explainCandidateFailure('MIN_MAX_STEP'),text=roofingText(reason);
  assert.match(text,/после применения минимальной длины и шага/);
  assert.doesNotMatch(text,/после минимум|\bmin\b|\bmax\b/);
  assert.match(reason,/min/);
});
test('unknown runtime failure gives recovery without JS details',()=>{
  const text=inputErrorText(new Error('Cannot read properties of undefined (reading roof)'),{known:false});
  assert.match(text,/Повторите расчёт/);assert.doesNotMatch(text,/undefined|reading|roof/);
});
test('unsupported shared eaves explain recovery without internal identifiers',()=>{
  const text=inputErrorText({code:'INCOMPATIBLE_HIP_EAVES',field:'H1',message:'raw 3D error'});
  assert.match(text,/Согласовать свесы/);assert.match(text,/Перед заменой/);assert.doesNotMatch(text,/3D|raw|H1|F1|EDGE/);
});
test('diagnostic language preserves numbers, sheet IDs and frozen source',()=>{
  const d=Object.freeze({code:'METAL_JOINT_GEOMETRY_ONLY',sheetId:'F1-02',message:'F1-02: DRAFT-симуляция, 350 мм, SKU не подтверждён.'});
  const text=diagnosticText(d);assert.match(text,/F1-02/);assert.match(text,/350 мм/);assert.doesNotMatch(text,/DRAFT|SKU/);
  assert.equal(d.message,'F1-02: DRAFT-симуляция, 350 мм, SKU не подтверждён.');
  assert.equal(roofingText('UNVERIFIED_PROFILE'),'производственные правила не подтверждены');
});

test('odd symmetric dimensions explain model limitation without rounding input',()=>{
  const error={message:'Для симметричного шаблона нужны чётные размеры плана.',field:'params.W'};
  const before=structuredClone(error),text=inputErrorText(error);
  assert.match(text,/ограничение расчётной модели/);assert.match(text,/без округления/);
  assert.deepEqual(error,before);
});

test('face names explain surfaces while retaining unambiguous sheet and row identifiers',()=>{
  assert.equal(faceLabel('F1'),'Скат 1');assert.equal(faceLabel('F2'),'Скат 2');
  assert.equal(roofingText('Скат F1: 5000 мм; F2: 5200 мм; F1-02 / F2-R03 / F1-01.2'),'Скат 1: 5000 мм; скат 2: 5200 мм; F1-02 / F2-R03 / F1-01.2');
  assert.doesNotMatch(roofingText('RequiredCover / SheetBlank / side lap / end lap / gross area'),/RequiredCover|SheetBlank|side lap|end lap|gross area/);
  assert.equal(PRELIMINARY_WARNING,'Предварительный расчёт. Перед заказом проверьте размеры и параметры материала.');
});
