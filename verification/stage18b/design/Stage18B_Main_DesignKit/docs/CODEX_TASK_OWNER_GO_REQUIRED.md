# DRAFT TASK FOR CODEX — STAGE18B / S12

**NOT ACTIVE:** `OWNER_GO_REQUIRED`. Owner has commissioned Main read-only design; this file is a prepared brief, not a new implementation permission. Main must confirm `DESIGN_COMPLETE` for this bounded scope, then owner explicitly say GO.

## GOAL
Add exactly **S12** (asymmetric hip, four connected facets) to the existing full-roof `STANDARD_6000` DRAFT path; all 38 sheets in one stock bill, source/cut/offcut IDs, figures for F1–F4 and S12 print, with no reliance on 3D. Use `docs/01_ENGINEERING_CONTRACT.md`, `docs/02_HUMAN_UX_AND_PRINT.md`, `docs/03_RISK_MATRIX.md` and Main-authored 12 SVG/PNG. Canon `PROJECT_CONTEXT.md` §0→§18→§11 mandatory.

## FACTS
Read current accepted Stage18A candidate `roofcalc-static-02f35e0425cdb236db512c3c.zip`, SHA-256 `c4c5db1975627c70f4dd44d1b243d6e914b71d124bf5e34b4150c00947088d53`; compare current checkout root/Git/HEAD/status and other WIP before writes. S12 is already a supported connected *geometry* template, but current stock/UI/index route accepts **S11 only**. This task must not change accepted geometry. An independent Shapely oracle in `oracle/S12_MAIN_ORACLE.json` contains all 38 local kept polygons and numeric comparisons; verify actual suite oracle files in checkout, don't copy this as an untrusted runtime source.

## SCOPE / ALLOWED PRODUCTION DIFF (IF GO)
Prefer minimum changes to `prototype/connected-stock-draft.mjs`, `prototype/connected-stock-ui.mjs` and limited S12 route/help text in `index.html`; only tiny validated bridge changes in `prototype/standard-sheet-ui.mjs` if routing requires. Add tests and evidence scripts, derived `sw.js`/index build ID. Share S11/S12 validated polygon logic, **no fork/copy of new geometry engine**, no geometry from SVG. Explicit adapter markers and branch checks S11 and S12, correct user-facing labels and aria. Preflight for any path extension.

## DO NOT CHANGE
`prototype/connected-roof-draft.mjs`, `poc/multi-slope-preview.mjs`, other geometry modules, S11 oracle files, profile/manufacturing rules, DTO/IndexedDB, `project-data.mjs`, `project-library.mjs`, `project-store.mjs`, D1/D2 CAS, real PWA/IDB, S13/S20 stock and metal tile. No offcut optimiser, 3D, new PDF engine or new framework. Offcut reuse OFF; `DRAFT + UNVERIFIED_PROFILE`, `orderExportAllowed=false`. No commit/push/merge/deploy/installed PWA/real data/order.

## ACCEPTANCE / DISTINGUISHING NEGATIVES
- All exact nominal inputs/edge directions from contract; 38 stock sheets (F1 11/F2 8/F3 11/F4 8), 228m, 262.2m², per-face and per-sheet areas and polygons from oracle. No partial whole-roof result.
- S12 h3968 step10 → 6000 PASS; h3969 → F3-03 6010 STOP; precise actionable error not mislabeled S11. `a+c≥L`, r≤0/r≥W, width W>G or G>2W, extra eave/ridge and 3+ parts → explicit unsupported/error.
- Validate F2-04 / F4-05 opposite apex, separate markings, chart orientation, no mirror; F2-08 and F4-08 tiny edge warnings without deleting stock sheets; no false machine sequence and all removed pieces nonreusable.
- Reflection tests preserve covered physical roof under coordinate transforms, without false assumption anchored lap invariance. S12 and S11 with same 38 stock blanks must have different true roof cover/lap/cuts.
- S11 accepted baseline unchanged, S19 22×6000 132m 151.8m², T17-01 6×6000 36m 41.4m²; S13/S20 still STOCK_UNSUPPORTED; ordinary CUT_TO_SIZE continues; D2/JSON/CAS and stale print protected.
- All chart/sheet/cut/offcut IDs linked across SVG, print, selection, mobile 320/390/desktop 1024/1440 and 200% reflow; self-contained XML SVG; color/grayscale PDF readable, all IDs preserved; no unnecessary forced fixed page count. Important assumptions and stock sourcing visible before export.

## VERIFICATION / STOP
Use actual accepted source + independent oracle, differing negative cases, two-dimensional topology/coverage and all blank/offcut partitions, deterministic object and ID comparison, browser snapshots and PDF source rendered. STOP if shared geometry, store contracts or non-approved modules must change, any polygon balance/coverage cannot be proved, actual host access ambiguous, or full-roof bill cannot be atomically rejected. Do not attempt install or release.

## DELIVER
Exact diff and source/baseline/candidate SHA; per-38 blank proof; screenshots against Main SVG; all covered/removed polygons and IDs; both PDF variants; S11/S19/T17 regressions; count of independent tests vs Codex tests; `STAGE18B_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING` only. No further stage.
