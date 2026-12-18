# Local DynamoDB development (Node.js + TypeScript)

This repository uses DynamoDB Local for development. The Node.js scripts create the same seven tables and GSIs described in [database-schema.md](./database-schema.md). No AWS account or deployed database is needed for this local workflow.

## Requirements

- Node.js 20 or newer
- npm
- Docker Desktop with Docker Compose

## Start DynamoDB Local

From the repository root:

\`\`\`bash
docker compose up -d
docker compose ps
\`\`\`

DynamoDB Local listens on \`http://localhost:8000\`.

## Configure and install

Copy \`.env.example\` to \`backend/.env\` (or export the values in your shell). The scripts read environment variables from the shell; they do not automatically load dotenv files.

PowerShell:

\`\`\`powershell
Copy-Item .env.example backend/.env
$env:AWS_REGION="ap-south-1"
$env:AWS_ACCESS_KEY_ID="local"
$env:AWS_SECRET_ACCESS_KEY="local"
$env:DYNAMODB_ENDPOINT="http://localhost:8000"
$env:ENVIRONMENT="dev"
cd backend
npm install
\`\`\`

macOS/Linux:

\`\`\`bash
cp .env.example backend/.env
export AWS_REGION=ap-south-1
export AWS_ACCESS_KEY_ID=local
export AWS_SECRET_ACCESS_KEY=local
export DYNAMODB_ENDPOINT=http://localhost:8000
export ENVIRONMENT=dev
cd backend
npm install
\`\`\`

## Create tables and seed demo data

Run from the \`backend/\` directory:

\`\`\`bash
npm run db:create:local
npm run db:seed:local
\`\`\`

The seed creates two demo volunteers, one collection point, one shelter, one open blanket need and one available blanket bundle. The IDs are deterministic so the concurrency test can target the same records.

To reset all local data, stop the container and remove its volume, then start it again:

\`\`\`bash
docker compose down -v
docker compose up -d
cd backend
npm run db:reset:local
\`\`\`

## Test the duplicate-claim race

Run after seeding:

\`\`\`bash
npm run db:test:claim-race
\`\`\`

Two volunteers concurrently execute the same DynamoDB transaction pattern. Expected result:

- Exactly one transaction succeeds.
- The bundle becomes \`RESERVED\`.
- The need counters change once: \`reservedQty = 4\`, \`remainingQty = 6\`.
- The need version increments from 1 to 2.

Run the test only against a freshly seeded local database. It is intentionally a one-shot race test; after it passes, the bundle is reserved and the same test should not pass again until the local data is reset.

## Inspect the tables visually

Install AWS NoSQL Workbench, create a DynamoDB Local connection with endpoint \`http://localhost:8000\`, region \`ap-south-1\`, and dummy local credentials. Open the data model or operation builder to inspect table keys, GSIs and seeded records.

## AWS deployment vs local mode

- Local scripts set \`DYNAMODB_ENDPOINT=http://localhost:8000\` and use dummy credentials.
- In AWS Lambda, do not set \`DYNAMODB_ENDPOINT\`; use the Lambda execution role and real table names from environment variables/CloudFormation outputs.
- Never commit real AWS credentials or production data.
- DynamoDB Local does not deploy CloudFormation; the CloudFormation template remains the source for AWS provisioning.
