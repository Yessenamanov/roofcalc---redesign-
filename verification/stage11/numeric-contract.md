# Stage 11 numeric contract (before implementation)

Baseline: root C:/Users/ASUS/Documents/ChatGPT/Калькулятор кровли; main
9b8381e17a1a514ed9d3533c1397622269a0c242, existing stage 9/10 WIP preserved.
Accepted static build afac4e74fd123e9fc89817bf. Baseline: 490 PASS, 7 SKIP;
46 snapshots deepStrictEqual; original odd-size characterization 10 accepted / 6 rejected.
New distinguishing test: `node --test prototype/odd-millimeters.test.mjs`, 2 FAIL before fix.

## Contract and units

- Public raw roof dimensions remain decimal strings of **integer millimetres**,
  1..100000. No fractional user input is admitted. templateInput keeps its
  positive safe integer validation. S11/S13 derive exact binary64 halves only.
- Shared physical model vertices remain Number **millimetres**; one common ID
  per physical vertex. POC03 already has exact binary64 geometric predicates.
- POC05 chart construction converts integer or exactly represented half-mm
  coordinates to reduced BigInt rationals, n/d **millimetres**. It does not
  scale physical units. Eave endpoints remain integer coordinates; standalone
  uvFace input remains integer-only. No clipping validator is bypassed.
- POC05 polygonUw remains the existing string {n,d} rational DTO in mm;
  projected area is mm², vScaleSquared is dimensionless. Existing even inputs
  reduce to the same rationals and produce the same serialization.
- Connected adapter: B remains integer eave length. H/X/T may be exact halves;
  all height interpolation uses multiplication/division of rational operands,
  including half × half = quarter mm². No BigInt conversion of a float product.
- RequiredCover already parses rational polygonUw and clips exact half-planes.
  Radical conversion and surface Number serialization retain the existing
  explicit IEEE754 arithmetic bounds. No epsilon or new measurement tolerance.
- cover-layout already consumes Number surface-mm contours with bounded area
  accounting, exact represented-binary64 squared metal demands and existing
  sheet/contour/lap checks. No optimizer, profile, cut policy or balance change.
- SVG/print consume the same immutable snapshot mm coordinates and sheet IDs.
  IndexedDB/JSON persist the original raw strings, then recalculate; no schema
  migration or numeric DTO change. All 46 old snapshots must stay unchanged.
- Reconcile preview alone renders at most 2 decimal places, marks shortened
  values ≈ and exposes original strings in accessible details. Apply continues
  using proposed.boundary, Cancel only closes. No presentation string enters DTO.

## Authorized diff

Only multi-slope-preview rational construction / template parity restriction,
connected-roof-draft rational boundary / interpolation, cover-ui reconcile
presentation, necessary stale diagnostic removal, corresponding tests,
stage11 verification, static ZIP and canonical factual status.
All protected source SHA before changes: baseline-sha256.json. Other math,
profiles, storage, optimizer and snapshot fixtures must remain byte-identical.
Any changed serialized result for old accepted inputs is STOP, not a golden update.
