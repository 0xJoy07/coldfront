import "dotenv/config";
import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";

const endpoint = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";

const client = new DynamoDBClient({
  region: process.env.AWS_REGION ?? "ap-south-1",
  endpoint,
  maxAttempts: 1,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "local",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "local",
  },
});

async function main() {
  console.log("Connecting to DynamoDB Local...");
  console.log("Endpoint:", endpoint);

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
