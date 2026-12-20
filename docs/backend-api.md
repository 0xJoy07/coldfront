# Authentication, onboarding and API

Blanket Run uses one Cognito User Pool, one API Gateway HTTP API and one Node.js Lambda. Cognito authenticates users; the existing DynamoDB `Users` table is authoritative for application roles, organization membership and account status.

## Cognito setup

The repository includes `infrastructure/cognito.yaml`. It creates:
- An email-based User Pool with email verification.
- A public web app client (no client secret).
- Password policy: at least 10 characters, uppercase, lowercase, number and symbol.
- User/password authentication and refresh-token support.

Deploy it once in the AWS region used by the API:

```powershell
aws cloudformation deploy --template-file infrastructure/cognito.yaml --stack-name blanket-run-cognito-dev
$outputs = aws cloudformation describe-stacks --stack-name blanket-run-cognito-dev --query "Stacks[0].Outputs" | ConvertFrom-Json
$poolId = ($outputs | Where-Object OutputKey -eq "CognitoUserPoolId").OutputValue
$clientId = ($outputs | Where-Object OutputKey -eq "CognitoAppClientId").OutputValue
Write-Host "User Pool: $poolId"
Write-Host "App Client: $clientId"
```

The app client intentionally has no secret because it is used by a public browser application. The backend calls Cognito's public User Pool API using that app client ID; no AWS credentials are embedded in the frontend.

## API deployment

Deploy the existing DynamoDB schema (including the new Users onboarding-status GSI) and then deploy the API:

```powershell
aws cloudformation deploy --template-file infrastructure/dynamodb.yaml --stack-name blanket-run-dynamodb-dev --parameter-overrides Environment=dev
sam validate --lint --template-file infrastructure/template.yaml
sam build --template-file infrastructure/template.yaml
sam deploy --guided
```

For SAM parameters, use the User Pool ID and app client ID from the Cognito stack outputs. Keep `Environment` consistent with the DynamoDB stack. Set `AllowedOrigins` to the exact frontend origin(s).

The Lambda receives `COGNITO_REGION` and `COGNITO_APP_CLIENT_ID` from the SAM template. It uses its execution role for DynamoDB access. Cognito User Pool calls are public Cognito API operations and do not require Lambda IAM permissions.

## Routes

### Public authentication routes

| Method | Path | Purpose |
|---|---|---|
| POST | `/v1/auth/register` | Submit sign-up request without disclosing whether an email already has an account |
| POST | `/v1/auth/confirm` | Verify email using Cognito code |
| POST | `/v1/auth/resend-code` | Resend email verification code |
| POST | `/v1/auth/login` | Authenticate and return ID/access/refresh tokens |
| POST | `/v1/auth/refresh` | Refresh ID/access tokens |
| POST | `/v1/auth/forgot-password` | Start password reset |
| POST | `/v1/auth/reset-password` | Complete password reset |

### Authenticated routes

| Method | Path | Authorization | Purpose |
|---|---|---|---|
| POST | `/v1/auth/logout` | Cognito JWT | Revoke the current Cognito session |
| GET | `/v1/me` | Cognito JWT | Return Cognito identity and DynamoDB profile |
| PATCH | `/v1/me` | Cognito JWT | Update display name or phone |
| POST | `/v1/collection-points` | Active COLLECTION_MANAGER | Register an additional collection point |
| GET | `/v1/collection-points` | Active COLLECTION_MANAGER | List owned collection points |
| POST | `/v1/inventory` | Active COLLECTION_MANAGER | Create an available inventory bundle |
| GET | `/v1/inventory` | Active COLLECTION_MANAGER | List owned bundles; optional collectionPointId filter |
| GET | `/v1/inventory/{bundleId}` | Active COLLECTION_MANAGER | Read an owned bundle |
| GET | `/v1/matches` | Active VOLUNTEER | Find ranked, allocation-aware bundle recommendations in the volunteer service region |
| POST | `/v1/claims` | Active VOLUNTEER | Atomically reserve a whole bundle against a shelter need; requires Idempotency-Key |
| GET | `/v1/claims` | Active VOLUNTEER | List the authenticated volunteer's claims |
| POST | `/v1/shelters` | Active SHELTER_MANAGER | Register an additional shelter |
| GET | `/v1/shelters` | Active SHELTER_MANAGER | List owned shelters |
| POST | `/v1/shelters/needs` | Active SHELTER_MANAGER | Create a need for an owned active shelter |
| GET | `/v1/shelters/needs` | Active SHELTER_MANAGER | List needs; optional shelterId filter |
| GET | `/v1/shelters/needs/{needId}` | Active SHELTER_MANAGER | Read an owned need |
| PATCH | `/v1/shelters/needs/{needId}` | Active SHELTER_MANAGER | Update quantity, priority or needed-by date using versioning |
| POST | `/v1/onboarding` | Verified Cognito email | Create volunteer/shelter/collection-point profile |
| GET | `/v1/admin/onboarding` | Active ADMIN profile | List pending volunteer and organization applications |
| PATCH | `/v1/admin/onboarding/{userId}` | Active ADMIN profile | Approve or reject an application |

`GET /health` remains public. All other `/v1/*` routes use the API Gateway JWT authorizer unless explicitly listed as public above.

## Registration and onboarding lifecycle

1. User registers with email, password, display name and optional E.164 phone.
2. Cognito sends a verification code to the email address.
3. User confirms the code and signs in.
4. Frontend submits onboarding with one of three allowed roles: `VOLUNTEER`, `SHELTER_MANAGER`, or `COLLECTION_MANAGER`.
5. Backend gets the permanent `userId` from the verified JWT `sub`, not from request input.
6. Every volunteer, shelter-manager and collection-manager profile is created as `PENDING_REVIEW`; no role is active immediately after onboarding.
7. The pending profile appears in the administrator review queue. Shelter and collection-point records also remain inactive pending approval.
8. An active administrator approves or rejects the request. Approval activates the user and, for organization managers, the related organization in one DynamoDB transaction. Rejection disables the account.

A public request cannot assign `ADMIN`, `DONOR`, or any other unapproved role. Roles are read from DynamoDB on the backend, not trusted from user-editable Cognito custom claims.

## Administrator provisioning

There is deliberately no public admin registration. Create and verify the intended administrator's Cognito account through the normal registration flow, then provision the matching `Users` row out-of-band with the Cognito `sub` as `userId`, `role = ADMIN`, `accountStatus = ACTIVE` and `onboardingStatus = APPROVED`. Set `onboardingStatusPk = APPROVED` and `onboardingStatusSk = <ISO timestamp>#<userId>`. Do this through a restricted AWS operator role or controlled migration—not from the browser.

Example item shape (replace every placeholder with the verified account's actual values):

```json
{
  "userId": "COGNITO_SUB",
  "email": "admin@example.org",
  "displayName": "Blanket Run Administrator",
  "role": "ADMIN",
  "accountStatus": "ACTIVE",
  "onboardingStatus": "APPROVED",
  "onboardingStatusPk": "APPROVED",
  "onboardingStatusSk": "2026-12-19T00:00:00.000Z#COGNITO_SUB",
  "createdAt": "2026-12-19T00:00:00.000Z",
  "updatedAt": "2026-12-19T00:00:00.000Z"
}
```

## Frontend configuration

Copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_BASE_URL` to the deployed API Gateway URL (or `http://127.0.0.1:3000` when using SAM local).

The frontend stores Cognito ID/access/refresh tokens in `sessionStorage`, refreshes an expired API session when possible, and clears tokens on sign-out. This is a pragmatic SPA MVP; protect the frontend against XSS with strict input handling, a restrictive Content Security Policy and no untrusted third-party scripts. A server-managed HttpOnly cookie session can be considered later if the threat model requires it.

By default, the dashboard uses the API. VITE_DEMO_MODE=true enables the browser-only operations demo. Authentication and profile changes still use the configured API.

## Local development

DynamoDB Local does not emulate Cognito. For end-to-end authentication, use a deployed Cognito User Pool and API Gateway, or run the Lambda locally with `COGNITO_APP_CLIENT_ID` and a local DynamoDB endpoint configured. The new Users GSI is created by the local table script; if you already have local tables from an earlier schema, reset/recreate them before testing:

```powershell
cd backend
npm run dev:db:reset
npm run test:unit:api
npm run typecheck
npm run build
```

**Warning:** `dev:db:reset` deletes all seven local tables and their data. It refuses non-local DynamoDB endpoints.

## Security and consistency notes

- API Gateway validates Cognito JWT signatures, issuer, expiry and app-client audience.
- Use the verified Cognito `sub` as the only user identity key.
- DynamoDB profile role and account status are authoritative for authorization.
- Admin role assignment is out-of-band only.
- Organization profile and organization record creation are one DynamoDB transaction.
- Approval updates the user and organization record in one transaction.
- Pending volunteer and organization accounts can sign in and view their review state, but must not use protected operational endpoints. Volunteer matching, claims, pickup and delivery remain blocked until administrator approval.
- Do not expose the Lambda through an unauthenticated Function URL.

## Core application APIs

All routes require a Cognito ID token and an ACTIVE DynamoDB profile with the role shown above.

## Pagination

List endpoints accept `limit` (1–100, default 50) and `nextToken`. Responses keep the existing `data` array and also include `nextToken` only when another page is available:

```json
{
  "data": [],
  "nextToken": "opaque-cursor"
}
```

Page cursors are scoped to the authenticated query and must not be reused across users or different filters. Organization managers must first complete onboarding and receive administrator approval. Onboarding creates the initial organization record; these APIs register additional locations under that manager.

### Collection points and inventory

Create a collection point using `POST /v1/collection-points`:

```json
{
  "name": "Central Kolkata Collection Hub",
  "regionId": "KOLKATA-CENTRAL",
  "address": { "line1": "12 Park Street", "city": "Kolkata", "state": "West Bengal", "postalCode": "700016" },
  "location": { "lat": 22.5535, "lng": 88.3520 }
}
```

The manager ID is taken from the verified JWT. Create a bundle using `POST /v1/inventory`:

```json
{
  "collectionPointId": "COLLECTION_POINT_ID",
  "category": "BLANKET",
  "quantity": 25,
  "condition": "GOOD"
}
```

Categories: `BLANKET`, `JACKET`. Conditions: `NEW`, `GOOD`, `USABLE`. Bundle region and coordinates are copied from the owned collection point; clients cannot override them. Bundles start as `AVAILABLE`. Use `GET /v1/inventory` to list bundles, optionally with `?collectionPointId=...`.

### Shelters and shelter needs

Create a shelter with `POST /v1/shelters` using the same address and location structure as a collection point. The shelter starts `ACTIVE` and belongs to the authenticated shelter manager.

Create a need with `POST /v1/shelters/needs`:

```json
{
  "shelterId": "SHELTER_ID",
  "category": "BLANKET",
  "requestedQty": 80,
  "priority": "CRITICAL",
  "neededBy": "2027-01-15"
}
```

Supported priorities: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`. A new need starts with zero reserved, in-transit and delivered quantities. `remainingQty` is derived from those commitment counters.

Update with `PATCH /v1/shelters/needs/{needId}`. Include the latest `version` from the API response:

```json
{
  "version": 1,
  "requestedQty": 100,
  "priority": "HIGH",
  "neededBy": "2027-01-20"
}
```

Only supplied mutable fields are changed. The version is incremented atomically; stale concurrent updates return HTTP 409 and must reload. Reducing requested quantity below already reserved, in-transit and delivered quantities preserves those commitments, sets remaining quantity to zero and marks the need `OVER_ALLOCATED`.

### Volunteer matching

Call `GET /v1/matches` with an active volunteer's Cognito ID token. The API derives the region from the volunteer's approved onboarding profile (`serviceRegionId`); clients cannot query arbitrary regions.

Optional query parameters:
- `category=BLANKET` or `category=JACKET`; omit it to search both. Both can be requested with `category=BLANKET,JACKET`.
- `maxDistanceKm=50`; defaults to 50 km and accepts values from 0 through 500.

Example:

```http
GET /v1/matches?category=BLANKET&maxDistanceKm=50
Authorization: Bearer <VOLUNTEER_ID_TOKEN>
```

The response contains `regionId`, applied filters, a result count and ranked `matches`. Ranking prioritizes CRITICAL, HIGH, MEDIUM and LOW needs, then shorter distance, then earlier `neededBy`. Only AVAILABLE bundles and OPEN needs with sufficient remaining quantity are considered, and inactive shelters or invalid coordinates are excluded. The allocator assigns each bundle to at most one recommended need and consumes a local recommendation budget per need, so the returned candidate set does not collectively exceed each need's remaining quantity. `remainingNeed` on each result is the demand left after that recommendation is accounted for. This search is still read-only and advisory: another volunteer may claim a bundle immediately after the search. The claim endpoint is the authoritative concurrency boundary.

### Volunteer claims and over-allocation safety

Create a claim with an active volunteer ID token:

```http
POST /v1/claims
Authorization: Bearer <VOLUNTEER_ID_TOKEN>
Idempotency-Key: <unique-client-generated-key>
Content-Type: application/json

{
  "bundleId": "BUNDLE_ID_FROM_MATCHES",
  "needId": "NEED_ID_FROM_MATCHES"
}
```

The idempotency key must be 8-128 characters using letters, numbers, dots, underscores, colons or hyphens. Reuse the same key only when retrying the exact same request. The backend scopes the key to the volunteer and operation; a retry returns the original claim instead of creating another one. Reusing a key with a different bundle or need returns HTTP 409.

Before writing, the service loads the bundle, need and shelter from DynamoDB and verifies:
- the volunteer's service region matches both the bundle and need;
- bundle and need categories match;
- the bundle is AVAILABLE and the need is OPEN;
- the whole bundle quantity does not exceed remaining demand;
- the shelter is ACTIVE and its region agrees with the need.

It then executes one DynamoDB transaction:
1. Conditionally changes the bundle from AVAILABLE to RESERVED and records its active claim and target need.
2. Conditionally increments the need's reserved quantity, decrements remaining quantity, increments its version and updates its status/index keys (FULFILLED when remaining demand reaches zero).
3. Creates the claim record.
4. Creates the idempotency record.

All four writes commit or none do. Concurrent attempts for the same bundle, or attempts that would exceed the same need's remaining quantity, cannot both succeed. A conflict returns HTTP 409; refresh matches and try again. The API never trusts a client-supplied volunteer ID, quantity, category or region.

List the authenticated volunteer's claims with `GET /v1/claims`. The claim lifecycle is exposed through three volunteer-only, idempotent POST actions. Each action requires an `Idempotency-Key` header (same format as claim creation), and the authenticated volunteer must own the claim.

Confirm pickup:

```http
POST /v1/claims/{claimId}/pickup
Authorization: Bearer <VOLUNTEER_ID_TOKEN>
Idempotency-Key: pickup-<unique-client-key>
```

Pickup atomically changes the claim and bundle from `RESERVED` to `IN_TRANSIT`, subtracts the claim quantity from the need's `reservedQty`, adds it to `inTransitQty`, and increments the need version. `remainingQty` does not change because the quantity remains committed to that shelter.

Confirm delivery:

```http
POST /v1/claims/{claimId}/delivery
Authorization: Bearer <VOLUNTEER_ID_TOKEN>
Idempotency-Key: delivery-<unique-client-key>
```

Delivery is accepted only from `IN_TRANSIT`. It changes the claim and bundle to `DELIVERED`, subtracts from `inTransitQty`, adds to `deliveredQty`, and increments the need version. The bundle remains unavailable.

Cancel before pickup:

```http
POST /v1/claims/{claimId}/cancel
Authorization: Bearer <VOLUNTEER_ID_TOKEN>
Idempotency-Key: cancel-<unique-client-key>
```

Cancellation is accepted only from `RESERVED`. It marks the claim `CANCELLED`, returns the bundle to `AVAILABLE`, removes its active-claim pointers, subtracts from `reservedQty`, recalculates `remainingQty`, and increments the need version. If a shelter reduced its requested quantity while the reservation existed, the recalculation preserves other commitments and may leave the need `OVER_ALLOCATED`. A picked-up/in-transit bundle cannot be cancelled or automatically returned to inventory.

All lifecycle actions update the bundle, need, claim and idempotency record in a single DynamoDB transaction. Conditions verify the claim owner, expected claim/bundle states, active claim pointer, need version and relevant counters. A failed condition returns HTTP 409 with no partial update. Repeating the same action with the same key and same claim returns the original response with `replayed: true`; use a new key for a new action.

### Ownership and database behavior

- Collection-point and inventory operations require an active `COLLECTION_MANAGER`.
- Shelter and need operations require an active `SHELTER_MANAGER`.
- Resource ownership is checked on every read and write; clients cannot supply manager IDs.
- List operations query GSIs and paginate; they do not scan tables.
- Shelter listing uses the new `byContactUser` GSI. Deploy the updated DynamoDB template before using it.
- Need updates use DynamoDB conditional writes and optimistic concurrency (`version`).



---

# Frontend integration quick reference

## Deployed development environment

- **Base URL:** https://im1n4d5y7d.execute-api.ap-south-1.amazonaws.com/dev
- **AWS region:** ap-south-1 (Mumbai)
- **Cognito User Pool:** ap-south-1_6Evnwl3xY
- **Cognito app client:** 4patk53kst0do50lr6g1oqohj3

Set this in frontend/.env:

~~~dotenv
VITE_API_BASE_URL=https://im1n4d5y7d.execute-api.ap-south-1.amazonaws.com/dev
~~~

Read the URL from the environment in one shared API client; do not hardcode it in page components. This URL is the dev environment, not production.

## Request limits

Send JSON objects with only the fields documented for each endpoint. The decoded body limit is 32 KiB (413). Use numbers for coordinates, quantities and versions. A null neededBy clears a due date. Resource identifiers allow 1–128 ASCII letters, digits, underscores, periods, colons, @ and hyphens, excluding standalone dot segments. Use HTTPS origins outside local development.

## Headers and authorization

Public endpoints (no Authorization header): GET /health; POST /v1/auth/register; /confirm; /resend-code; /login; /refresh; /forgot-password; /reset-password.

All other endpoints require a Cognito JWT:

~~~http
Authorization: Bearer <COGNITO_ID_TOKEN>
Content-Type: application/json
Accept: application/json
~~~

Use the ID token returned by login for normal protected routes. Exception: POST /v1/auth/logout requires the Cognito **access token** because it calls GlobalSignOut. POST /v1/auth/refresh receives the **refresh token in its JSON body**. API Gateway validates JWT signature, issuer, expiry and app-client audience. Backend identity comes from verified JWT sub; role/account status come from DynamoDB. Never trust userId, role, volunteerId or managerId supplied by the browser.

Claim creation and pickup/delivery/cancel also require:

~~~http
Idempotency-Key: <unique-key>
~~~

Key length is 8–128; allowed characters are letters, digits, dot, underscore, colon and hyphen. Reuse the same key only to retry the exact same request. Use a new key for a new action.

Login response contains idToken, accessToken, refreshToken, expiresIn and tokenType. Replace the saved refresh token whenever refresh returns one. Retain the previous token only when no replacement is returned. The SPA uses sessionStorage and shares one refresh across simultaneous requests in the same tab.

If login returns a SOFTWARE_TOKEN_MFA challenge, submit the returned session and username with the six-digit code to POST /v1/auth/login. Keep challenge data in memory. Only a successful token response completes sign-in.

Deploy the refresh-aware frontend and backend before enabling rotation in the Cognito stack. The template allows 10 seconds for refresh retries. Verify client compatibility in development before rollout. GlobalSignOut revokes Cognito sessions but locally validated JWTs may remain usable until expiry.

## List pagination

Array responses for claims, collection points, inventory, shelters, needs and admin onboarding accept optional limit (1–100) and offset (default 0). For example, GET /v1/claims?limit=20&offset=0 returns data, total, nextOffset and requestId. Stop when nextOffset is null. Without limit the full list is returned as before. Pages reflect current data and can shift when records change. Pagination limits the response size, not the number of database reads.

The X-Request-Id response header matches requestId in JSON responses. Include it when reporting errors.

## Response and error envelopes

Success:

~~~json
{
  "data": {},
  "requestId": "API_GATEWAY_REQUEST_ID"
}
~~~

Claim responses additionally include replayed.

Lambda error:

~~~json
{
  "error": {
    "code": "BAD_REQUEST",
    "message": "Human-readable explanation."
  },
  "requestId": "API_GATEWAY_REQUEST_ID"
}
~~~

An optional error.details may be present. API Gateway JWT rejection can happen before Lambda and may have a different body.

| Status | Meaning |
|---|---|
| 200 | Read/update/action or idempotent replay |
| 201 | Created |
| 204 | CORS preflight |
| 400 | Invalid request |
| 401 | Missing/invalid authentication |
| 403 | Pending/disabled account or wrong role |
| 404 | Missing route/resource or resource not owned |
| 409 | State, idempotency or version conflict; refetch before retry |
| 415 | Content-Type must be application/json |
| 500 | Unexpected server error; report requestId |
| 502 | Authentication provider returned an invalid upstream response |
| 503 | Authentication provider timed out or is temporarily unavailable |

## Endpoint examples

All URLs below are relative to the base URL above.

### Authentication

POST /v1/auth/register — public:

~~~json
{
  "email": "volunteer@example.com",
  "password": "ExamplePassword#123",
  "displayName": "A Volunteer",
  "phone": "+919876543210"
}
~~~

Phone is optional E.164. Password minimum is 10 characters and must satisfy the Cognito policy (uppercase, lowercase, number, symbol). Response 201 is the same whether Cognito created the account or the email was already registered:

~~~json
{
  "data": {
    "submitted": true
  },
  "requestId": "..."
}
~~~

The response intentionally omits Cognito user IDs and delivery details so public registration does not disclose account existence. If the address is eligible for sign-up, Cognito sends the verification code; otherwise use the sign-in or password-reset flow.

POST /v1/auth/confirm:

~~~json
{ "email": "volunteer@example.com", "code": "123456" }
~~~

Returns data.confirmed = true.

POST /v1/auth/resend-code:

~~~json
{ "email": "volunteer@example.com" }
~~~

Returns data.sent = true.

POST /v1/auth/login:

~~~json
{ "email": "volunteer@example.com", "password": "ExamplePassword#123" }
~~~

Returns:

~~~json
{
  "data": {
    "idToken": "COGNITO_ID_TOKEN",
    "accessToken": "COGNITO_ACCESS_TOKEN",
    "refreshToken": "COGNITO_REFRESH_TOKEN",
    "expiresIn": 3600,
    "tokenType": "Bearer"
  },
  "requestId": "..."
}
~~~

If Cognito requires another sign-in challenge, this version returns 403 AUTH_CHALLENGE_REQUIRED.

POST /v1/auth/refresh:

~~~json
{ "refreshToken": "COGNITO_REFRESH_TOKEN" }
~~~

Returns new ID/access tokens, expiry and token type.

POST /v1/auth/forgot-password:

~~~json
{ "email": "volunteer@example.com" }
~~~

Returns data.sent = true.

POST /v1/auth/reset-password:

~~~json
{
  "email": "volunteer@example.com",
  "code": "123456",
  "newPassword": "NewExamplePassword#456"
}
~~~

Returns data.reset = true.

POST /v1/auth/logout — Bearer access token, JSON body {}. Returns data.signedOut = true.

### Profile and onboarding

GET /v1/me — ID token required. Returns data.identity and data.profile; profile is null before onboarding. A profile includes role, accountStatus and onboardingStatus, plus role-specific properties.

PATCH /v1/me:

~~~json
{
  "displayName": "Updated Name",
  "phone": "+919876543210"
}
~~~

At least one field is required. Returns updated profile in data.

POST /v1/onboarding — verified Cognito email and ID token required. All applicants now start pending review.

Volunteer:

~~~json
{
  "role": "VOLUNTEER",
  "displayName": "A Volunteer",
  "phone": "+919876543210",
  "regionId": "KOLKATA-CENTRAL"
}
~~~

Shelter manager:

~~~json
{
  "role": "SHELTER_MANAGER",
  "displayName": "Shelter Manager",
  "phone": "+919876543210",
  "regionId": "KOLKATA-CENTRAL",
  "organizationName": "Hope Shelter",
  "address": {
    "line1": "12 Park Street",
    "city": "Kolkata",
    "state": "West Bengal",
    "postalCode": "700016"
  },
  "location": { "lat": 22.5535, "lng": 88.3520 }
}
~~~

Collection manager uses the same organization fields with role COLLECTION_MANAGER. Response 201 is the profile; accountStatus and onboardingStatus are PENDING_REVIEW. Volunteer gets serviceRegionId; organization managers get organizationId. Organization records remain inactive/pending verification until approval. Public onboarding cannot create ADMIN.

### Admin review

Requires an ACTIVE, APPROVED ADMIN profile provisioned out of band. Decisions require a Cognito sign-in within the last 15 minutes. On 403 REAUTH_REQUIRED, sign in again. Refreshing the token alone does not count. Send only decision. On 409, reload the application before retrying.

The review transaction checks administrator authority, pending status, role and organization ownership. It records reviewedBy and reviewedAt on the application. These fields are omitted from the applicant's profile responses.

GET /v1/admin/onboarding returns pending VOLUNTEER, SHELTER_MANAGER and COLLECTION_MANAGER applications:

~~~json
{
  "data": [
    {
      "userId": "COGNITO_SUB",
      "email": "volunteer@example.com",
      "displayName": "A Volunteer",
      "role": "VOLUNTEER",
      "serviceRegionId": "KOLKATA-CENTRAL",
      "onboardingStatus": "PENDING_REVIEW",
      "createdAt": "2026-12-19T10:00:00.000Z"
    }
  ],
  "requestId": "..."
}
~~~

PATCH /v1/admin/onboarding/{userId} body:

~~~json
{ "decision": "APPROVED" }
~~~

or:

~~~json
{ "decision": "REJECTED" }
~~~

Response:

~~~json
{
  "data": {
    "userId": "COGNITO_SUB",
    "onboardingStatus": "APPROVED",
    "accountStatus": "ACTIVE"
  },
  "requestId": "..."
}
~~~

Rejected accounts become DISABLED/REJECTED. Approval activates the related shelter/collection point transactionally. Self-approval is forbidden.

### Collection points and inventory

Requires active COLLECTION_MANAGER.

POST /v1/collection-points:

~~~json
{
  "name": "Central Kolkata Collection Hub",
  "regionId": "KOLKATA-CENTRAL",
  "address": {
    "line1": "12 Park Street",
    "city": "Kolkata",
    "state": "West Bengal",
    "postalCode": "700016"
  },
  "location": { "lat": 22.5535, "lng": 88.3520 }
}
~~~

Returns 201 collection point with generated collectionPointId, managerId, ACTIVE status and timestamps.

GET /v1/collection-points returns an array of owned collection points.

POST /v1/inventory:

~~~json
{
  "collectionPointId": "COLLECTION_POINT_ID",
  "category": "BLANKET",
  "quantity": 25,
  "condition": "GOOD"
}
~~~

Category BLANKET/JACKET; optional condition NEW/GOOD/USABLE; quantity positive integer up to 100000. Returns 201 bundle with generated bundleId, copied region/location and AVAILABLE status. Region/location are derived from the owned collection point.

GET /v1/inventory returns owned bundles; optional query collectionPointId. GET /v1/inventory/{bundleId} returns one owned bundle.

### Shelters and needs

Requires active SHELTER_MANAGER.

POST /v1/shelters:

~~~json
{
  "name": "Hope Shelter",
  "regionId": "KOLKATA-CENTRAL",
  "address": {
    "line1": "12 Park Street",
    "city": "Kolkata",
    "state": "West Bengal",
    "postalCode": "700016"
  },
  "location": { "lat": 22.5535, "lng": 88.3520 }
}
~~~

Returns 201 shelter with generated shelterId, contactUserId, ACTIVE status and timestamps. GET /v1/shelters returns caller-owned shelters.

POST /v1/shelters/needs:

~~~json
{
  "shelterId": "SHELTER_ID",
  "category": "BLANKET",
  "requestedQty": 80,
  "priority": "CRITICAL",
  "neededBy": "2027-01-15"
}
~~~

Priority optional, defaults MEDIUM; valid LOW/MEDIUM/HIGH/CRITICAL. neededBy optional ISO date/UTC timestamp. Returns 201 need with generated needId, zero counters, remainingQty=requestedQty, OPEN status and version 1.

GET /v1/shelters/needs returns needs for owned shelters; optional shelterId query. GET /v1/shelters/needs/{needId} returns one owned need.

PATCH /v1/shelters/needs/{needId} requires current version:

~~~json
{
  "version": 1,
  "requestedQty": 100,
  "priority": "HIGH",
  "neededBy": "2027-01-20"
}
~~~

Returns updated need with incremented version. Stale version returns 409; refetch before retry. Commitment counters are only changed by claim lifecycle operations.

### Matching and claims

Requires active VOLUNTEER. Region comes from the approved profile.

GET /v1/matches — optional category (BLANKET, JACKET or comma-separated both) and maxDistanceKm (default 50, range 0–500). Example: /v1/matches?category=BLANKET,JACKET&maxDistanceKm=50.

Representative response:

~~~json
{
  "data": {
    "regionId": "KOLKATA-CENTRAL",
    "categories": ["BLANKET", "JACKET"],
    "maxDistanceKm": 50,
    "count": 1,
    "matches": [
      {
        "bundleId": "BUNDLE_ID",
        "needId": "NEED_ID",
        "shelterId": "SHELTER_ID",
        "collectionPointId": "COLLECTION_POINT_ID",
        "shelterName": "Hope Shelter",
        "category": "BLANKET",
        "quantity": 10,
        "remainingNeed": 20,
        "priority": "CRITICAL",
        "distanceKm": 3.4,
        "neededBy": "2027-01-15"
      }
    ]
  },
  "requestId": "..."
}
~~~

Matching is advisory/read-only; another volunteer may claim a bundle after the response.

POST /v1/claims — ID token and Idempotency-Key required:

~~~json
{
  "bundleId": "BUNDLE_ID_FROM_MATCHES",
  "needId": "NEED_ID_FROM_MATCHES"
}
~~~

First success returns 201, data claim with claimId, bundleId, needId, shelterId, collectionPointId, authenticated volunteerId, quantity, status RESERVED, claimedAt and updatedAt; response also has replayed:false. Exact retry with same key/payload returns 200 and replayed:true. Same key with different payload returns 409.

GET /v1/claims returns the authenticated volunteer's claims, newest first.

POST /v1/claims/{claimId}/pickup — send {} and Idempotency-Key; returns updated claim status IN_TRANSIT and pickedUpAt.

POST /v1/claims/{claimId}/delivery — send {} and Idempotency-Key; only after pickup; returns DELIVERED and deliveredAt.

POST /v1/claims/{claimId}/cancel — send {} and Idempotency-Key; only while RESERVED; returns CANCELLED and releases the bundle/demand reservation. IN_TRANSIT cannot be cancelled.

Claim transitions atomically update claim, bundle, need and idempotency records. Client must not supply quantity, volunteer identity or status.

## Frontend implementation rules

1. Build one shared API client using VITE_API_BASE_URL; centralize headers, token injection and error parsing.
2. Keep token handling in the auth module; do not duplicate storage logic.
3. GET /v1/me is the source of truth for role and approval state. Login does not imply approval.
4. Show pending review after onboarding. Operational pages/actions require accountStatus ACTIVE.
5. Frontend route guards are UX only; backend authorization is authoritative.
6. Use server-generated IDs.
7. Use latest need version for updates.
8. Reuse idempotency key for a retry; new key for a new action.
9. On 409, refetch and explain conflict. Do not blindly retry with a new key.
10. Display demand counters separately; never edit them in the browser.

## Reservation expiry

New reservations include an ISO UTC reservedUntil timestamp two hours after creation. Pickup at or after that deadline returns 409. Every five minutes the scheduled worker queries byReservationDeadline and releases overdue reservations through the cancellation transaction. Automatic releases use CANCELLED with expiredAt. Inventory may remain reserved until the next successful run. Manual cancellations, legacy records without deadlines and in-transit deliveries are unaffected. A replay returns the original response, so refresh the claims list for current status.

Deploy the Claims table index first and wait for ACTIVE before deploying the API and worker. For local verification use fresh tables. Existing local tables are not migrated by the create script.

## Manual and AI-agent testing plan

Use dedicated test accounts. Never put real passwords, tokens or AWS credentials in source control or an AI prompt.

1. GET /health → 200 and data.status=ok.
2. Register test volunteer, confirm email code, login; save returned tokens locally.
3. GET /v1/me before onboarding → profile null.
4. POST volunteer onboarding → 201, PENDING_REVIEW.
5. As pending volunteer, GET /v1/matches and POST /v1/claims → 403.
6. Login as a separately provisioned active ADMIN; GET /v1/admin/onboarding; PATCH the volunteer with decision APPROVED.
7. Volunteer GET /v1/me → ACTIVE/APPROVED.
8. Use approved manager accounts to create collection point, inventory, shelter and need.
9. Volunteer GET /v1/matches and POST /v1/claims with unique Idempotency-Key.
10. Repeat exact claim with same key → same claim, replayed true.
11. Test pickup then delivery using distinct keys.
12. Separately test cancellation of a RESERVED claim; cancel after pickup must return 409.
13. Send stale need version → 409.
14. Test missing/invalid token, wrong role, pending/disabled account and cross-owner resource access.

PowerShell smoke test:

~~~powershell
$base = "https://im1n4d5y7d.execute-api.ap-south-1.amazonaws.com/dev"
Invoke-RestMethod -Method Get -Uri "$base/health"

$loginBody = @{
  email = "volunteer@example.com"
  password = "REPLACE_WITH_TEST_PASSWORD"
} | ConvertTo-Json

$login = Invoke-RestMethod -Method Post -Uri "$base/v1/auth/login" -ContentType "application/json" -Body $loginBody
$idToken = $login.data.idToken
$headers = @{ Authorization = "Bearer $idToken" }

Invoke-RestMethod -Method Get -Uri "$base/v1/me" -Headers $headers
Invoke-RestMethod -Method Get -Uri "$base/v1/matches?category=BLANKET&maxDistanceKm=50" -Headers $headers
~~~

Claim test:

~~~powershell
$claimHeaders = @{
  Authorization = "Bearer $idToken"
  "Idempotency-Key" = "claim-test-000001"
}
$claimBody = @{
  bundleId = "BUNDLE_ID_FROM_MATCHES"
  needId = "NEED_ID_FROM_MATCHES"
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "$base/v1/claims" -Headers $claimHeaders -ContentType "application/json" -Body $claimBody
~~~

Lifecycle action requests send JSON body {} and a fresh Idempotency-Key per distinct action.

### Automated repository tests

Run from backend/ with DynamoDB Local running:

~~~powershell
npm run typecheck
npm run test:unit:api
npm run test:integration:authorization
npm run test:integration:onboarding-approval
npm run test:integration:matching
npm run test:integration:claim-race
npm run test:integration:claim-lifecycle
npm run build
~~~

These exercise the handler and DynamoDB Local. They do not replace deployed Cognito/API Gateway end-to-end tests. CI runs the configured suite.

## Current integration limitations

- The URL and Cognito identifiers above are development-only.
- The API dashboard supports manager inventory and needs, volunteer matches and deliveries, and administrator review. Sample area and report pages are limited to demo mode.
- The sign-in screen supports password recovery.
- Authenticator sign-in supports enrolled users. Administrator MFA enrollment and enforcement are pending.
