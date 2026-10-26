# 01 ENGINEERING CONTRACT — S20 stock three connected faces (PROPOSED)

## Source of truth, topology and status
- Existing `calculateConnectedRoofDraft` + POC05 topology own the XYZ and nominal sheet choices. No second geometry engine inside the UI. S20 is precisely: E0(0,0,0), E1(12000,0,0), E2(12000,8000,0), E3(0,8000,0), R0(0,4000,3000), R1(9000,4000,3000); F1=[E0,E1,R1,R0], F2=[E1,E2,R1], F3=[E2,E3,R0,R1]. Three eaves E0→E1, E1→E2, E2→E3.
- Edge graph: 8 unique edges; 3 shared (1 RIDGE R0–R1 and 2 HIP E1–R1/E2–R1); 5 EXTERIOR. E0–R0 and E3–R0 are sloping free outer edges; E0–E3 is the left gable cross section, **NOT an eave edge** of a fourth roof slope. Do NOT close its triangle as F4. No false sheets on gable.
- Conditional stock: profiled sheet G1150/W1100, explicit step 10mm, no eave/ridge offsets, ONE 6000×G source per installed sheet, no joints. `DRAFT+UNVERIFIED_PROFILE`, `orderExportAllowed=false`, `offcutReuseAllowed=false`, `kerf UNKNOWN`, `coCutEnabled=false`.
- For nominal S20: 11+8+11=30 `sheetID`s; 30 source IDs, 180m gross purchased / 207m². Selected length sum 120550mm is a separate CUT_TO_SIZE quantity; never call it stock purchase.

## Physical topology and ledger
- Per face use existing `vertexIds`, `eave`, immutable local chart `(u,w)` and scale `sqrt(run²+h²)/run` to true-slope mm. Clip each entire polygon against slab `u∈[i·1100,i·1100+1150]`; verify positive area, all end edges, first/last sheet, no gap. Do not use midpoint, 2D projection as length, bbox polygon, or invent F4.
- Per source local physical blank B=[0,1150]×[0,6000]. Installed polygon K is chart strip translated in u and scaled in v. Distinct disjoint removed regions: SOURCE_LENGTH y∈[Lselected,6000]; FINISH_LENGTH y∈[Lrequired,Lselected]; CONTOUR_TRIM B below y=Lrequired minus K. Every positive region gets stable ID; zero regions do not. Full source partition, every offcut ID unique, no reuse.
- Required maxima and length choosing obey existing exact squared/grid boundaries and profile constraints; refuse entire connected purchase when any selected L>6000 or max is lower. Do not invent two joined rows, reverse/rotate/flip a source or silently use 12m factory length instead. `6000` is stock-only.
- Separate `grossOrderArea=Σ6000×G`, `retainedArea`, `uniqueCoverArea`, `sideLap`, `removedArea` and `selectedLengthSum`. Verify union of kept strips per face = exact required cover; retained=cover+lap, gross=retained+removed, per source and global. Geometric partition uses zero-kerf nominal math, not a machining promise.
- The source splitter from S11/S12/S13 currently hardcodes FOUR faces (`Object.keys(F1..F4)`, `base.drawings.length===4`, `for fi<4`, messages and names). Adapt face counts ONLY via strict template geometry, with both accepted 4-face cases unchanged. Do not remove topology guards, create permissive generic poly acceptance, or change POC/geometry modules.

## Regression, protected behavior
- S19 STANDARD_6000: 22 ×6000/132m/151.8m². T17: 6×6000/36m/41.4m². S11: 38×6000/228m/262.2m². S12: 38/228m/262.2m². P13: 36/216m/248.4m². S13 historically 12×8×3 max6710 refuses. P13 co-cut 20 TEST_ONLY remains read-only and unavailable on any S20. LENGTH-01 exact boundaries protected.
- D1 full backup, `supply-mode` downgrade, root dist, Chrome host and new SKU permissions remain unresolved. No DTO/Store/IndexedDB/schema/change of user projects. No commit/push/merge/deploy/install/order exports.

## Independent oracle and acceptance
- `oracle/S20_12000_8000_3000_MAIN_INDEPENDENT.json` carries each of the 30 actual polygons and partition areas. CSV shows every ID and selected true length. Run `python source/verify_main_s20_oracle.py` in the pack. Actual Codex runtime must be compared sheet-by-sheet to this independent oracle; no oracle made by copying runtime totals.
- Boundary: h4472→selected max6000 PASS; h4473→max6010 full-roof STOP. c5196→max6000 PASS; c5200→max6010 STOP. Change r/W/width or use input boundary => required re-evaluation, never reuse nominal vector.
- Negative scope: missing F2 or fake F4; extra exterior edge or wrong gable; flipped eave direction, inward axis, mirror, invalid chart scale, center-cut undercoverage, partial stock on failure; unsupported metal tile / end-lap / nonzero eave/ridge / malformed numbers; stale UI/pdf; leakage of P13 co-cut; duplicate IDs; severe numeric precision/zero-area.
