// Standalone DRAFT estimate for rectangular two-slope profiled-sheet roofs.
// Not a factory-verified cut map, not the authoritative physical sheet ledger.
const STOCK_MM = 6000;
const whole = (value, name, min, max) => {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name}: требуется целое число от ${min} до ${max} мм.`);
  }
  return value;
};

export function planGable6000({
  eaveMm, slopeMm, workingWidthMm, grossWidthMm, endLapMm,
  kerfMm = 3, allowPairedEdgeCut = false
}) {
  const eave = whole(eaveMm, 'Длина карниза', 1, 200000);
  const slope = whole(slopeMm, 'Длина ската', 1, 11999);
  const working = whole(workingWidthMm, 'Рабочая ширина', 1, 3000);
  const gross = whole(grossWidthMm, 'Полная ширина', working, 3000);
  const lap = whole(endLapMm, 'Торцевой нахлёст', 0, 1000);
  const kerf = whole(kerfMm, 'Ширина реза', 0, 20);
  if (typeof allowPairedEdgeCut !== 'boolean') throw new TypeError('Подтверждение продольного раскроя должно быть логическим.');

  // Match the main physical layout: the first sheet covers gross width;
  // every following sheet advances by the working width.
  const rowsPerSlope = eave <= gross ? 1 : 1 + Math.ceil((eave - gross) / working);
  if (rowsPerSlope > 512) throw new RangeError('Больше 512 полос на скат: уточните карниз и ширины листа.');
  const edgeBlankWidthMm = eave - (rowsPerSlope - 1) * working;
  const narrowEdge = edgeBlankWidthMm < working;
  const edgeCoverMm = rowsPerSlope === 1 ? edgeBlankWidthMm : edgeBlankWidthMm - (gross - working);
  const pairedEdgeFits = narrowEdge && 2 * edgeBlankWidthMm + kerf <= gross;
  // Pairing is a co-cut of two installed pieces from ONE new source, not reuse of an installed offcut.
  const pairedEdge = allowPairedEdgeCut && pairedEdgeFits;
  const fullRows = narrowEdge ? rowsPerSlope - 1 : rowsPerSlope;
  const mainSourceCount = fullRows * 2 + (narrowEdge ? (pairedEdge ? 1 : 2) : 0);

  const hasEndJoint = slope > STOCK_MM;
  const upperLengthMm = hasEndJoint ? slope - STOCK_MM + lap : 0;
  if (hasEndJoint && (lap === 0 || upperLengthMm > STOCK_MM)) {
    throw new RangeError('Длина ската требует больше одного стыка или нахлёст не задан; этот предварительный план неприменим.');
  }
  const upperPieceCount = hasEndJoint ? 2 * rowsPerSlope : 0;
  // Conservative width-independent packing: one dobór occupies a complete-width strip.
  // With kerf>0, 12 x 500 mm must NOT be claimed to fit inside 6000 mm.
  const upperPerSource = hasEndJoint ? Math.floor((STOCK_MM + kerf) / (upperLengthMm + kerf)) : 0;
  if (hasEndJoint && upperPerSource < 1) throw new RangeError('Добор не помещается в шестиметровую заготовку.');
  const upperSourceCount = hasEndJoint ? Math.ceil(upperPieceCount / upperPerSource) : 0;
  const upperSources = [];
  for (let remaining = upperPieceCount; remaining > 0;) {
    const pieces = Math.min(remaining, upperPerSource);
    const usedMm = pieces * upperLengthMm;
    // A stock end needs no cut; a final kerf can consume only the remaining metal.
    const cutLossMm = Math.min(pieces * kerf, STOCK_MM - usedMm);
    upperSources.push({pieces, pieceLengthMm:upperLengthMm, cutLossMm,
      leftoverLengthMm:STOCK_MM - usedMm - cutLossMm});
    remaining -= pieces;
  }
  return Object.freeze({
    status:'DRAFT', profileStatus:'UNVERIFIED_PROFILE', orderExportAllowed:false,
    offcutReuseAllowed:false, stockLengthMm:STOCK_MM,
    roof:{eaveMm:eave,slopeMm:slope}, widths:{workingWidthMm:working,grossWidthMm:gross},
    rowsPerSlope, totalRows:2*rowsPerSlope, fullRowsPerSlope:fullRows,
    edgeCoverMm, edgeBlankWidthMm, narrowEdge, pairedEdgeFits, pairedEdge,
    mainSourceCount, hasEndJoint, endLapMm:lap, upperLengthMm, upperPieceCount,
    upperPerSource, upperSourceCount, upperSources, kerfMm:kerf,
    purchasedSourceCount: mainSourceCount + upperSourceCount,
    purchasedRunningLengthMm: STOCK_MM * (mainSourceCount + upperSourceCount),
    limitations:'Предварительный раскрой. Совместимость волн и продольного реза, стыки, крепёж, выпуск, конёк и ориентацию листа подтверждает монтажник/производитель. Не для заводского заказа.'
  });
}
