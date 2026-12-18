# Backend architecture

The backend is a **modular monolith** with ports-and-adapters boundaries. It is intentionally not split into microservices: all business capabilities run in one Node.js/TypeScript application, deployed as one Lambda behind one API Gateway HTTP API.

## Source layout

```text
src/
├── index.ts                         # Stable single Lambda export
├── interfaces/
│   └── http/
│       └── lambda.handler.ts        # API Gateway adapter and route dispatch
├── modules/
│   └── matching/
│       └── application/
│           └── find-matches.ts      # Matching use case
├── infrastructure/
│   └── persistence/
│       └── dynamodb/
│           └── client.ts            # Shared AWS SDK client and table naming
└── shared/
    └── http/
        ├── auth.ts
        ├── errors.ts
        ├── types.ts
        └── validation.ts
```

## Feature modules

Future capabilities belong under `src/modules`, in the same deployable backend:

- `identity`: Cognito identity context and authentication-related rules.
- `users`: user profiles in the existing Users table.
- `onboarding`: volunteer, shelter and collection-point onboarding.
- `matching`: candidate matching.
- `inventory`: collection-point stock operations.
- `shelters`: shelter needs and demand.
- `claims`: reservation, pickup and delivery lifecycle.

These names describe code boundaries, not services. They share the same runtime, deployment pipeline, API Gateway, persistence layer and DynamoDB database.

Add layers such as `domain`, `application`, `infrastructure` and `presentation` only where a feature needs them. Do not create empty abstractions or duplicate generic database clients for every module.

## Dependency direction

- `interfaces` translates transport events into application calls and HTTP responses.
- `modules` contains business capabilities and application use cases.
- `infrastructure` implements external dependencies such as DynamoDB.
- `shared` contains small cross-cutting primitives; it must not become a dumping ground for business logic.

Keep API Gateway event types out of business logic. Feature modules should not import another feature's private implementation.

## Non-production code

- `scripts/local/`: local DynamoDB provisioning, seed data and manual development runners.
- `tests/unit/`: fast tests that do not require AWS services.
- `tests/integration/`: tests that exercise DynamoDB behavior and transactional invariants.
- `dist/`: generated build output; never edit by hand.

## Lambda deployment

The Lambda handler remains `src/index.handler`; `index.ts` is a stable export. The API Gateway adapter lives under `interfaces/http`. The application remains one Lambda deployment as the feature modules grow.

## Local commands

Run from `backend/`:

```powershell
npm run dev:db:create
npm run dev:db:seed
npm run dev:db:seed:bundle
npm run dev:db:list
npm run test:unit:api
npm run test:integration:matching
npm run test:integration:claim-race
npm run typecheck
npm run build
```
