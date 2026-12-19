import "dotenv/config";
import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  UpdateTimeToLiveCommand,
  waitUntilTableExists,
  type CreateTableCommandInput,
} from "@aws-sdk/client-dynamodb";

const client = new DynamoDBClient({
  region: process.env.AWS_REGION ?? "ap-south-1",
  endpoint: process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "local",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "local",
  },
});

const env = process.env.ENVIRONMENT ?? "dev";
const table = (name: string) => `blanket-run-${name}-${env}`;
const s = (AttributeName: string) => ({ AttributeName, AttributeType: "S" as const });
const key = (AttributeName: string, KeyType: "HASH" | "RANGE") => ({ AttributeName, KeyType });

const definitions: CreateTableCommandInput[] = [
  { TableName: table("users"), BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [s("userId"), s("orgRolePk"), s("roleUserSk"), s("onboardingStatusPk"), s("onboardingStatusSk")], KeySchema: [key("userId", "HASH")], GlobalSecondaryIndexes: [{ IndexName: "byOrganizationRole", KeySchema: [key("orgRolePk", "HASH"), key("roleUserSk", "RANGE")], Projection: { ProjectionType: "ALL" } }, { IndexName: "byOnboardingStatus", KeySchema: [key("onboardingStatusPk", "HASH"), key("onboardingStatusSk", "RANGE")], Projection: { ProjectionType: "ALL" } }] },
  { TableName: table("collection-points"), BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [s("collectionPointId"), s("regionId"), s("statusPointSk"), s("managerId")], KeySchema: [key("collectionPointId", "HASH")], GlobalSecondaryIndexes: [{ IndexName: "byRegionAndStatus", KeySchema: [key("regionId", "HASH"), key("statusPointSk", "RANGE")], Projection: { ProjectionType: "ALL" } }, { IndexName: "byManager", KeySchema: [key("managerId", "HASH"), key("collectionPointId", "RANGE")], Projection: { ProjectionType: "ALL" } }] },
  { TableName: table("shelters"), BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [s("shelterId"), s("regionId"), s("statusShelterSk"), s("contactUserId")], KeySchema: [key("shelterId", "HASH")], GlobalSecondaryIndexes: [{ IndexName: "byRegionAndStatus", KeySchema: [key("regionId", "HASH"), key("statusShelterSk", "RANGE")], Projection: { ProjectionType: "ALL" } }, { IndexName: "byContactUser", KeySchema: [key("contactUserId", "HASH"), key("shelterId", "RANGE")], Projection: { ProjectionType: "ALL" } }] },
  { TableName: table("shelter-needs"), BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [s("needId"), s("shelterId"), s("shelterNeedSk"), s("regionCategoryStatus"), s("priorityNeedSk")], KeySchema: [key("needId", "HASH")], GlobalSecondaryIndexes: [{ IndexName: "byShelterAndStatus", KeySchema: [key("shelterId", "HASH"), key("shelterNeedSk", "RANGE")], Projection: { ProjectionType: "ALL" } }, { IndexName: "byRegionCategoryStatus", KeySchema: [key("regionCategoryStatus", "HASH"), key("priorityNeedSk", "RANGE")], Projection: { ProjectionType: "ALL" } }] },
  { TableName: table("inventory-bundles"), BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [s("bundleId"), s("regionCategoryStatus"), s("createdBundleSk"), s("collectionPointId"), s("statusBundleSk")], KeySchema: [key("bundleId", "HASH")], GlobalSecondaryIndexes: [{ IndexName: "byRegionCategoryStatus", KeySchema: [key("regionCategoryStatus", "HASH"), key("createdBundleSk", "RANGE")], Projection: { ProjectionType: "ALL" } }, { IndexName: "byCollectionPoint", KeySchema: [key("collectionPointId", "HASH"), key("statusBundleSk", "RANGE")], Projection: { ProjectionType: "ALL" } }] },
  { TableName: table("claims"), BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [s("claimId"), s("volunteerId"), s("volunteerClaimSk"), s("shelterId"), s("shelterClaimSk"), s("bundleId"), s("bundleClaimSk")], KeySchema: [key("claimId", "HASH")], GlobalSecondaryIndexes: [{ IndexName: "byVolunteer", KeySchema: [key("volunteerId", "HASH"), key("volunteerClaimSk", "RANGE")], Projection: { ProjectionType: "ALL" } }, { IndexName: "byShelter", KeySchema: [key("shelterId", "HASH"), key("shelterClaimSk", "RANGE")], Projection: { ProjectionType: "ALL" } }, { IndexName: "byBundle", KeySchema: [key("bundleId", "HASH"), key("bundleClaimSk", "RANGE")], Projection: { ProjectionType: "ALL" } }] },
  { TableName: table("idempotency"), BillingMode: "PAY_PER_REQUEST", AttributeDefinitions: [s("idempotencyKey")], KeySchema: [key("idempotencyKey", "HASH")] },
];

async function main() {
  for (const definition of definitions) {
    const name = definition.TableName!;
    try {
      await client.send(new DescribeTableCommand({ TableName: name }));
      console.log(`✓ exists: ${name}`);
      continue;
    } catch (error) {
      if ((error as { name?: string }).name !== "ResourceNotFoundException") throw error;
    }
    await client.send(new CreateTableCommand(definition));
    await waitUntilTableExists({ client, maxWaitTime: 60 }, { TableName: name });
    console.log(`+ created: ${name}`);
  }
  await client.send(new UpdateTimeToLiveCommand({
    TableName: table("idempotency"),
    TimeToLiveSpecification: { AttributeName: "expiresAt", Enabled: true },
  }));
  console.log("✓ TTL enabled on idempotency table");
  console.log(`Local schema ready (${definitions.length} tables).`);
}

main().catch((error) => {
  console.error("Could not create local tables:", error);
  process.exitCode = 1;
});
