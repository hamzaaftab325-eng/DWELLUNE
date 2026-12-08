# Phase 15 — Integration and QA evidence (candidate; not released)

Base: c4c261b5181cf9f678a3fbb25f66bbe80dc98629 (released Phase 14).
All writes targeted isolated loopback QA stores, synthetic identities and data. No production writes, branch creation, commit, push, or external mail. Exact candidate tree and preserved snapshot are recorded in the release handoff, not self-referentially in this file.

## Corrections
- Clamp invalid register page offsets to the last valid page; preserve filters/sort on redirect.
- Parallelize independent dashboard reads and do not load reconciliation for a standard orders register. Remove unrelated order actions from reconciliation.
- Distinguish missing media from load failures and reset failure state for a changed media path.
- Expose latest order email to owner-only CRM and its search without replacing saved contact email.
- Audit successful full order/inventory exports with actor, register and record count, no raw search or customer details. Existing analytics audit retained; template downloads not counted as full exports.

## Executed evidence
- Native PostgreSQL: 21 migrations, 18 transactional SQL suites, 38 Phase 15 assertions. SQL fixtures roll back.
- Native concurrent race on final schema: one successful checkout and 19 stock rejections out of 20 simultaneous unique requests. One debit, zero remaining stock, ten simultaneous idempotent replays with identical result and no additional order/debit.
- Three synthetic lifecycle orders: order of two units gross PKR 2,000 less PKR 200, free delivery, net PKR 1,800; fulfilled/collected then returned and refunded one unit PKR 900; analytics net PKR 900. Cancellation and RTO restore appropriate stock; nine outbox events; duplicate claim acknowledgment rejected. Notification dispatch is a synthetic acceptance in SQL, not real mail.
- Browser purchase: 36 assertions, test order DL-0D0A1E30FB49457B, PKR 1,800, cart persists and clears, orders/CRM/inventory/analytics match, owner CSV and anonymous denial verified. Browser uses a local PGlite API adapter with synthetic Auth sessions and media bytes. The purchase test ran before the final export-audit migration and empty-thumbnail label adjustment; final native SQL covers audit additions and final browser sweep covers final frontend.
- 18 routes x 4 widths (320/375/768/1440) = 72 reflow checks; 36 axe scans at 375/1440, no violations, HTTP 200, no page errors or horizontal overflow. Additional populated checkout/orders/customer screens passed axe in purchase journey. Screenshots captured in QA. No actual assistive-technology test or exhaustive manual WCAG/visual review.
- 47 Phase 14 contracts + 17 Phase 15 contracts pass; ESLint, TypeScript, Next production build, npm audit (0 vulnerabilities) pass. No new app dependencies.
- 5 email templates x 3 widths, MIME and axe pass; HTML escaping, invalid amount rejection, discounted totals pass; no external delivery.
- Encrypted synthetic capture and restore: 1 storage object, 1 Cloudinary fixture, 4 checksums verified. Not a production backup or a production rollback drill.

## Performance
Same small isolated fixture, desktop Chromium, 1440x900, three fresh contexts per page; median. Reduced motion. No assertion about production network or real-user metrics.
| Metric | Baseline | Candidate |
| --- | ---: | ---: |
| Overview TTFB (ms) | 49.7 | 60.3 |
| Orders TTFB (ms) | 26.0 | 22.9 |
| Settings TTFB (ms) | 30.9 | 36.0 |
| Overview LCP (ms) | 340 | 372 |
| Orders LCP (ms) | 260 | 260 |
| Settings LCP (ms) | 220 | 252 |
| Encoded JS (bytes) | 164971 | 164982 |

Orders register data RPC count 2 -> 1, independent requests start together (contract tested). Small-run timings do not establish universal speedup. No blanket indexing changes justified: 70 indexes counted; one-row order lookup EXPLAIN ANALYZE execution 0.063ms; scale and mobile throttled testing incomplete. Native psql process+connection included p95: checkout race 219.10ms, replay 82.13ms, 100 catalog reads at ten workers 163.48ms. Not HTTP production throughput.

## Historical open gates at initial handoff (superseded by continuation below)
15.16 full manual visual review; 15.18 exhaustive loading/error-state verification; 15.20 manual WCAG 2.2 AA; 15.21 actual screen reader and full motion review; 15.22 throttled/mobile and performance budgets; 15.23 representative-scale query/index analysis; 15.25 fresh native auth/session retest; 15.27 real provider failure/recovery coverage; 15.28 monitoring alert and rollback drill; 15.30 independent review and release approval. No claim of 10/10 or all gates passed.
Passed in isolated scope: 15.01–15.15, 15.17, 15.19, 15.24, 15.26 (full register/analytics exports and tested role boundaries), 15.29.
Phase 14 deferred gates remain separate: manual production backup + isolated restoration, nightly backup automation, hosted password recovery/MFA, activation of real production transactional delivery.

## Reproducible source tests
Run storefront tests with node in storefront, then npm run lint, npm run typecheck, npm run build, npm audit. Run sorted migrations and SQL suites on a clean isolated QA database only; then scripts/phase15_concurrency.py --database dwellune_qa_<name> against a clean migrated local instance. Never point these tests at production. Browser adapter and captured evidence are retained in the sandbox snapshot; fixture sessions are not production authentication.

Release: HOLD. Exact candidate requires approval after remaining applicable gates are verified or separately documented and explicitly deferred by the owner.


## Phase 15 continuation — December 8, 2026

Resumed snapshot snap_9xUQ59k3rRmKY2SIvJydQUTswAZ2; initial candidate tree b93056efd83a33346cb75d714c0fd1fa84b08c4d and released base c4c261b5181cf9f678a3fbb25f66bbe80dc98629 were verified. Main remained at the released SHA. No production writes, mail, deployment, branch or commit.

### Corrections and evidence
- SMTP fault test identified a true ambiguity: Nodemailer reported a connection failure after the SMTP server had received DATA, and the old policy permitted a retry. Restrict retries to explicit temporary SMTP rejections; ambiguous network failures fail closed. Updated the prior contract and added tests/phase15-smtp-faults.mjs: actual loopback SMTP 451, 550, dropped connection after DATA, and acceptance all pass. Existing SQL queue tests cover backoff, leases, retries, and uncertain delivery not reclaimed.
- Catalog: 250 synthetic products, 500 variants, 5,000 orders and 1,000 contacts, native PostgreSQL. Guest listing EXPLAIN ANALYZE 571.724 -> 21.195 ms; buffer hits 96,272 -> 6,642. Private read-only projection helper retains canonical publication predicate, active variant and inventory existence conditions, category filter, media, sorting and pagination. Public wrapper remains SECURITY INVOKER; private SECURITY DEFINER helper uses empty search_path, restricted execution and explicit public projection, never inventory quantities. Five guest response comparisons (sorts, category, missing category, deep page) byte-identical. No production index or catalog writes. Authenticated mixed workload 48 queries/8 workers p95 2,117.56 -> 410.94 ms; p50 103.74 -> 118.395 ms. Catalog sequential median 475.56 -> 27.88 ms. Other sequential query medians varied. Read benchmark data seeded synthetically, not a lifecycle simulation.
- Thumbnail: an actual early 404 before hydration bypassed the React onError handler. Added hydration ref check for already-completed broken images, retained path-scoped failure state. Final build browser verifies missing vs failed labels and changed featured media path successfully decodes.

### Reverified exact application/schema
- 22/22 native migrations; 18/18 SQL suites; retained 38 integration assertions; final stock race 20 requests/1 success/19 rejects, 10 identical retries, no duplicate order/debit. P95 195.97 ms checkout, 51.85 ms replay, 86.83 ms 100 catalog reads.
- Phase 14 contracts 47/47 (one assertion updated to reflect safer SMTP behavior); Phase 15 contracts 17/17; actual SMTP protocol 4/4. Final source lint, TypeScript and production build pass. npm audit zero vulnerabilities. Final image correction built after the SMTP/catalog fixes (same final schema).
- Exact final browser purchase (supersedes earlier order references): DL-6E64019B752C476A, PKR 2,000 merchandise less 200, free delivery, PKR 1,800 COD; 36/36 assertions. Another order had its response intentionally dropped after acceptance; retry reused same request key and created no extra order. 13/13 targeted UI failure/recovery assertions, including loading, delivery retry, invalid input focus, retained data, missing vs broken image; new-product axe clean. Full order and inventory CSVs each created a correct audit event, anonymous inventory export denied; exactly two orders after the deliberate lost-response scenario. Same final schema worked with released base build, then candidate again; both existing order and catalog readable, row count preserved. Final separate thumbnail/navigation check 5/5, including changed featured path, 640px reflow (viewport equivalent of 200% zoom on 1280px), mobile menu axe and restored focus. Early thumbnail tests and one selector timed out; diagnosed hydration race, fixed and retested with a correct selector.
- No new dependencies. Browser uses local PGlite fixture API and synthetic sessions; actual Auth test separately used native GoTrue and PostgreSQL. No real customer information or external message.

### Mobile lab — exact final build
375x812, 4x CPU throttle, 150 ms latency, 200,000 bytes/s download, 93,750 bytes/s upload; 3 cold contexts per route, reduced motion. Small fixture, no field metrics.
| Route | LCP median (range), ms | CLS median | TBT median, ms |
| --- | --- | --- | --- |
| Overview | 676 (652–680) | 0.0005 | 213 |
| Orders | 632 (624–636) | 0.0024 | 149 |
| Settings | 712 (696–728) | 0.0003 | 207 |
Six actual mobile menu interactions under 4x CPU: 88, 40, 64, 40, 56, 40 ms browser Event Timing durations. Reduced-motion preference verified and menu open/close behavior passed. These are local lab observations, not p75 field INP or a guarantee for every route/device.

### Ten outstanding checkpoints: current disposition
| Checkpoint | Result | Evidence / remaining limitation |
| --- | --- | --- |
| 15.16 design system | Blocked | Visually inspected rendered desktop Overview, Orders and Customers, mobile Overview and checkout: coherent cream/gold identity, hierarchy and controls; previous 18-route responsive checks retained. Complete manual visual acceptance across every route/state and tablet has not been performed. |
| 15.18 UI states | Passed (isolated core flows) | Final 13/13 targeted UI checks including empty checkout/products, delayed delivery, network failure/retry, validation focus, lost response/idempotency, retained fields, confirmation/cart clearance, broken and missing images; final separate path-change check passes. This does not claim every possible state permutation. |
| 15.20 WCAG 2.2 AA | Blocked | Prior 36 axe scans clean; final populated checkout/orders/customer, new product and open menu automated checks clean; keyboard focus and reflow tested. Full manual criterion-by-criterion conformance and real assistive-technology review not established. |
| 15.21 keyboard, screen reader, motion | Blocked | Keyboard dialogs, Escape, focus restoration, checkout invalid-field and confirmation focus, reduced-motion preference, mobile menu six event timings verified. No real screen reader available in sandbox; accessibility tree/axe not a substitute. |
| 15.22 frontend performance | Passed (bounded lab) | Nine exact final cold mobile runs and six menu interactions above. TBT still 149–213 ms median; no field INP claim. Prior desktop before/after and JS measurements retained; no claim of improvement for every route. |
| 15.23 database/API optimization | Passed (isolated scale) | Catalog query and equivalent response benchmark above, representative native 48-request mixed workload, indexed customer-phone and order-date plan inspection, full migration/regression and concurrency pass. No production latency claim. |
| 15.25 Auth/MFA/RLS | Passed (native isolated) | Fresh real GoTrue local Auth against Phase 15 schema: disposable owner, sign-in, actual local recovery SMTP/PKCE/reset, old password rejected, invalid TOTP rejected, AAL1 denial/AAL2 success, backup factor and primary removal. Final native SQL role boundaries and previous session contracts pass. Hosted password recovery/MFA separately deferred; no claim of hosted session acceptance or immediate revocation of already-issued JWTs. |
| 15.27 provider failure/recovery | Passed (isolated tested paths) | Four real loopback SMTP protocol outcomes, durable retry/lease tests, lost checkout response recovery, delivery network fault and thumbnail fault/recovery. External Cloudinary/provider outages not induced; production mail remains off. |
| 15.28 monitoring/recovery/rollback | Blocked | Unauthorized/wrong scheduler requests 403; authorized synthetic configuration failure 503 and processed=0, no-store; no real send. Isolated known-good base application rebuilt and switched against final migrated schema, then candidate again; order/catalog and two-order count preserved. Retained verified synthetic encrypted restore. Actual alert delivery/persistent monitoring not demonstrated; no production Vercel rollback performed. |
| 15.30 independent review/release | Blocked | Separate design, commerce/security and QA review passes by same assistant; no independent reviewer/subagent exposed for this task. Exact release approval not requested because gates remain. |

Current acceptance: 25 Passed (bounded isolated scope), 0 currently known failed tests in the completed acceptance set, 5 Blocked. Prior 20 passed retained; new five passes 15.18, 15.22, 15.23, 15.25, 15.27. Historical failed attempts above are not hidden; unresolved broader gates prevent a 10/10 or complete WCAG claim. Full manual review and alert delivery are engineering/environment gaps, not requests for owner credentials. Actual screen-reader testing and a separate reviewer require an environment/person capable of those checks. No owner action to approve production at this stage.

### Phase 14 deferrals (unchanged)
Manual production backup and verified isolated restoration; automated nightly backup; hosted password recovery and MFA; production transactional email activation. None silently waived or marked passed. No Phase 16 work.

### Evidence retention
New source SMTP regression and catalog migration are in the candidate. Sanitized continuation logs and reproducible local fixture scripts are retained in sandbox /tmp/dw15-closure-evidence. Candidate Git tree and snapshot are recorded in the handoff, not embedded self-referentially in this document.
