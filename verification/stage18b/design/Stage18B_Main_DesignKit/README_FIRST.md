# Stage18B — Main DesignKit v1 (S12), 26.10.2026

**MAIN DESIGN PREPARED; OWNER REVIEW PENDING; IMPLEMENTATION NOT STARTED.**

This is an independent engineering/2D UX design reference for the **S12 asymmetric four-slope hip roof**, **not** an order or shop-ready cutting plan. It contains no production runtime changes.

## Files

- `PREVIEW_CONTACT.jpg` — 12 Main-generated 2D mockups overview.
- `svg/` and `png/` — 12 paired mockups, linked to the nominal S12 geometry rather than AI image inference.
- `oracle/S12_MAIN_ORACLE.json` — all 38 individual *physical stock blank* intersections, polygons, areas and orientation; data source for the mockups.
- `oracle/38_SOURCE_SHEETS.csv` — human-readable 38 stock blanks, nominal balances, no reuse.
- `docs/01_ENGINEERING_CONTRACT.md` — engineering scope, invariants, numeric totals, negative proofs.
- `docs/02_HUMAN_UX_AND_PRINT.md` — 2D orientation, cut point readability, offcut, mobile and PDF semantics.
- `docs/03_RISK_MATRIX.md` — over 20 failure modes, negative cases, stops.
- `docs/CODEX_TASK_OWNER_GO_REQUIRED.md` — executor task prepared, explicitly **NOT ACTIVE until owner GO**.
- `source/verify_main_s12_oracle.py` and `source/verify_design_kit.py` — optional read-only QA (Shapely needed for independent oracle; Pillow for PNG validation). These are **authoring/QA** tools, not runtime dependencies.

## Truth / limitations

The accepted Stage18A S11 is untouched. Reference XYZ: E0=(0,0,0), E1=(12000,0,0), E2=(12000,8000,0), E3=(0,8000,0), R0=(2000,3500,2800), R1=(9600,3500,2800). Four local eaves are E0→E1, E1→E2, E2→E3, E3→E0. True surface area 124.380423828m²; 38 blanks × 6000mm × gross 1150mm; 228m, 262.2m² nominal gross; retained 130.008463280m², lap 5.628039452m², nominal removed 132.191536720m². Offcut reuse OFF, kerf/profile fastening/manufacturing unverified.

**Do not** forward images as a manufacturer cutting order. They are UX guidelines and mathematical oracle for a *DRAFT* application. A Codex implementation may only begin with a separate explicit OWNER GO under the canonical `PROJECT_CONTEXT.md` §11.
