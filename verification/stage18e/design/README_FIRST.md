# Stage 18E — Main S20 3-face stock 6000 DesignKit

**STATUS: DESIGN PREPARED / OWNER GO REQUIRED / NO RUNTIME CHANGE / RELEASE STOP.**

**Base:** Stage18D `9fd87da2dc05c610f1cbe23aea75bfeab8934e5a6e59a37bfcf912e5729fab93`. This ZIP is a design/oracle/reference pack, not a built web app. Do not install it, order materials, or overwrite Windows dist.

**Reference S20:** model's exact six XYZ vertices; three roof faces F1 trapezoid, F2 triangle, F3 trapezoid; left gable is NOT F4. One RIDGE, two HIP, five EXTERIOR. 30 installed sheets 11/8/11, 30 separate 6000×1150 sources, 180m, 207m² gross. COVER about 121.970562748477m², retained 127.266245580277m², lap 5.295682831800m², removed 79.733754419723m². Selected per-piece sum 120.55m is NOT purchase length.

**Original S20 is a stock-positive scenario**: unlike historical S13 12×8×3 with 6710mm, S20 12×8×3 needs max 5000mm and can nominally fit the 6000 stock model. Height 4472→6000 PASS, height 4473→6010 whole-roof refusal. c5196→6000 PASS, c5200→6010 refusal, all conditional on fixed h and r.

**Proof:** independent `oracle/S20_12000_8000_3000_MAIN_INDEPENDENT.json` created from S20 vertex chart via Fraction half-plane clipping and Shapely disjoint polygon subtraction; `source/verify_main_s20_oracle.py` independently reads the final oracle and revalidates all source polygons/ID/area and strict thresholds. Original unmodified Stage18D `calculateConnectedRoofDraft()` was replayed with 11/8/11 and length sum 120550mm; these numbers were independently confirmed against the underlying chart.

**Do not include co-cut 20**: fixed-P13 Stage18D experimental comparison MUST remain P13-only. For S20: 30 sources, one per sheet, offcut reuse OFF. No active economic-mode selection, no factory / installation claims.

**Next:** owner may send this ZIP with separate explicit OWNER GO to Codex only after reviewing `docs/CODEX_TASK_OWNER_GO_REQUIRED.md`. Stage18D remains last accepted local implementation.
