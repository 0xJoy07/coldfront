import "dotenv/config";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

const { DYNAMODB_ENDPOINT: endpoint, ENVIRONMENT: environment = "dev" } = process.env;
if (!/^[a-z0-9-]+$/.test(environment)) throw new Error("Invalid ENVIRONMENT");
if (endpoint !== undefined) {
  const url = URL.parse(endpoint);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("DYNAMODB_ENDPOINT must be a local HTTP(S) URL");
  }
}

export const client = new DynamoDBClient({
  maxAttempts: 3,
  retryMode: "standard",
  region: process.env.AWS_REGION ?? "ap-south-1",
  ...(endpoint && { endpoint, credentials: { accessKeyId: "local", secretAccessKey: "local" } }),
});

export const db = DynamoDBDocumentClient.from(client, {
  marshallOptions: { removeUndefinedValues: true },
});

export const tableName = (logicalName: string) =>
  `blanket-run-${logicalName}-${environment}`;
