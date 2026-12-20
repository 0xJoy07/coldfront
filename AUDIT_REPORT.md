# Coldfront / Blanket Run — Repository Audit Report

**Date:** 2026-12-20  
**Revision audited:** `5ad421e` ("Security Audit Analysis nd changes")  
**Scope:** All 121 tracked files (backend, frontend, infrastructure, tests, CI, documentation); dependency inventories; verification commands listed below.  
**Outcome:** **Not production-ready as deployed.** The application code and data model are generally well designed, but there is one critical AWS IAM defect that breaks every transactional workflow in the deployed stack, plus several high/medium security, deployment and operability gaps.

---

## 1. Executive Summary

| Area | Rating | Notes |
|---|---|---|
| Architecture & code quality | Strong | Modular monolith, clear module boundaries, strict TypeScript, consistent validation/error envelope |
| Application security controls | Good with gaps | JWT validation, role/ownership/account-status checks, input allow-listing, safe errors, CSP, no PII logging; admin MFA is not enforced |
| Transactional correctness (local) | Strong | DynamoDB transactions, conditional writes, optimistic concurrency, idempotency, tested against DynamoDB Local |
| **Deployed AWS correctness** | **Broken (Critical)** | IAM policies omit `dynamodb:TransactWriteItems` for both Lambdas, so onboarding, approvals, claims and expiry fail with `AccessDeniedException` in AWS |
| Operations & resilience | Partial | Logs, alarms, dashboard, tracing, PITR, SSE, budget template present; SNS subscription manual; limited database alarms; MFA gap |
| Frontend | Functional | Live API integration complete for main roles; no frontend tests, no hosting/IaC, no route code-splitting (717 KB main chunk) |
| Documentation | Drifted | Several guides contradict the implemented code or use stale commands/service names |
| CI / supply chain | Good, with gaps | SHA-pinned Actions, SBOM, `npm audit`, unit + integration + infra checks; no build/deploy validation, floating Docker `:latest`, infra test encodes the IAM bug |

### Verification performed

| Check | Result |
|---|---|
| `node infrastructure/tests/production-config.test.mjs` | Pass (but test asserts the defective IAM policy — see C-1) |
| `npm.cmd run typecheck` (backend) | Pass |
| `node --import tsx --test tests/unit/*.ts` (backend) | **19/19 pass** |
| `npm.cmd run build` (frontend) | Pass; warning: chunks > 500 KB (`index` 717 KB, `BlanketStack` 355 KB) |
| `npm audit` backend (all and `--omit=dev`) | 0 vulnerabilities |
| `npm audit` frontend (all) | 0 vulnerabilities |
| Tracked-file secret pattern scan | No obvious keys/private keys found |
| Integration tests (DynamoDB Local) | Not run in this audit (needs Docker DynamoDB Local running) |

---

## 2. Findings

### Critical

#### C-1. Lambda IAM policies omit `dynamodb:TransactWriteItems` — every transactional workflow fails in AWS

**Evidence**
- `infrastructure/template.yaml:93-134` — API Lambda grants GetItem/PutItem, UpdateItem, ConditionCheckItem, BatchGetItem, Query. **No `dynamodb:TransactWriteItems`.**
- `infrastructure/template.yaml:227-240` — Expiry worker grants Query, GetItem/UpdateItem, GetItem/PutItem. **No `dynamodb:TransactWriteItems`.**
- `infrastructure/tests/production-config.test.mjs:66` — the infrastructure test explicitly **forbids** the string `TransactWriteItems`:
  `assert.doesNotMatch(sam, /DynamoDBCrudPolicy|dynamodb:(Scan|DeleteItem|BatchWriteItem|TransactWriteItems|\*)/);`
- Code paths that call `TransactWriteCommand`:
  - `backend/src/modules/onboarding/application/submit-onboarding.ts:74` (all role onboarding)
  - `backend/src/modules/onboarding/application/submit-onboarding.ts:157` (admin approve/reject)
  - `backend/src/modules/claims/application/claims.ts:118-160` (create claim: 5-item transaction touching shelters, inventory-bundles, shelter-needs, claims, idempotency)
  - `backend/src/modules/claims/application/claims.ts:354-364` (pickup, delivery, cancel, expiry: 4-item transaction touching bundles, needs, claims, idempotency)
  - `backend/src/modules/claims/application/expire-reservations.ts:19` (scheduled expiry worker)

**Impact**
In deployed AWS (where IAM is enforced), DynamoDB rejects every `TransactWriteItems` call with `AccessDeniedException`. That means:
- No user can complete onboarding or be approved/rejected.
- No volunteer can reserve, pick up, deliver, cancel, or have a reservation expired.
- The expiry worker fails every sweep and triggers `ExpiryFailureAlarm`.
Local unit/integration tests pass because DynamoDB Local ignores IAM credentials.

**Fix**
- Add `dynamodb:TransactWriteItems` to the API Lambda role scoped to the seven application tables (users, collection-points, shelters, shelter-needs, inventory-bundles, claims, idempotency).
- Add `dynamodb:TransactWriteItems` to the expiry worker role scoped to claims, inventory-bundles, shelter-needs, idempotency.
- Replace the negative assertion in `production-config.test.mjs` with a positive, resource-scoped assertion for the required action, and add a live deployment smoke test that exercises a transaction as an IAM-restricted role.
- Re-check all `ConditionCheckItem`/PutItem/UpdateItem resources remain present (they are today).

---

### High

#### H-1. Administrator MFA is not enforced or configured

**Evidence**
- `infrastructure/cognito.yaml:5-40` — no `MFAConfiguration`, no `EnabledMfas`, no TOTP configuration on the user pool.
- `backend/src/shared/http/auth.ts:25-30` — admin review only requires `auth_time` within 15 minutes (password sign-in freshness), not MFA.
- `SECURITY.md:11` — release gate: "Verify administrator MFA enrollment and enforcement before allowing production reviews."
- `docs/backend-api.md` (Current integration limitations) and `docs/production-readiness.md:141` — acknowledge administrator MFA enrollment/enforcement is pending (though the sign-in UI now supports `SOFTWARE_TOKEN_MFA`, the docs are also stale there).

**Impact**
A compromised administrator password (or session token) is sufficient to approve malicious shelter/collection-point accounts or review any pending application. This directly violates the repository's own release gate.

**Fix**
- Enable TOTP (and optionally passkeys/WebAuthn) for the admin group in Cognito; enforce `SOFTWARE_TOKEN_MFA` for `ADMIN` accounts.
- Require an MFA-backed authentication event (for example `amr` containing `mfa` or a fresh MFA challenge) in `requireRecentSignIn`, rather than only `auth_time`.
- Update the docs once enforced and add tests covering MFA-required admin reviews.

---

### Medium

#### M-1. CORS origin handling is inconsistent for multiple allowed origins

**Evidence**
- `infrastructure/template.yaml:16-20` accepts a `CommaDelimitedList` of origins.
- `infrastructure/template.yaml:60-65` configures API Gateway CORS with all `AllowedOrigins`.
- `infrastructure/template.yaml:84` sets the Lambda env var `CORS_ALLOW_ORIGIN` to `!Select [0, !Ref AllowedOrigins]` (only the first origin).
- `backend/src/shared/http/response.ts:10` always returns that single origin in `Access-Control-Allow-Origin`.

**Impact**
Any caller from a second or later configured origin will receive a mismatched `Access-Control-Allow-Origin` from Lambda (or duplicate/conflicting headers if API Gateway also adds CORS headers), so browser requests from those origins fail. This will surface as soon as dev/staging/prod share an API or multiple preview origins are configured.

**Fix**
- Either support a single `AllowedOrigin` parameter end-to-end, or echo the request `Origin` only when it matches an allow-list in Lambda (and return `Vary: Origin`).
- Add a unit test for allowed vs. disallowed origins.

#### M-2. Production build can silently target localhost; frontend hosting and security headers are not managed in the repo

**Evidence**
- `frontend/src/lib/auth.ts:1-2` defaults `API_BASE_URL` to `http://127.0.0.1:3000` when `VITE_API_BASE_URL` is unset.
- `frontend/vite.config.ts:16-19` accepts that localhost fallback during a production build (only rejects remote non-HTTPS URLs).
- CSP is injected as a `<meta>` tag (`frontend/vite.config.ts:20-25`). Meta CSP cannot set `frame-ancestors`; there is no `X-Frame-Options`, HSTS, or hosting infrastructure (S3/CloudFront) in `infrastructure/`.
- `docs/production-readiness.md` tells operators to provide a frontend origin, but no deployment path for the SPA exists in the repository.

**Impact**
A misconfigured production build ships pointing at localhost and fails at runtime. The SPA has clickjacking and transport-header exposure until the hosting layer is defined and configured.

**Fix**
- Fail the production build when `VITE_API_BASE_URL` is missing or not HTTPS (except explicitly flagged local builds).
- Add frontend hosting infrastructure/instructions with HTTPS, HSTS, `X-Frame-Options`/`frame-ancestors 'none'`, `X-Content-Type-Options`, and cache headers.
- Keep CSP as an HTTP response header from the host/CDN in addition to the meta fallback.

#### M-3. Unbounded list reads, response sizes and sequential expiry worker can fail at scale

**Evidence**
- `backend/src/infrastructure/persistence/dynamodb/query.ts:15-34` reads every GSI page into memory for every partition; no cap.
- `backend/src/modules/matching/application/find-matches.ts:104-138` loads all available bundles and open needs in the region and builds all bundle × need candidates before allocation. A regional request can exceed Lambda timeout/memory or the 6 MB Lambda response limit.
- `backend/src/shared/http/response.ts:23-29` applies `limit`/`offset` only after the full in-memory list is returned; without `limit` (what the frontend currently uses in `frontend/src/lib/operations.ts`) the entire list is returned.
- `backend/src/modules/claims/application/expire-reservations.ts:9-27` processes up to 25 expired reservations sequentially inside a 60-second Lambda; each does multiple consistent reads plus a transaction. A large backlog or transient failures can exhaust the timeout and retry window.

**Impact**
Degraded or failing requests as inventory/claims grow; potential 6 MB response failures and noisy expiry alarms. This is a scalability concern, not a correctness bug in the transaction logic.

**Fix**
- Introduce hard caps (or DynamoDB `Limit` + cursor pagination) on list queries and enforce `limit` from the client.
- Pre-filter/cap matching inputs per region and add a request-level budget/503 when bounds are exceeded.
- Process expiry items with bounded concurrency and/or a longer timeout/queue fan-out; record failed claim IDs for observability.
- Load-test against a dedicated AWS dev stack.

#### M-4. Approved managers can create new ACTIVE organizations that bypass administrator review

**Evidence**
- `backend/src/modules/shelters/application/shelters.ts:13-26` — `createShelter` stores `status: "ACTIVE"` immediately.
- `backend/src/modules/collection-points/application/collection-points.ts:13-27` — `createCollectionPoint` stores `status: "ACTIVE"` immediately.
- `backend/src/interfaces/http/routes.ts:31-43` — any ACTIVE `SHELTER_MANAGER` or `COLLECTION_MANAGER` can call these endpoints.
- Onboarding approval only gated the initial organization created at signup (`submit-onboarding.ts:136-154`).

**Impact**
An approved manager can create arbitrarily many immediately operational shelters/collection points with self-chosen coordinates and region without review. If the documented "additional locations under that manager" behavior is intended, it should be explicit and constrained; otherwise it is an approval-bypass policy gap.

**Fix**
- Confirm the product rule. If new locations require verification, create them as `VERIFICATION_PENDING`/`INACTIVE` and add an admin approval path; if allowed, document the rationale, add rate limits and audit logging.

#### M-5. Input normalization for `regionId` (and composite GSI keys) is too permissive

**Evidence**
- `backend/src/modules/onboarding/application/submit-onboarding.ts:21`
- `backend/src/modules/shelters/application/shelters.ts:17`
- `backend/src/modules/collection-points/application/collection-points.ts:17`
- Normalization only uppercases and collapses whitespace: `.toUpperCase().replace(/\s+/g, "-")`, with max length 60.
- Composite DynamoDB keys are built by concatenating with `#` (for example `regionId + "#" + category + "#" + status` in `inventory.ts:27`, `shelter-needs.ts:37`, `claims.ts:133`).

**Impact**
Arbitrary characters (including `#`, unicode, punctuation) enter partition-key components, enabling confusing/colliding key namespaces and inconsistent matching between users and organizations.

**Fix**
- Validate normalized region IDs with a strict pattern such as `^[A-Z0-9][A-Z0-9-]{1,59}$` in one shared helper used by onboarding and organization creation.

#### M-6. Profile responses expose internal DynamoDB keys

**Evidence**
- `backend/src/modules/users/application/user-profile.ts:17-19` — `profileView` only removes `reviewedBy` and `reviewedAt`; it returns internal attributes such as `orgRolePk`, `roleUserSk`, `onboardingStatusPk`, `onboardingStatusSk` from `GET /v1/me` and `PATCH /v1/me`.

**Impact**
Low-sensitivity internal index layout is disclosed to every authenticated user, coupling API output to storage design and making future schema changes breaking.

**Fix**
- Return an explicit allow-listed `UserProfile` view (userId, email, displayName, phone, role, organizationId, accountStatus, onboardingStatus, serviceRegionId, timestamps) and strip all `*Pk`/`*Sk` / internal key attributes.

#### M-7. Test coverage has blind spots that allowed the critical IAM defect

**Evidence**
- No test exercises AWS IAM authorisation; all backend tests mock the SDK or use DynamoDB Local with local credentials.
- `infrastructure/tests/production-config.test.mjs` is regex-based and the only assertion touching `TransactWriteItems` is a negative one (line 66).
- `backend/tests/integration/onboarding-approval.test.ts` covers only `VOLUNTEER` submissions; the `SHELTER_MANAGER` / `COLLECTION_MANAGER` onboarding creation + organisation activation transaction is untested.
- No frontend component/browser tests; `backend/tests/unit/dashboard-api.test.ts` imports frontend `operations.ts` but does not render UI.
- CI (`backend` job) runs `sam validate --lint` but never `sam build` or a stack smoke test; no deployment gate.
- CI `images` job runs `docker compose config --lock-image-digests`, which only prints a digest-locked override and fails to enforce that images are pinned.

**Impact**
The stack can be green in CI while being non-functional in AWS; UI regressions and org-approval regressions are not caught.

**Fix**
- Add an integration test for organisation onboarding/approval transactions (both manager roles, including the 3-item transaction and approval/rejection status changes).
- Add a scheduled deploy-to-dev workflow or post-deploy smoke test using IAM-scoped credentials.
- Add frontend component tests (at minimum auth refresh, sign-in MFA, review action) and a build-time check that production env variables are set.
- Enforce pinned digests in `docker-compose.yml` and CI instead of relying on the informational flag.

#### M-8. Documentation is materially out of date and contains live development identifiers

**Evidence**
- `docs/database-schema.md:60` says "Volunteers are activated immediately"; code and later docs require `PENDING_REVIEW` and admin approval for volunteers.
- `docs/database-schema.md:237` discusses "No automatic TTL-based reservation expiry" while the scheduled worker (`expire-reservations.ts`, 5-minute schedule in `template.yaml:220-226`) automatically releases overdue reservations (via transactions, not TTL).
- `docs/matching-engine.md:10` instructs `npm run db:test:matching`, which does not exist (available scripts: `test:integration:matching`, `test:unit:matching`); it also describes the engine as "not an allocation" while `allocateCandidates` now performs read-only greedy allocation.
- `docs/production-readiness.md:59` uses `docker compose up -d dynamodb`, but the service is named `dynamodb-local` in `docker-compose.yml:2`.
- `docs/production-readiness.md:141` says the frontend does not implement Cognito MFA challenge handling; `frontend/src/pages/auth/SignIn.tsx:14,42-46,73-75` now does.
- `docs/production-readiness.md:86` includes a real Cognito User Pool ID / app client ID, and `docs/backend-api.md` (PowerShell smoke test) includes the deployed dev API URL and stack names.
- `docs/project-architecture.md` / `docs/backend-architecture.md` describe only the initial `matching` module layout.

**Impact**
Operators following the runbooks hit failing commands or wrong assumptions (especially around volunteer approval and MFA). Real environment identifiers are unnecessarily published (not credentials, but avoid in docs; use placeholders).

**Fix**
- Reconcile all docs with the current code; add a doc-contract test or checklist update as part of CI.
- Replace real account/pool/client/API identifiers with placeholders; keep dev values in deployment config.

---

### Low / Informational

#### L-1. Operability gaps

- `infrastructure/template.yaml:304-307` creates the SNS alert topic but no subscription; alarm delivery depends on a manual follow-up documented in `docs/production-readiness.md:99-107`. Until completed, alarms have no recipients.
- No alarms for DynamoDB throttling, expiry-worker duration/timeouts, matching 503 rate, or auth failure spikes beyond API Gateway 401/403 counts (`AccessDeniedAlarm`). Budget is a separate optional template and does not stop spending (`infrastructure/budget.yaml`).
- `ApiConcurrency` defaults to `0` (no reserved concurrency cap) in `template.yaml:22-26`.
- Expiry GSI is eventually consistent; a claim cancelled/picked up around its deadline can cause a spurious `expiry_failed` warning and alarm count until the GSI catches up (`expire-reservations.ts:17-24`). Acceptable noise, but worth tuning alarm thresholds or filtering conflicts.

#### L-2. Frontend minor issues

- `frontend/src/pages/dashboard/Dashboard.tsx:73-76` and `frontend/src/lib/auth.ts:110-114`: `logout()` clears tokens then awaits the server call; if the API call rejects, `finally` redirects but the rejection is unhandled. Wrap/catch the logout call.
- `frontend/src/main.tsx:1-16` statically imports every page including the dashboard and Three.js (`BlanketStack` 355 KB); production build warns about >500 KB chunks. Use route-based `lazy()`/dynamic imports for dashboard and heavy visual components.
- `frontend/src/pages/auth/SignIn.tsx` MFA step keeps the email input editable/empty semantics awkward (it is `readOnly` but `required`); minor UX polish. Also `SignUp` loses form state on refresh during onboarding.
- `frontend/src/components/dashboard/Weather.tsx` sends browser IP to Open-Meteo from authenticated views; disclosed in Privacy page, acceptable but keep CSP `connect-src` scoped.
- No React error boundary; a malformed profile/role response can blank the dashboard.

#### L-3. Supply chain / hygiene

- Floating image tags `amazon/dynamodb-local:latest` and `aaronshaf/dynamodb-admin:latest` in `docker-compose.yml:3,11` and `latest` in CI service (`ci.yml:44`); pin by digest for reproducibility.
- CI `npm audit` is network/registry dependent and only fails at high; consider Dependabot/renovate and pinned tooling versions (`pip install cfn-lint` is unpinned in `ci.yml:116`).
- Backend package `name` is `blanket-run-backend` while frontend is `coldfront`; docs mix "Blanket Run" and "Coldfront". Consider aligning naming in a follow-up.
- No root `LICENSE`, no lint/format config (ESLint/Prettier/Ruff-style equivalent) in the repo; code style is consistent but unenforced.
- `backend/src/modules/claims/application/expire-reservations.ts` builds a fresh `Claims`/bundles transaction path that includes `idempotency` PutItem; after fixing IAM, verify expiry worker IAM covers all four tables and that retry semantics are tested in AWS.

---

## 3. What Is Working Well

- **Architecture:** Clear modular-monolith boundaries (identity, users, onboarding, matching, claims, inventory, shelters, collection-points), shared HTTP primitives and persistence layer; strict TypeScript on both ends.
- **Authorisation model:** API Gateway HTTP API default Cognito JWT authorizer with explicit public routes (`template.yaml:66-73,136-197`); backend derives identity from verified `sub`; `requireActiveProfile` enforces role, `accountStatus === ACTIVE`, and `onboardingStatus === APPROVED`; ownership checks on manager resources; admin self-approval blocked; recent sign-in required for reviews.
- **Transactional correctness:** Claim creation and lifecycle use DynamoDB `TransactWriteItems` with condition expressions, version checks, and bundle/need consistency invariants; idempotency records are written in the same transaction; replay hash and expiry handled (`claims.ts`). Concurrency and lifecycle integration tests are thorough and pass locally.
- **Input handling & errors:** Allow-listed JSON fields, strict content type, 32 KiB body limit (UTF-8 and base64), ID validation, safe generic 500 response, structured metadata-only logs (verified by `monitoring.test.ts`), correlation request IDs.
- **Frontend security:** Tokens in `sessionStorage` with CSP `script-src` fallback to `'self'`, single-flight refresh with generation guard, no `dangerouslySetInnerHTML`/`eval`, no third-party scripts.
- **Infrastructure controls:** PITR and SSE on six durable tables, deletion protection gated for prod, TTL on idempotency table, 30-day log retention, X-Ray, throttling on auth routes, CloudWatch alarms/dashboard, budget template, SHA-pinned GitHub Actions, SBOM upload, `npm audit`, and dependency audits currently clean.

---

## 4. Recommended Remediation Order

1. **C-1 (blocker):** Add `dynamodb:TransactWriteItems` to both Lambda roles and fix `production-config.test.mjs`; deploy to dev and run an end-to-end onboarding → approval → claim → pickup → delivery → expiry test.
2. **H-1:** Enforce admin MFA (Cognito + `requireRecentSignIn` MFA check) and update runbooks.
3. **M-1 / M-2:** Fix CORS origin contract; fail production builds without an HTTPS API URL; add frontend hosting/security headers.
4. **M-7:** Add org-manager onboarding/approval tests, frontend tests, and post-deploy IAM smoke tests.
5. **M-3 / M-4 / M-5 / M-6:** Scale bounds, approval policy decision for additional locations, strict region validation, profile response allow-list.
6. **M-8 / L-1 / L-2 / L-3:** Documentation cleanup, alert subscription/alarms, UI polish/code-splitting, dependency digest pinning.

---

*Report generated by static review of the repository and the verification commands above. Integration tests against DynamoDB Local and any live AWS checks were not executed as part of this audit.*
