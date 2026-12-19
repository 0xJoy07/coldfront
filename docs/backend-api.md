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
| POST | `/v1/auth/register` | Create Cognito account and send verification code |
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
| POST | `/v1/onboarding` | Verified Cognito email | Create volunteer/shelter/collection-point profile |
| GET | `/v1/admin/onboarding` | Active ADMIN profile | List pending organization applications |
| PATCH | `/v1/admin/onboarding/{userId}` | Active ADMIN profile | Approve or reject an application |

`GET /health` remains public. All other `/v1/*` routes use the API Gateway JWT authorizer unless explicitly listed as public above.

## Registration and onboarding lifecycle

1. User registers with email, password, display name and optional E.164 phone.
2. Cognito sends a verification code to the email address.
3. User confirms the code and signs in.
4. Frontend submits onboarding with one of three allowed roles: `VOLUNTEER`, `SHELTER_MANAGER`, or `COLLECTION_MANAGER`.
5. Backend gets the permanent `userId` from the verified JWT `sub`, not from request input.
6. Volunteer profile is created as `ACTIVE`.
7. Shelter and collection-point profiles are created as `PENDING_REVIEW`. The related shelter starts as `VERIFICATION_PENDING`; the collection point starts as `INACTIVE`.
8. An active administrator reviews the request. Approval activates the user and organization in one DynamoDB transaction. Rejection disables the account.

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

The dashboard now reads the real user profile. Its inventory/needs/matching operations are still explicitly demo-only and remain in browser storage until their API modules are implemented.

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
- Pending organization accounts can sign in and view their review state, but must not use protected operational endpoints.
- Do not expose the Lambda through an unauthenticated Function URL.
