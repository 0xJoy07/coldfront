import "./environment.js";
import {
  DeleteTableCommand,
  waitUntilTableNotExists,
} from "@aws-sdk/client-dynamodb";
import { client, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";

const tableNames = [
  "users",
  "collection-points",
  "shelters",
  "shelter-needs",
  "inventory-bundles",
  "claims",
  "idempotency",
].map(tableName);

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
