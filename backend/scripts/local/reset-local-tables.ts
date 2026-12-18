import "dotenv/config";
import {
  DeleteTableCommand,
  DynamoDBClient,
  waitUntilTableNotExists,
} from "@aws-sdk/client-dynamodb";

const endpoint = process.env.DYNAMODB_ENDPOINT ?? "http://127.0.0.1:8000";
const parsedEndpoint = new URL(endpoint);
const allowedHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

if (!allowedHosts.has(parsedEndpoint.hostname)) {
  throw new Error(
    `Refusing to delete tables at non-local DynamoDB endpoint: ${endpoint}`,
  );
}

const client = new DynamoDBClient({
  region: process.env.AWS_REGION ?? "ap-south-1",
  endpoint,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "local",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "local",
  },
});

const environment = process.env.ENVIRONMENT ?? "dev";
const tableNames = [
  "users",
  "collection-points",
  "shelters",
  "shelter-needs",
  "inventory-bundles",
  "claims",
  "idempotency",
].map((name) => `blanket-run-${name}-${environment}`);

async function main() {
  console.warn("Deleting local Blanket Run DynamoDB tables...");

  for (const TableName of tableNames) {
    try {
      await client.send(new DeleteTableCommand({ TableName }));
      await waitUntilTableNotExists(
        { client, maxWaitTime: 60 },
        { TableName },
      );
      console.log(`- deleted: ${TableName}`);
    } catch (error) {
      if ((error as { name?: string }).name === "ResourceNotFoundException") {
        console.log(`= already absent: ${TableName}`);
        continue;
      }
      throw error;
    }
  }

  console.log("Local tables deleted. Recreate them with npm run dev:db:create.");
}

main().catch((error) => {
  console.error("Could not reset local DynamoDB tables:", error);
  process.exitCode = 1;
});
