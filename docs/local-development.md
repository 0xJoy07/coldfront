# Local DynamoDB development (Node.js + TypeScript)

This repository uses DynamoDB Local and AWS SDK for JavaScript v3. The scripts create the seven tables and GSIs described in [database-schema.md](./database-schema.md). No AWS account or deployed database is needed for local development.

## Requirements
- Node.js 20 or newer
- npm
- Docker Desktop with Docker Compose

## Start DynamoDB Local and the visual browser
From the repository root:
```powershell
docker compose up -d
docker compose ps
```

- DynamoDB API: `http://localhost:8000`
- DynamoDB Admin UI: `http://localhost:8001`

Open `http://localhost:8001` in your browser to view tables, browse items, and run queries. The admin UI connects to the local DynamoDB container over the Docker network.

## Configure and install
From the repository root in PowerShell:
```powershell
Copy-Item .env.example backend/.env
cd backend
npm install
```

The scripts load `backend/.env` automatically using `dotenv/config`. The example file points to DynamoDB Local and uses dummy credentials only.

## Create tables and seed demo data
Run from `backend/`:
```powershell
npm run db:create:local
npm run db:seed:local
```

Refresh `http://localhost:8001`. You should see seven tables with the `blanket-run-` prefix. Open `blanket-run-inventory-bundles-dev` to inspect the demo bundle and `blanket-run-shelter-needs-dev` to inspect the shelter need.

## Test duplicate-claim protection
Run after seeding:
```powershell
npm run db:test:claim-race
```

Exactly one of the two concurrent claim attempts should succeed. The bundle becomes `RESERVED`; the need counters should show `reservedQty = 4`, `remainingQty = 6`, and `version = 2`. Refresh the admin UI to see the updated records.

Run the race test only on freshly seeded data. To reset the local database from the repository root:
```powershell
docker compose down -v
docker compose up -d
cd backend
npm run db:reset:local
```

## AWS SDK usage
- `src/db/client.ts` exports the AWS SDK v3 `DynamoDBDocumentClient` and environment-aware `tableName()` helper.
- `src/db/create-local-tables.ts` creates all seven tables and GSIs using `@aws-sdk/client-dynamodb`.
- `src/db/seed-local-data.ts` inserts deterministic demo records using `@aws-sdk/lib-dynamodb`.
- `src/db/test-claim-concurrency.ts` exercises atomic transactions and conditional writes.

When deploying to AWS Lambda, remove `DYNAMODB_ENDPOINT` and use the Lambda execution role. Never commit real AWS credentials. DynamoDB Local is for development only; it does not provision AWS resources.
