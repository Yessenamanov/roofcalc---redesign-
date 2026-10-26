# Stage18B risk matrix / failure oracle

| Risk | Trap / minimal contrast | Required safe handling |
|---|---|---|
| P0 wrong slopes | S12 unlike S11 with `a≠c`, `r≠W/2` | Four global vertices/edges, 11/8/11/8 sheets, independent global cover proof |
| P0 wrong eave direction | F3 E2→E3, F4 E3→E0 rather than E0→E1 | label the *actual* directed eave; mapping local x=0 preserved in roof, source and PDF |
| P0 plan length substituted for true slope | F3 run 4500, true height 5300 at h2800 | use original core vScale, not XY distance in selected stock lengths |
| P0 partial roof procurement | h3969 ⇒ F3-03 selected 6010 >6000 | no 38-bill, no partial valid subset, no silent split or stock mode change |
| P0 invalid stale printing | modify r/h/profile before print | old snapshots, cut diagrams and PDF disabled/cleared |
| P0 offcut reuse | tiny F2-08 kept; large removed polygon on same blank | 38 blanks unchanged, all removed `reusable=false`, no bbox-based reuse |
| P0 S11 path regresses | change hardcoded adapter predicates incorrectly | S11 sums/id/print unchanged, original saved supply-mode restored |
| P1 mirror invariance misuse | reflect a↔c, r↔W−r | compare reflected geometry not identical lap under anchored strip origin |
| P1 near-zero edge | F2-08 ~0.036878 m², F4-08 ~0.044241 m² | don't drop sheet or certify mounting; warn about thin tips |
| P1 double removal | source length + finish + polygon trim | each offcut disjoint, `blank=kept+removed` for every blank |
| P1 ID proliferation | ops ID != offcut ID; disjoint cuts may be >1 | stable distinct ID namespace, no claim operations are shop sequence |
| P1 manufactured cut | 6m stock but actual kerf/profile edge unknown | DRAFT UNVERIFIED_PROFILE; no order export |
| P1 technical overload | 83-page Stage18A reference | readable primary 2D and summarized metadata, full appendices kept |
| P1 hidden eave assumption | Stage18B rejects nonzero eave/ridge | visible near buy count / first PDF; `UNSUPPORTED` not auto-zero |
| P1 wrong selected sheet | F2-04 vs F4-05 apex positions unequal | selection across roof/face/source/mark/PDF tied to frozen snapshot |
| P1 accidental S13/S20 support | 4 triangular vs 3 faces and apex roof | still unsupported stock, do not route into S12 adapter |
| P1 source and selected lengths confused | Σ selected S12 130.270m vs 228m stock | display separate with truthful labels |
| P1 numeric false precision | irrational true length, step10 boundary | exact squared predicate for accept/reject; UI marks approximations |
| P2 print grayscale | selected/removed only by color | text IDs, hatch/line semantics in grayscale |
| P2 image authority | PNG used to remeasure roof | UI must use computed frozen polygons; PNG only reference |
| P0 data safety | old Stage13 doesn't understand `supply-mode` | no migration, no real profiles, no release, D1 STOP and D2 protected |
