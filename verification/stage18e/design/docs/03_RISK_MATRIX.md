# 03 RISK MATRIX (priority, stop rules)

- P0 WRONG_ROOF: S20 treated as S11/S12, fourth F4, fake E0–E3 eave, wrong 3/8 edges, or ridge missing. Reject whole snapshot.
- P0 PARTIAL_PURCHASE: one sheet L>6000 yields purchase for remaining faces. Must refuse entire stock draft, never call geometry invalid.
- P0 LEDGER: source polygon/retained offcuts mismatch, missing/duplicate ID, overlap/gap or selectedRunningLength used as purchase. Abort stock draft and print.
- P0 DATA: changed any DTO/IDB/CAS/D1/D2/supply-mode/real user data, stale print, silent new co-cut purchase. STOP and return to Main before broadening.
- P1 SIDE_ORIENTATION: wrong inward axis for F3, inversion or mirror of F2, diagonal has reversed marking. Numeric and visual oracle.
- P1 SCOPE: metal tile, nonzero boundary, end-lap, multipiece, full-width planned pairing and diagonal reuse accidentally activated. Explicit UNSUPPORTED.
- P1 HUMAN: 4th roof panel, microscopic dimensions, 79-page default no clear first page, printed hints about scrolling. Independent screenshot/PDF inspection.
- ORDER BLOCK: kerf, factory SKU lengths, cut permissions, capillary/locking edges, fastening narrow strips, true field measurements and commercial availability UNKNOWN; always UNVERIFIED_PROFILE / no order export.
