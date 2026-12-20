# Coldfront

Coldfront coordinates winter supply deliveries. Collection managers publish inventory, shelters report demand, and volunteers reserve, collect and deliver bundles. Administrators review applications before accounts can operate.

## Architecture

The React and TypeScript dashboard calls an HTTP API protected by Amazon Cognito. A Node.js Lambda handles requests. DynamoDB transactions coordinate claims, inventory, demand and retry records. A scheduled Lambda releases overdue reservations. CloudWatch, X-Ray and SNS provide operational visibility.

## Development

Use Node.js 22, npm and Docker Compose. From the repository root in PowerShell, run the following commands with Docker running.

~~~powershell
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
docker compose up -d dynamodb-local
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
npm.cmd run dev:db:create --prefix backend
~~~

Set VITE_API_BASE_URL in frontend/.env to the development API including its stage. Restart Vite after changing environment variables. For a local SAM API, configure Cognito as described in the [API guide](docs/backend-api.md). DynamoDB Local alone cannot authenticate users. VITE_DEMO_MODE=true uses sample operations with real authentication and profile updates.

~~~powershell
npm.cmd run dev --prefix frontend
~~~

## Verification

~~~powershell
node infrastructure/tests/production-config.test.mjs
npm.cmd run build --prefix backend
npm.cmd run build --prefix frontend
Push-Location backend
node --import tsx --test tests/unit/*.ts
Pop-Location
~~~

Use fresh development tables for the integration sequence in [CI](.github/workflows/ci.yml). The matching test requires seeded data when EXPECT_MATCHES is true. Never point local scripts at production.

## Deployment

Review the [release checklist](docs/production-readiness.md) and [database recovery guide](docs/database-schema.md). Release the reservation deadline index before the expiry worker. Deploy refresh-aware clients and API before enabling Cognito refresh rotation. Verify role changes, sign-out and claim retries against development AWS resources before promotion.

[API contract](docs/backend-api.md) · [Security reporting](SECURITY.md) · [Contributing](CONTRIBUTING.md)
