# RoofCalc BAZIS: server password gate

2026-11-20 14:20 +05:00. **DEPLOYED + LIVE VERIFIED (LIMITED)**, GitHub issue #1.

Stable URL: https://roofcalc-web-test-20261120.pages.dev/ . HTTP Basic username: `bazis`; use the password specified by the owner. The password is stored only as the production Pages encrypted Secret `BAZIS_PASSWORD`, not in source, this report or QA fixtures.

## Changed

- Same existing Cloudflare Pages project, production branch `main`, deployment `8eac9b97-45c8-4eb3-8f58-de6f2cea6ee5`; no GitHub automation.
- Added the accepted root `_worker.js` from `codex/bazis-password-gate-20261120`, commit `5a0d60d7f1fd5efa99fea9d05500a69f29afd42b`. Worker bytes unchanged, Git blob `dde76d42b929e1dddf229d2fae6b926ee1ff170a`.
- Retained all 92 approved static snapshot files unchanged. The worker checks every request before forwarding to `env.ASSETS.fetch`, returns 401 for missing/wrong credentials and 503 if the secret/assets binding is missing.
- Runtime switched from Fail open to **Fail closed**; UI also displayed Fail closed for Preview. Free-limit exhaustion must not expose static files. This setting was inspected, not tested by exhausting the quota.
- Local documentation updated. No app/math/project-store code, existing projects, Original, Desktop, Studio, keys, other sites or release gates changed. No commit/push/merge or GitHub Actions in this task.

## Focused verification

- Existing legitimate Wrangler OAuth session and `pages:write` scope; no new login/token/account/payment plan. Pinned official Wrangler 4.165.0 deployed the worker and snapshot. Secret submitted through stdin with echo disabled.
- Synthetic local checks: unauthenticated and wrong password do not reach assets, valid synthetic credentials do, missing secret fails closed.
- Live `/`, `/lab/`, `/lab/full-draft.mjs`: anonymous and wrong credentials **401** with Basic challenge and `no-store`. Correct credentials: root **302** to `/lab/`; HTML and JS **200**, equal approved snapshot bytes, existing CSP retained.
- New deployment-specific hostname `8eac9b97.roofcalc-web-test-20261120.pages.dev`: HTML and JS **401** without authentication.
- The alias derived from the actual production branch, `main.roofcalc-web-test-20261120.pages.dev/lab/full-draft.mjs`, returned **404**. Deployment inventory contains two production deployments and no preview deployment; unknown externally configured aliases were not assumed absent.
- Clean temporary Chrome profile, HTTPS Basic authentication: app opens from root; one S19 MP20 / STANDARD_6000 smoke gives **22 sheets / 132m / 151.8m²**. Synthetic project ID and dimensions persist after reload; no page errors. `DRAFT + UNVERIFIED_PROFILE`, order-export stop retained. No repeated PDF/full matrix tests; code and snapshot unchanged.
- Local evidence (ignored, not uploaded): `verification/github-sync/bazis-gate-20261120/local-check.json`, `live-check.json`, `authenticated-s19.jpg`, `cloudflare-fail-closed.jpg`, plus generic preparation/QA scripts without the real password.

## Remaining exposure / owner next step

**Old immutable deployment is still public:** `5b53dbe5.roofcalc-web-test-20261120.pages.dev`. Its `/lab/` and `/lab/full-draft.mjs` both returned **200 without authentication**. The issue explicitly says to list old bypasses without deleting deployments or taking risky actions, so it was preserved. The current stable URL is protected; the entire published snapshot cannot be called fully private while this old copy remains accessible. Recommended next action: owner-authorized deletion of that old deployment. Already downloaded copies cannot be revoked.

Projects remain local to each browser/device; this gate adds no RoofCalc accounts or synchronization. Owner phone/native browser acceptance was not performed. `RELEASE_STOP`, `ORDER_EXPORT_STOP`, `PUBLIC_RELEASE_STOP` remain. STOP after handoff.
