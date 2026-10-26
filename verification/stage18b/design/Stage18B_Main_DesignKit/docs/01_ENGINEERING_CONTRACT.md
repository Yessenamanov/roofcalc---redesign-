# Stage 18B / S12 — MAIN engineering design, READ-ONLY

**STATUS:** `DESIGN_PREPARED / OWNER_REVIEW_PENDING`; implementation is **NOT authorised** by this document. Main-authored numerical oracle and geometrically linked SVG are evidence for a *conditional mathematical DRAFT*. Never use for a manufacturing order. Baseline: accepted Stage18A `roofcalc-static-02f35e0425cdb236db512c3c.zip`, SHA-256 `c4c5db1975627c70f4dd44d1b243d6e914b71d124bf5e34b4150c00947088d53`.

## Goal, exact scope, constraints

Add precisely one complete connected physical-stock roof family **S12 asymmetric hip**, to the existing S11 `STANDARD_6000` route: four connected facets **F1/F3 trapezoids**, **F2/F4 triangles**; full stock procurement or a complete safe refusal, each sheet has its own 6000×G nominal blank, retained polygon, geometric cut segments, disjoint deleted polygons, unique IDs, side lap, and shared roof/slope/sheet/cut/table/print views. Only profiled sheet; one-piece rows, test G=1150/W=1100, chosen step 10, no extra eave/ridge, no end-lap, no offcut reuse. No metal tile, S13/S20 stock, manufacture claims, compound rows, general optimisation or installation.

**Exact geometry (global XYZ, mm):** E0=(0,0,0), E1=(12000,0,0), E2=(12000,8000,0), E3=(0,8000,0), R0=(2000,3500,2800), R1=(9600,3500,2800); underlying model `S12` params L=12000, W=8000, r=3500, h=2800, a=2000, c=2400. The true slopes **are not the plan**. 2D local axes: F1 E0→E1, F2 E1→E2, F3 E2→E3, F4 E3→E0. Each local u increases from the first endpoint of its own eave. Each local v is *upwards on the true slope*, not plan distance; the local v-to-plan conversion is `sqrt(run²+h²)/run`. No geographic N/S/E/W assumption.

**Proof obligations (for every one of 38 source blanks):** Start from the authoritative `calculateConnectedRoofDraft(S12)` frozen snapshot, validate topology/eave IDs/winding and the same `templateInput` identity. Intersect full 2D surface polygon with each [iW,iW+G] strip, transform the entire intersection to its own source origin, including boundary and apex. Require true positive area, no missed tips, no new roof/sheet IDs from a second geometry engine. Per-stock blank `6000×G`, a single retained polygon, nominal positive non-overlapping removed polygon pieces and line IDs. Verify `source=retained+removed`, `Σ retained=roof surface area+Σ side lap`, `Σ source=roof surface+lap+Σ removed`, global coverage with no hole and no positive double-counted union. Never infer a reusable rectangle from the bounding box of a triangle/offcut.

`sourceLengthRemoved`, `finishLengthRemoved` and `contourRemoved` are **disjoint accounting categories**, not instructions to execute a guaranteed machine sequence; kerf and feasibility of a 1–10 mm finishing strip are UNKNOWN. Do not count side lap as waste. Offcut reuse OFF both in algorithm and in user summary; **38 original source blanks remain 38** even where geometric offcuts look large. For physical reuse one would separately need the real shape/available dimension after kerf, profile direction, locks/edge, permitted flipping, cut path, fastening and installed geometry. None are attested; DO NOT design a future reuse optimiser inside this stage. IDs and local polygons may be retained for traceability, never treated as a purchasable substitute.

## Independently recomputed S12 oracle

Independent algorithm: Python Shapely polygons built from the explicit XYZ above and local eave frames, clipped against 38 physical-width strips, geometry-based union/intersection lap and blanks. It does **not** call `connected-stock-draft.mjs`. An isolated read-only **experiment** relaxing only the S11/S12 template guard reproduced all 38 rows from unchanged existing stock math; it is *not* an approved code fix or verified production feature.

| Facet / eave | Physical stock sheets | True cover m² | Retained m² | Lap m² |
|---|---:|---:|---:|---:|
| F1 · E0→E1 | 11 | 43.925432269 | 45.905064846 | 1.979632577 |
| F2 · E1→E2 | 8 | 14.751271132 | 15.418444198 | 0.667173066 |
| F3 · E2→E3 | 11 | 51.940000000 | 54.294083333 | 2.354083333 |
| F4 · E3→E0 | 8 | 13.763720427 | 14.390870903 | 0.627150475 |
| **WHOLE ROOF** | **38** | **124.380423828** | **130.008463280** | **5.628039452** |

**Stock total:** 38 × 6000 = **228 m**, gross **262.2 m²**, nominal removed **132.191536720 m²**, conditional chosen lengths **130.270 m** (NOT stock purchase). By removal class: original length ≈112.389500 m² + finishing ≈0.185181861 m² + contour ≈19.616854860 m² = nominal removed ≈132.191536720 m². Plan projection 96 m², not true cover 124.380423828 m². Numbers rounded here for reading; `oracle/S12_MAIN_ORACLE.json` stores source values and 38 polygons.

**Selected contrast:** F2-04 right triangle, source 6000×1150, selected 3690 mm, retained ≈3.850111 m², marked upper boundary A=(0,≈3477.085 mm), B=(200,≈3687.818 mm), C=(1150,≈2909.278 mm), measured from its **own** eave E1→E2, NOT global E0. F4-05 left triangle, selected 3450 mm; A=(0,≈3364.46), B=(100,≈3440.93), C=(1150,≈2408.65); note apex and side opposite to F2. Both need a drawing showing one whole source *and* a detail enlargement without mirror. Rounding does not set the machine tolerance.

## Critical negative cases

- **Length threshold:** S12 params as above except `h=3968`: longest F3 true length ≈5999.585 mm ⇒ chosen **6000 PASS** (step 10). `h=3969`: F3-03 true ≈6000.246745 mm ⇒ **6010 > 6000** ⇒ SAFE STOP **whole roof**, *no partial bill*, do not add a joint, no erroneous 6020 copied from S11.
- **Reflection is not wholesale metric identity:** swapping `a↔c` and/or `r↔W−r` retains total true roof area (with mirrored physical geometry) while lap and chosen sheet-ID coordinates can differ because the fixed-width strip origin is tied to local directed eaves. Test geometry/coverage under the correct transform; do **not** assert identical lap and the same unreflected IDs for every mirror.
- **Near-degenerate edges:** a or c close to zero but positive; r=1 or r=W−1 may require >6000 and reject; `a+c≥L` is a geometry input refusal. No forced rectangle, no half-sheet from zero area, no automatic mirror switch.
- **Last strips:** F2-08 retained ≈0.036878 m² and F4-08 ≈0.044241 m² still consume one full stock blank each in this conditional grid. Their **physical fastening/edge ability is unproven**; do not quietly drop or combine them as reusable offcuts.
- **Widths:** G=W=1150 gives a different number of blanks (36, not 38) without laps; G>2W or W>G is unsupported under current physical simplification. `B=G/G+1` boundaries, duplicated IDs, very small W/resource limits.
- **Boundaries/permissions:** no unconfirmed user-supplied eave/ridge values; `supply-mode` must not silently revert to CUT_TO_SIZE; unknown SKU/lock/kerf means `DRAFT + UNVERIFIED_PROFILE`, `orderExportAllowed=false`. D1 safe-stop and D2 CAS/JSON remain untouched. Old Stage13-P1 downgrade remains unsafe.
- **Stale UI/export:** change any roof dimensions, stock widths, `supply-mode`, profile, length step, orientation/selected sheet → invalidate all old cards, SVG, selected IDs, PDF and printable DOM until recalculated.
- **Protected regression:** S11 38×6000, 228 m, 262.2 m² (BUT **different** roof area/lap/scrap!), T17-01 6×6000/36m/41.4m², S19 22×6000/132m/151.8m²; S13/S20 remain stock-UNSUPPORTED. `CUT_TO_SIZE` geometry remains available.

## Architectural change boundary

`prototype/connected-stock-draft.mjs` hardcodes S11 in DTO/template test, constructor error labels, adapter marker and diagnostics. `prototype/connected-stock-ui.mjs` hardcodes the S11 adapter predicate, contour note, page title and aria; `index.html` contains S11-only validation/routing/help. **Merely relaxing one S11 gate is insufficient:** the S12 result would not be recognised everywhere, warning and print would misdescribe scope or be absent. Minimal design is **one shared adapter with explicitly enumerated S11/S12 templates and truthful dynamic labels**, not a forked S12 copy of the polygon algorithm. `S11` baseline must remain byte-semantically identical. If changing core/geometry/store contracts is required, STOP, request Main decision.

## Delivery and acceptance

Required: full S12 route through input→calculate→stock totals→all four plots→selection→sheet details→offcuts→working bill/PDF; same immutable snapshot. Check mouse/keyboard, 1440/1024/390/320 and 200% reflow, static independent SVG/XML and color/grayscale print; no false north/south or 3D. Show *absence of added eave/ridge* beside the number **38**, prominently. Machine-level details hidden from first glance but available, with stable IDs. Engineering acceptance must reproduce all 38 row metrics, union/partition, max-length fail, no partial buy, regression of S11/S19/T17 and storage D2. Human acceptance separately verifies F2/F4 *different* left/right and clear marks without a technician decoding numerical arrays. Physical install/product and printer remain NOT_VERIFIED.
