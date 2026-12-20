import "./environment.js";
import { ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { client } from "../../src/infrastructure/persistence/dynamodb/client.js";

async function main() {
  console.log("Connecting to DynamoDB Local...");
  console.log("Endpoint:", process.env.DYNAMODB_ENDPOINT);

  try {
    const result = await client.send(new ListTablesCommand({}), {
      abortSignal: AbortSignal.timeout(8000),
    });

    const tables = (result.TableNames ?? []).filter((name) =>
      name.startsWith("blanket-run-"),
    );

    console.log("Connection successful!");
    console.log(`Found ${tables.length} Blanket Run tables:`);
    tables.forEach((name) => console.log("-", name));
  } finally {
    client.destroy();
  }
}

main().catch((error) => {
  console.error("DynamoDB connection failed:", error);
  process.exitCode = 1;
});
