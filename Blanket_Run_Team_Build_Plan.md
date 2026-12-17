# Blanket Run — Team Build Plan

**Event:** AWS Winter Hacks 2026  
**Build window:** 17–20 December 2026  
**Purpose:** One shared plan for architecture, service ownership, implementation order, and team coordination.

> **Project goal:** Build a platform that connects donation collection points, shelters, and volunteers. It must show available donations, identify nearby shelter needs, let volunteers claim pickups, and track donations through delivery without corrupting inventory.

---

## 1. Problem we are solving

Blanket Run has three main workflows:

1. **Collection points** register blankets and jackets as uniquely identified bundles.
2. **Shelters** publish item requirements, priority, and location.
3. **Volunteers** find suitable bundles, claim them, collect them, and confirm delivery.

The main engineering challenge is keeping data correct when:

- Two volunteers try to claim the same bundle at nearly the same time.
- A shelter changes its requirement after a bundle has been reserved or picked up.

The database—not the frontend—must decide whether a claim or update is valid.

## 2. Services and technologies we will use

| Service / technology | Project responsibility | Why we use it |
|---|---|---|
| **React + TypeScript + Vite** | Frontend dashboards and forms | Fast development, typed UI, reusable components |
| **Tailwind CSS + shadcn/ui** | Interface styling | Consistent, responsive screens |
| **AWS Amplify Hosting** | Host the frontend | Deploy the React application from Git |
| **Amazon Cognito** | User sign-in | Authenticates admins, managers, and volunteers |
| **Amplify Auth library** | Frontend authentication integration | Connects React to Cognito and obtains user tokens |
| **Amazon API Gateway (HTTP API)** | Backend API entry point | Routes HTTPS requests to Lambda and validates Cognito JWTs |
| **AWS Lambda (Node.js + TypeScript)** | Backend operations | Runs inventory, shelter, matching, claim, and delivery logic |
| **Amazon DynamoDB** | Main database | Stores users, collection points, shelters, needs, bundles, and claims |
| **DynamoDB transactions + conditional writes** | Inventory safety | Prevents duplicate claims and partial updates |
| **AWS SAM** | Infrastructure as code | Defines and deploys AWS resources consistently |
| **Amazon CloudWatch** | Logs and monitoring | Helps diagnose API and Lambda failures |
| **AWS SDK for JavaScript v3** | Lambda-to-AWS communication | Accesses DynamoDB from TypeScript |
| **Zod** | Backend input validation | Rejects invalid request data |
| **TanStack Query (React Query)** | Frontend server state | Fetches, caches, and refreshes API data |

**Core services highlighted by the problem brief:** Amplify, Lambda, and DynamoDB. Cognito, API Gateway, SAM, and CloudWatch are supporting services in our proposed implementation.

### Architecture

```text
Users (Admin / Collection Manager / Shelter Manager / Volunteer)
                           |
                    React + TypeScript
                    AWS Amplify Hosting
                           |
                  Cognito authentication
                           |
                 API Gateway HTTP API
                   (JWT authorizer)
                           |
                     AWS Lambda
       +-------------------+--------------------+
       |                   |                    |
   Inventory           Shelter              Claims
    Lambda              Lambda              Lambda
       |                   |                    |
       +-------------------+--------------------+
                           |
                       DynamoDB
                           |
                  Matching / Dashboard
                      Lambdas

       CloudWatch: logs             SAM: infrastructure
```

All business-critical writes go through Lambda. We will **not** let the browser write directly to DynamoDB.

---

## 3. Main application modules

| Module | What it does | Main owner |
|---|---|---|
| Authentication and roles | Sign-in; restrict features by user role | Frontend + Backend |
| Collection points | Create and manage pickup locations | Backend + Frontend |
| Inventory | Register donations and create bundles | Data/Backend + Frontend |
| Shelters and needs | Create and update shelter requirements | Backend + Frontend |
| Matching | Suggest suitable bundles for nearby open needs | Backend |
| Claims | Reserve a bundle for a volunteer and shelter | Data/Backend |
| Delivery tracking | Confirm pickup, delivery, and eligible cancellation | Backend + Frontend |
| NGO dashboard | Show stock, urgent needs, claims, and deliveries | Frontend + Backend |

### User roles

- **ADMIN:** manages the operation and resolves exceptions.
- **COLLECTION_MANAGER:** manages assigned collection points and their inventory.
- **SHELTER_MANAGER:** manages assigned shelter details and requirements.
- **VOLUNTEER:** views eligible pickups and manages their own claims.

The backend must check roles and resource ownership. Hiding a button in the UI is not authorization.

---

## 4. Database: initial tables and important fields

We will start with separate DynamoDB tables for easier development. Add indexes for the queries we actually need; do not use table scans for normal application lists.

| Table | Key fields | Purpose |
|---|---|---|
| `Users` | `userId`, `role`, `organizationId`, `status` | User profile and permissions; `userId` maps to Cognito `sub` |
| `CollectionPoints` | `collectionPointId`, `regionId`, `latitude`, `longitude`, `managerId` | Donation pickup locations |
| `Shelters` | `shelterId`, `regionId`, `latitude`, `longitude`, `status` | Shelter location and details |
| `ShelterNeeds` | `needId`, `shelterId`, `category`, `requestedQty`, counters, `remainingQty`, `version`, `status`, `priority` | Shelter demand and allocation state |
| `InventoryBundles` | `bundleId`, `collectionPointId`, `category`, `quantity`, `status`, `claimId`, `regionId` | Individually claimable donation bundles |
| `Claims` | `claimId`, `bundleId`, `volunteerId`, `needId`, `shelterId`, `quantity`, `status`, timestamps | Who claimed each bundle and its delivery progress |
| `Idempotency` | `idempotencyKey`, `claimId`, `result`, `expiresAt` | Prevents duplicate processing when a client retries a request |

### Data rules

- Each bundle has a unique ID and **one item category only**. In the MVP, volunteers claim the whole bundle, not part of it.
- A claim belongs to one bundle, one volunteer, and one shelter need.
- Store location coordinates and a region/locality identifier for matching.
- Use GSIs for common lookups: bundles by region/category/status; needs by region/category/status; claims by volunteer, shelter, and collection point.
- Discovery queries may be eventually consistent. The claim transaction on the base records is always the final authority.

### Shelter quantity fields

A shelter need tracks:

- `requestedQty`: the shelter's current target.
- `reservedQty`: claimed but not yet picked-up quantity.
- `inTransitQty`: picked-up quantity being delivered.
- `deliveredQty`: quantity confirmed as received.
- `remainingQty`: quantity still available for new allocation.
- `version`: increments whenever the requirement/allocation changes.

Normal calculation:

```text
remainingQty = requestedQty
             - reservedQty
             - inTransitQty
             - deliveredQty
```

`remainingQty` must never become negative. If commitments become greater than a reduced request, set it to zero and mark the need `OVER_ALLOCATED` for an administrator to resolve.

---

## 5. Critical challenge 1 — prevent two volunteers claiming the same bundle

### The race condition

Volunteer A and Volunteer B may both see `BL-001` as available and click Claim before either browser receives an update. A simple “read status, then update status” implementation is unsafe: both requests could pass the read.

### Our solution: DynamoDB atomic transaction

The `POST /claims` Lambda uses `TransactWriteItems` to perform these operations together:

1. Update the bundle from `AVAILABLE` to `RESERVED`, with a condition that its current status is still `AVAILABLE`.
2. Update the shelter need: increase `reservedQty`, decrease `remainingQty`, and increment `version`, only if the need is open, the expected version matches, and enough quantity remains.
3. Create the claim only if its ID does not already exist.
4. Store the idempotency key/result in the same transaction so a retry cannot create a second claim.

**All operations commit, or none do.** If two volunteers claim the same bundle, one transaction wins. The other gets a `409 Conflict` response and must refresh the list.

Example condition rules:

```text
Bundle: status = AVAILABLE
Need:   status is allocatable AND remainingQty >= bundle.quantity
        AND version = version_read_by_request
Claim:  claimId does not already exist
```

The backend must load the bundle quantity/category and volunteer identity itself. Do not trust those values from the browser. Use a stable idempotency key for retries; DynamoDB's transaction client token can provide additional retry protection, but it is not a replacement for our stored idempotency record.

**Acceptance test:** Send simultaneous claim requests from two volunteer accounts for one bundle. Exactly one succeeds and only one active claim exists.

---

## 6. Critical challenge 2 — shelter changes its need during a pickup or delivery

A shelter may reduce or increase its request after a volunteer has reserved a bundle or is already travelling. We must not delete a claim or make a physically collected bundle appear available again.

### Requirement update rules

Every need has a `version`. A need update uses a conditional write against the version the manager last viewed. If another operation changed it first, the update is rejected and the latest values are reloaded.

- **Need increases:** update `requestedQty`, `remainingQty`, and `version`; matching can suggest more bundles.
- **Need decreases but still covers all commitments:** update the target and recalculate `remainingQty` safely.
- **Need decreases below reserved + in-transit + delivered:** save the new target, set `remainingQty = 0`, mark `OVER_ALLOCATED`, stop new matching, and alert the NGO admin. Do not silently delete or release existing claims.

### How the team resolves over-allocation

1. **Reserved (not picked up):** an authorized admin can cancel the claim. Use a transaction to cancel the claim, return the bundle to `AVAILABLE`, reduce `reservedQty`, and recalculate the need.
2. **In transit (already picked up):** do not auto-cancel or return the bundle to stock. Flag it for admin/dispatcher review. The admin can keep the delivery or approve reassignment to another eligible shelter. Any reassignment must atomically update the old need, new need, and claim destination; the volunteer must be informed and acknowledge the new destination.
3. **Delivered:** keep the delivery in history. Never remove delivered quantity to make the new request appear consistent.

After commitments are within the updated request, recalculate `remainingQty` and return the need to its appropriate state (`OPEN`, `FULLY_ALLOCATED`, or `COMPLETED`).

**Important concurrency rule:** A claim must include the need's expected `version` in its transaction. If a shelter edit or another claim changes the version first, the claim transaction fails. The Lambda reloads the latest need and returns a refreshed match or a conflict. A read performed before a transaction is not enough to guarantee correctness.

**Acceptance test:** Reduce a shelter request while a claim is reserved and while another is in transit. Existing commitments must remain visible; no new claim should be allowed against an over-allocated need; no in-transit bundle should become available automatically.

---

## 7. Claim and delivery lifecycle

```text
AVAILABLE
    | claim transaction succeeds
    v
RESERVED  -- cancel before pickup --> AVAILABLE
    |
    | volunteer confirms pickup
    v
PICKED_UP / IN_TRANSIT
    |
    | volunteer confirms delivery
    v
DELIVERED
```

Every transition is validated by Lambda and written transactionally with the related quantity changes.

| Action | Bundle / claim status | Need counter changes |
|---|---|---|
| Claim | `AVAILABLE` → `RESERVED` | `reservedQty +`, `remainingQty -` |
| Pickup | `RESERVED` → `PICKED_UP` | `reservedQty -`, `inTransitQty +` |
| Delivery | `PICKED_UP` → `DELIVERED` | `inTransitQty -`, `deliveredQty +` |
| Cancel before pickup | `RESERVED` → `CANCELLED`; bundle back to `AVAILABLE` | `reservedQty -`, `remainingQty +` |

Use conditional status checks so pickup, delivery, or cancellation cannot be applied twice. Cancellation after pickup is not allowed in the MVP; it goes to the admin exception workflow.

---

## 8. Matching logic

No machine learning is needed for the MVP. Build an explainable rules-based matcher:

1. Find open shelter needs and available bundles in the same region and item category.
2. Exclude inactive shelters and collection points.
3. Only recommend a bundle if its quantity fits the need's `remainingQty`.
4. Calculate approximate distance using latitude/longitude (Haversine formula).
5. Rank by shelter priority, then distance, then deadline if available.
6. Explain the recommendation, e.g. “Critical blanket shortage, 2 km from this collection point.”
7. Revalidate the bundle and need inside the claim transaction. A recommendation is **not** a reservation.

---

## 9. API endpoints for the MVP

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/me` | Current user and role |
| `POST` / `GET` | `/collection-points` | Create/list collection points |
| `POST` / `GET` | `/inventory/bundles` | Create/list donation bundles |
| `POST` / `GET` | `/shelters` | Create/list shelters |
| `POST` | `/shelters/{id}/needs` | Create a shelter need |
| `PATCH` | `/needs/{needId}` | Update a need safely |
| `GET` | `/matches` | Get eligible bundle/need recommendations |
| `POST` | `/claims` | Atomically claim a bundle |
| `GET` | `/claims` | List claims within the user's authorized scope |
| `POST` | `/claims/{id}/pickup` | Confirm pickup |
| `POST` | `/claims/{id}/deliver` | Confirm delivery |
| `POST` | `/claims/{id}/cancel` | Cancel before pickup |
| `POST` | `/claims/{id}/reassignment` | Request/administer approved reassignment |
| `GET` | `/dashboard/summary` | Dashboard metrics |

Use consistent JSON responses and HTTP codes: `200/201` success, `400` invalid input/state, `401` unauthenticated, `403` forbidden, `404` missing record, `409` concurrent change/conflict, `500` unexpected error.

---

## 10. Repository structure

Create the project repository only after the hackathon opens. Keep one repository for easier integration.

```text
blanket-run/
├── frontend/
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── features/       # auth, inventory, shelters, matching, claims
│       ├── hooks/
│       ├── services/       # typed API client
│       └── types/
├── backend/
│   └── src/
│       ├── functions/      # inventory, shelters, matching, claims, dashboard
│       ├── services/       # business logic and transactions
│       ├── db/
│       ├── auth/
│       ├── validation/
│       └── types/
├── infrastructure/
│   └── template.yaml      # AWS SAM resources
├── scripts/               # seed data and smoke tests
├── docs/                  # architecture and API contract
├── README.md
└── package.json
```

Keep Lambda handlers small. Put business rules and DynamoDB transaction code in reusable service modules.

---

## 11. Ground-zero setup and four-day plan

### Before the event — preparation only

- Confirm team eligibility and AWS account access.
- Install Git, Node.js LTS, AWS CLI, SAM CLI, editor, and API testing tool.
- Learn/practise the AWS services using unrelated examples.
- Agree on roles, communication channel, Git workflow, and this architecture.
- **Do not create or pre-build the Blanket Run project/repository or make project-specific commits before the hackathon starts.**

### Day 1 — 17 Dec: foundation

- Create repository and frontend/backend structure after the event opens.
- Agree API contracts and DynamoDB keys/indexes.
- Create SAM template, DynamoDB tables, Cognito, API Gateway, and a health-check Lambda.
- Deploy a minimal frontend to Amplify and connect it to the API.
- Implement creation/listing of collection points, shelters, needs, and bundles.

**Exit target:** An authenticated manager can create a bundle and a shelter need and read them back from the deployed API.

### Day 2 — 18 Dec: core backend

- Implement matching and `POST /claims` transaction.
- Add role checks, validation, idempotency, and `409` conflict handling.
- Build volunteer opportunity list and claim action.
- Test simultaneous claims against the deployed API.

**Exit target:** Only one volunteer can claim a bundle; shelter counters remain correct.

### Day 3 — 19 Dec: end-to-end workflow

- Implement pickup, delivery, and pre-pickup cancellation transactions.
- Implement safe need updates, `OVER_ALLOCATED` handling, and admin review for in-transit claims.
- Build volunteer claim views, shelter view, collection-point view, and NGO dashboard.
- Seed realistic demo data and run end-to-end tests.

**Exit target:** Donation → match → claim → pickup → delivery works end to end.

### Day 4 — 20 Dec: stabilize and submit

- Freeze features; fix P0 bugs and test permissions/concurrency again.
- Check CloudWatch logs and deployed app from a clean browser session.
- Finish README, architecture explanation, and setup instructions.
- Record a demo under three minutes and verify the submission links.
- Target submission by 9 PM IST, leaving time before the deadline.

---

## 12. Team ownership and coordination

Assign one owner per workstream. If the team has three members, combine AWS/QA with another role.

| Owner | Responsibility | Deliverables |
|---|---|---|
| Frontend | React pages, role-based navigation, forms, API integration | Dashboards and mobile volunteer workflow |
| Backend | Lambda handlers, APIs, validation, matching | Working endpoints and business logic |
| Data/concurrency | DynamoDB schema, indexes, transactions, lifecycle | Safe claim/update/pickup/delivery operations and tests |
| AWS/QA/integration | SAM, Cognito, API Gateway, Amplify, CloudWatch, release tests | Repeatable deployment, access setup, smoke tests, demo environment |

### Team working rules

- Agree the API request/response contract before frontend integration.
- Data/concurrency owner reviews every change to bundle or shelter counters.
- AWS owner reviews IAM, SAM, and environment-variable changes.
- Never commit AWS keys, secrets, `.env` files, or personal data.
- Use short feature branches and pull requests; merge frequently.
- Keep `main` deployable. Test the deployed API, not only local mocks.
- Each owner posts a daily target, blocker, and end-of-day status in the shared channel.
- Record architecture changes in the README/docs so the whole team has the same understanding.

### Definition of done

A task is complete when it is merged, tested against the agreed API, includes relevant failure handling, contains no secrets, and is usable in the shared environment.

---

## 13. Must-pass tests and MVP priorities

| Test | Expected result |
|---|---|
| Create bundle / shelter need | Persisted and visible to authorized users |
| Match bundle to need | Same category, open need, sufficient remaining quantity |
| Two volunteers claim one bundle | Exactly one succeeds |
| Retry same claim request | No duplicate claim or reservation |
| Claim exceeds remaining need | Transaction fails with no partial updates |
| Need increases | New demand becomes available for matching |
| Need decreases below commitments | Need is flagged; new claims stop; commitments remain visible |
| Cancel before pickup | Bundle and need counters are restored once |
| Cancel after pickup | Rejected and sent to admin resolution |
| Confirm pickup/delivery twice | Second transition is rejected; counters do not change again |
| Unauthorized user changes records | Backend rejects request |

### Priority order

- **P0 — must work:** authentication/roles, bundle and need creation, matching, atomic claims, need versioning, pickup, delivery, cancellation before pickup, and accurate counters.
- **P1 — after P0:** admin over-allocation review/reassignment, activity history, filters, dashboard charts, periodic refresh.
- **Later:** QR verification, S3 delivery photos, notifications, route optimization, WebSockets, and forecasting.

Do not spend time on optional features while a P0 workflow is broken.

---

## 14. Official and technical references

- [AWS Winter Hacks — official event and Blanket Run brief](https://www.wemakedevs.org/aws/winter)
- [AWS Winter Hacks — rules](https://www.wemakedevs.org/aws/rules)
- [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html)
- [DynamoDB condition expressions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html)
- [AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/welcome.html)
- [Amplify Hosting](https://docs.aws.amazon.com/amplify/latest/userguide/welcome.html)
- [Amazon Cognito](https://docs.aws.amazon.com/cognito/latest/developerguide/what-is-amazon-cognito.html)
- [AWS SAM](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/what-is-sam.html)

---

## Team principle

**Build one reliable workflow before adding extra features:** register donations, identify a shelter need, match a bundle, claim it exactly once, and track it through pickup and delivery. Inventory and shelter demand must remain correct even when requests happen simultaneously or requirements change.
