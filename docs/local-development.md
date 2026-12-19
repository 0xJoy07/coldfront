# Local DynamoDB development

The backend uses DynamoDB Local and AWS SDK for JavaScript v3. The local scripts create the seven tables and GSIs defined in [database-schema.md](./database-schema.md). No AWS account is required.

## Requirements

- Node.js 20 or newer
- npm
- Docker Desktop with Docker Compose

## Start DynamoDB Local

From the repository root:

```powershell
docker compose up -d
docker compose ps
```

- DynamoDB API: `http://localhost:8000`
- DynamoDB Admin UI: `http://localhost:8001`

The DynamoDB Local container runs in in-memory mode. Its data is lost when the container is restarted.

## Configure and install

From the repository root:

```powershell
Copy-Item backend/.env.example backend/.env
cd backend
npm install
```

The backend scripts load `backend/.env` automatically. The example file uses DynamoDB Local and dummy credentials.

## Create and seed the local database

Run from `backend/`:

```powershell
npm run dev:db:create
npm run dev:db:seed
npm run dev:db:seed:bundle
npm run dev:db:list
```

Open `http://localhost:8001` to inspect the seven `blanket-run-*-dev` tables. The Users table includes `byOnboardingStatus` for the administrator review queue. If your local tables were created before this index was added, run the reset command below to recreate the schema.

To completely reset the local database and recreate the demo records:

```powershell
npm run dev:db:reset
```

**Warning:** the reset command deletes all seven configured tables. The reset script refuses to run unless `DYNAMODB_ENDPOINT` points to localhost or 127.0.0.1.

## Run checks

Run from `backend/`:

```powershell
npm run test:unit:api
npm run test:integration:matching
npm run test:integration:claim-race
npm run typecheck
npm run build
```

The two integration tests require DynamoDB Local to be running and the tables to exist. The claim-race test creates uniquely named temporary records and removes them afterward. It should report exactly one successful claim.

## AWS SDK configuration

- `src/infrastructure/persistence/dynamodb/client.ts` exports the shared DynamoDB document client and environment-aware `tableName()` helper.
- `scripts/local/create-local-tables.ts` creates the tables and GSIs.
- `scripts/local/seed-local-data.ts` inserts the base demo users, collection point, shelter, need and bundle.
- `scripts/local/seed-available-bundle.ts` inserts an additional available bundle.

When deploying to AWS Lambda, remove `DYNAMODB_ENDPOINT` and use the Lambda execution role. Never commit real AWS credentials. DynamoDB Local is for development only; it does not create AWS resources.
