# CODEX TASK — OWNER GO REQUIRED (not automatically authorized by this file)

GOAL: On exact accepted Stage18D `9fd87da2dc05c610f1cbe23aea75bfeab8934e5a6e59a37bfcf912e5729fab93`, minimally add physical 6000mm one-source-per-sheet S20 to existing connected stock vertical; 3 roof faces, 30 sources, readable 2D/PDF. Local DRAFT only. Do not begin from this design kit alone: owner must explicitly provide GO.

FACTS: S20 original XYZ/face graph in oracle and `poc/multi-slope-preview.mjs`; pre-existing `calculateConnectedRoofDraft` produces 11/8/11 + 120550mm selected length; five EXTERIOR / two HIP / one RIDGE. Existing `connected-stock-draft.mjs` guards exactly four faces. Stage18D `source-allocation-draft.mjs` only P13 compare; do NOT generalize it.

SCOPE: `prototype/connected-stock-draft.mjs` strict template-dependent count and edge checks; `prototype/connected-stock-ui.mjs` true three-face 2D and PDF handling; `index.html` minimal route/help (or its actual source generator); generated `sw.js`/build output only where required. Add narrowly scoped S20 tests and portable evidence. No other module changes without STOP.

DO NOT CHANGE: POC05, connected-roof-draft, RequiredCover, CoverLayout/LENGTH-01, per-profile rules, already accepted S11/S12/S13, source allocation P13, immutable DTO, project-data/store/library, IndexedDB/CAS/D1/D2, real PWA data, `dist/` root, any production rights. No 3D, new optimizers, co-cut purchases, diagonal offcuts, metal tile or new joint.

ACCEPTANCE: exact independent 30-source polygons and per-source retained+disjoint removed=6.9m²; roof union=121.970562748m², purchased 180m/207m²; all physical IDs and markings; 3-eave 1-ridge 2-hip 5-exterior (no fake F4), no partial stock. height 4472 PASS / 4473 whole-roof FAIL and c5196 PASS / c5200 FAIL at h3000. Edge test very thin strip and distorted topology, orientation/flip, unwanted co-cut. Preserve snapshots of S11/S12/S13 and S19/T17; no stale SVG/PDF.

VERIFICATION: Preflight read-only root/branch/HEAD/Git status/third-party WIP and baseline ZIP SHA; print actual diff. Independent polygon check against files inside this kit plus negative mutation tests. Browser desktop/390/320 and 200%, pressable face selection, PDF first page and all ID completeness, gray, SW hash audit. Codex screenshots/tests are evidence, Main separately accepts ENGINEERING and HUMAN UX.

STOP: need to modify protected kernel, source allocation data model, orderExportAllowed, face semantics beyond S20, or any real user data, unsupported source cut technique -> stop and report.

PERMISSIONS: local isolated checkout edits only after owner explicit GO; NO commit/push/merge/deploy, install, personal-data access, new APIs/secrets, migration/delete, factory/real order export.

DELIVER: portable candidate ZIP+SHA, exact changed-file diff, oracles and negative tests, PDF color+gray, standalone XML-valid SVGs, screenshots desktop/390/320, Main review report, one next bounded outcome. End with `STAGE18E_VERIFIED_LOCALLY / MAIN_ACCEPTANCE_PENDING` not acceptance claim.
