# Backend architecture

The backend uses a **modular monolith with ports-and-adapters boundaries**. It is intentionally not split into microservices: the current product benefits from cohesive feature modules and one deployable API.

## Source layout

```text
src/
├── index.ts                         # Stable Lambda export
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
│           └── client.ts            # AWS SDK client and table naming
└── shared/
    └── http/
        ├── auth.ts
        ├── errors.ts
        ├── types.ts
        └── validation.ts
```

## Non-production code

- `scripts/local/`: local DynamoDB provisioning, seed data and manual development runners.
- `tests/unit/`: fast tests that do not require AWS services.
- `tests/integration/`: tests that exercise DynamoDB behavior and transactional invariants.
- `dist/`: generated build output; never edit by hand.

## Dependency direction

- `interfaces` translates transport events into application calls and HTTP responses.
- `modules` contains business capabilities and application use cases.
- `infrastructure` implements external dependencies such as DynamoDB.
- `shared` contains small cross-cutting primitives; it must not become a dumping ground for business logic.

As feature modules grow, define repository ports in their application/domain layer and inject infrastructure implementations at the composition root. Keep API Gateway event types out of business logic.

## Adding a feature

Create a feature folder under `src/modules/<feature>`, then add only the layers the feature needs:

```text
modules/<feature>/
├── domain/          # Entities, invariants and domain types
├── application/     # Use cases and ports
├── infrastructure/  # Feature-specific repository implementations
└── presentation/    # DTOs or feature-specific HTTP mapping, if useful
```

Avoid generic `helpers`, `utils` and `db` buckets. Do not create empty folders before a feature needs them.

## Lambda deployment

The Lambda handler remains `src/index.handler`; `index.ts` is a stable export. The API Gateway adapter lives under `interfaces/http`. AWS recommends separating Lambda-specific handler code from core logic and reusing SDK clients across warm invocations.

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
