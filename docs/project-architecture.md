# Blanket Run — Codebase Architecture

## Architecture decision

Blanket Run is a **modular monolith**. It is one application with internal feature boundaries, not a collection of microservices.

- One React + TypeScript frontend.
- One Node.js + TypeScript backend application.
- One AWS Lambda deployment behind one API Gateway HTTP API.
- One Cognito User Pool for authentication.
- One DynamoDB database containing the existing seven tables.
- Feature modules are code-level boundaries. They are not independently deployed, scaled, or operated services.

Do not introduce separate Lambda services, service-to-service HTTP calls, message brokers, Redis, or a shared network layer between features unless a measured requirement justifies one.

## Repository boundaries

```text
coldfront/
├── frontend/
│   └── src/
│       ├── pages/
│       │   ├── auth/             # Sign-in and future registration screens
│       │   ├── dashboard/        # Dashboard and operational pages
│       │   └── landingPage/      # Public product pages
│       ├── components/
│       │   ├── dashboard/        # Dashboard-specific components
│       │   ├── landingPage/      # Landing-page-specific components
│       │   └── ui/               # Reusable visual primitives
│       ├── lib/                  # Current demo data; future API client/config
│       ├── routes.ts
│       └── main.tsx
│
├── backend/
│   ├── src/
│   │   ├── index.ts              # Single Lambda entry point
│   │   ├── interfaces/http/      # API Gateway adapter and route dispatch
│   │   ├── modules/              # Business capabilities inside this application
│   │   │   └── matching/
│   │   ├── infrastructure/
│   │   │   └── persistence/dynamodb/ # Shared DynamoDB client/table naming
│   │   └── shared/http/          # HTTP types, errors, validation and auth context
│   ├── scripts/local/            # Local DynamoDB tooling
│   └── tests/                    # Unit and integration tests
│
├── infrastructure/               # SAM API/Lambda and DynamoDB CloudFormation
└── docs/
```

## Backend module boundaries

As features are implemented, keep them inside `backend/src/modules`:

| Module | Responsibility |
|---|---|
| `identity` | Cognito identity context and authentication-related application rules |
| `users` | User profile creation, retrieval and updates in the existing Users table |
| `onboarding` | Volunteer, shelter and collection-point onboarding and approval workflows |
| `matching` | Read-only bundle-to-shelter matching |
| `claims` | Atomic bundle reservation and claim lifecycle |
| `inventory` | Collection-point inventory operations |
| `shelters` | Shelter needs and demand management |

These are **internal folders and TypeScript modules** in the same backend build. They must not have separate package deployments or independently running servers.

Do not split a module into `domain`, `application`, `infrastructure` and `presentation` folders until the feature has enough code to benefit from those boundaries. Keep the structure proportional to actual complexity.

## Frontend feature boundaries

The existing frontend is already grouped by page/feature. Keep feature-specific UI close to its page or feature folder. Put only genuinely reusable primitives in `components/ui`. Keep API transport/configuration in a dedicated client module when the demo data layer is replaced.

Avoid a global `utils`, `helpers`, or `common` dumping ground. Shared code should be small, stable, and free of feature-specific business rules.

## Dependency rules

1. HTTP handlers translate API Gateway events and responses; they do not contain business workflows.
2. Feature modules own their business rules and use cases.
3. DynamoDB access is implemented through the shared persistence infrastructure or feature-owned repositories.
4. A feature must not import another feature's private implementation. If features need to coordinate, expose a small application-level function or interface.
5. Frontend components call application/API functions; they do not directly access DynamoDB or AWS credentials.
6. Cognito authenticates users. The backend uses verified JWT claims to identify the caller and DynamoDB profile/role data to authorize domain operations.
7. The client never chooses its own `userId`; use the verified Cognito `sub`.

## Delivery approach

Implement features incrementally in this order:

1. Identity and user profile bootstrap using the existing Cognito and Users-table design.
2. Volunteer, shelter and collection-point onboarding.
3. Role and account-status authorization.
4. Matching API.
5. Claim transaction and claim API.
6. Pickup/delivery lifecycle.
7. Replace frontend demo/localStorage operations with API calls.

Keep the existing DynamoDB table design and single Lambda/API deployment. Change the schema only when a concrete workflow requires it, and document the migration alongside the code.
