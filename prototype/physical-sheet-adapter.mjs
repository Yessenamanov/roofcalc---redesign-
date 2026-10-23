// UI boundary only. All geometry, sheet generation and proof remain in POC06.
import {s19Input, syntheticProfile, realProfile, simulatePhysicalSheets} from '../poc/physical-sheet-sim.mjs';
import {isPhysicalDTO} from '../poc/physical-sheet-validator.mjs';
// Preliminary decimals have their own bounded contract; POC06 remains unchanged.
export {createDraftSession, draftDefaults, DraftInputError} from './rectangular-draft.mjs';

export const controlsDefault = Object.freeze({widthMm:'12000', profile:'TEST', rule:'BASE', fault:'NONE'});
// POC05 also participates in generation: at most 128 virtual 1100 mm strips.
export const widthLimits = Object.freeze({min:1, max:140800});
export class PhysicalInputError extends Error {}

function normalize(raw) {
  if (!isPhysicalDTO(raw) || !raw || Array.isArray(raw) ||
      Object.keys(raw).sort().join(',') !== 'fault,profile,rule,widthMm') {
    throw new PhysicalInputError('Повреждённый ввод: нужны только длина карниза и выбранные условия теста.');
  }
  const text = typeof raw.widthMm === 'number' ? String(raw.widthMm) : raw.widthMm;
  if (typeof text !== 'string' || !/^\d{1,6}$/.test(text.trim())) {
    throw new PhysicalInputError('Длина карниза: введите целое число миллиметров от 1 до 140 800.');
  }
  const width = Number(text.trim());
  if (!Number.isSafeInteger(width) || width < widthLimits.min || width > widthLimits.max) {
    throw new PhysicalInputError('Вне поддержанного ввода: длина карниза от 1 до 140 800 мм. Поперечник S19 фиксирован.');
  }
  if (!['TEST','REAL'].includes(raw.profile) ||
      !['BASE','NO5840','UNKNOWN_LOCK','NO_TRIM','CONFLICT'].includes(raw.rule) ||
      !['NONE','MISSING','SHIFT','LOCK','CUT'].includes(raw.fault)) {
    throw new PhysicalInputError('Неизвестный профиль или условие теста. Верните пример S19.');
  }
  return {...raw, widthMm:width};
}

export function calculatePhysicalPrototype(raw) {
  const controls = normalize(raw), input = s19Input();
  for (const id of ['E1','E2','R1']) input.model.vertices[id][0] = controls.widthMm;
  let rules;
  if (controls.profile === 'REAL') rules = realProfile();
  else {
    const base = syntheticProfile();
    const ev = (value,state='TEST_ONLY') => ({value,state,source:base.id,revision:'1',conditions:'RESEARCH_ONLY'});
    const patches = {
      BASE:{}, NO5840:{lengths:ev({...base.lengths.value,allow:[5000]})},
      UNKNOWN_LOCK:{capillary:ev(null,'UNKNOWN')}, NO_TRIM:{rightTrim:ev(false)},
      CONFLICT:{revision:ev(['1','2'],'CONFLICT')}
    };
    rules = syntheticProfile(patches[controls.rule]);
  }
  return simulatePhysicalSheets(input, rules, controls.fault);
}

// A change or failed calculation always discards the prior immutable snapshot.
export function createPhysicalSession() {
  let raw = {...controlsDefault}, result = null;
  return Object.freeze({
    get result() { return result; },
    update(next) { result = null; raw = isPhysicalDTO(next) ? structuredClone(next) : null; },
    calculate() { result = null; result = calculatePhysicalPrototype(raw); return result; }
  });
}
