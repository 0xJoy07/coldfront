import "dotenv/config";
import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";

const client = new DynamoDBClient({
  region: process.env.AWS_REGION ?? "ap-south-1",
  endpoint: process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "local",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "local",
  },
});

async function main() {
  const result = await client.send(new ListTablesCommand({}));
  const tables = (result.TableNames ?? []).filter((name) => name.startsWith("blanket-run-"));
  console.log(`Found ${tables.length} Blanket Run tables:`);
  for (const name of tables) console.log(`- ${name}`);
}

main().catch((error) => {
  console.error("Could not list local tables:", error);
  process.exitCode = 1;
});
