# Backend API foundation

The backend is an AWS Lambda function behind an API Gateway **HTTP API**. API Gateway uses a Cognito User Pool JWT authorizer to validate bearer tokens before protected requests reach Lambda.

## Structure

```text
backend/src/
├── index.ts                         # Stable Lambda export
├── interfaces/http/                 # API Gateway adapter
├── modules/                         # Business features/use cases
├── infrastructure/persistence/      # DynamoDB adapters
└── shared/http/                     # Auth, errors, validation and types

backend/scripts/local/               # Local DynamoDB tooling
backend/tests/                       # Unit and integration tests
```

## Current routes

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | API health check |
| GET | `/v1/me` | Cognito JWT | Returns the authenticated user's Cognito identity and roles |

Unknown routes return a JSON 404. Errors use a consistent `{ error: { code, message }, requestId }` envelope. Unexpected exceptions are logged server-side and return a generic 500 response.

## Authentication flow

1. The client sends `Authorization: Bearer <Cognito access or ID token>`.
2. API Gateway's JWT authorizer validates the token signature, issuer, expiry and audience.
3. API Gateway injects verified JWT claims into `requestContext.authorizer.jwt.claims`.
4. `requireAuth(event)` requires a verified `sub` and returns a normalized user context.
5. `requireRoles(user, ["VOLUNTEER"])` can protect role-specific handlers.

The API does not decode an unverified bearer token itself. Configure the User Pool app client ID as the JWT audience. If role authorization is needed, issue a `custom:role` claim or Cognito groups; the middleware supports both.

## Request validation

Use `parseJsonBody(event, validator)` inside POST/PATCH handlers. The helper enforces a JSON content type, decodes base64 payloads, parses JSON and delegates shape validation. `objectBody` and `requiredString` are included as small reusable validators. Add route-specific field and enum checks rather than trusting client payloads.

## Deploy prerequisites

- AWS SAM CLI
- An AWS account and configured AWS CLI credentials
- An existing Cognito User Pool in the deployment region
- A Cognito app client configured for the frontend's authentication flow
- The seven DynamoDB tables created from `infrastructure/dynamodb.yaml` for the same environment

The SAM template is `infrastructure/template.yaml`. It provisions the HTTP API, Cognito JWT authorizer, Lambda function, Lambda execution role permissions, CORS and API routes. It expects the DynamoDB tables and Cognito User Pool to exist already.

From the repository root in PowerShell:

```powershell
cd backend
npm ci
npm run typecheck
npm run test:unit:api
npm run build
cd ..
sam validate --lint --template-file infrastructure/template.yaml
sam build --template-file infrastructure/template.yaml
sam deploy --guided
```

When prompted, provide the existing User Pool ID and app client ID as `CognitoUserPoolId` and `CognitoAppClientId`. Set `Environment` to the same suffix used by the DynamoDB tables. Enter comma-separated allowed frontend origins, including the deployed frontend URL.

After deployment, use the `ApiBaseUrl` stack output:

```powershell
$api = "https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com/dev"
Invoke-RestMethod "$api/health"
```

A protected identity request requires a real Cognito JWT:

```powershell
$token = "YOUR_COGNITO_JWT"
Invoke-RestMethod "$api/v1/me" -Headers @{ Authorization = "Bearer $token" }
```

## Security notes

- Never accept a user ID from the request body as the authenticated identity; use the verified Cognito `sub`.
- API Gateway is the JWT trust boundary. Do not expose the Lambda function through an unauthenticated Function URL.
- Keep the health endpoint public but do not return environment variables, table names or secrets from it.
- Restrict CORS to known frontend origins in deployed environments.
- The current `/v1/me` route is an identity/bootstrap endpoint; domain routes will be added on top of this foundation.


See [Backend Architecture](backend-architecture.md) for the folder conventions, dependency boundaries and feature-module layout.
