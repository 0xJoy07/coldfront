import "./environment.js";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";

const now = new Date().toISOString();
const bundleId = "bundle-demo-available-001";

const bundle = {
  bundleId,
  collectionPointId: "cp-demo-001",
  createdBy: "demo-collection-manager",
  category: "BLANKET",
  quantity: 6,
  condition: "GOOD",
  status: "AVAILABLE",
  regionId: "KOLKATA-CENTRAL",
  location: { lat: 22.5726, lng: 88.3639 },
  regionCategoryStatus: "KOLKATA-CENTRAL#BLANKET#AVAILABLE",
  createdBundleSk: `${now}#${bundleId}`,
  statusBundleSk: `AVAILABLE#${bundleId}`,
  createdAt: now,
  updatedAt: now,
};

async function main() {
  await db.send(new PutCommand({
    TableName: tableName("inventory-bundles"),
    Item: bundle,
    ConditionExpression: "attribute_not_exists(bundleId)",
  }));

  console.log("Available bundle seeded successfully:");
  console.table([{
    bundleId,
    category: bundle.category,
    quantity: bundle.quantity,
    status: bundle.status,
    collectionPointId: bundle.collectionPointId,
  }]);
  console.log("This bundle is AVAILABLE and has not been reserved.");
}

main().catch((error) => {
  if ((error as { name?: string }).name === "ConditionalCheckFailedException") {
    console.error(`Bundle ${bundleId} already exists. No record was changed.`);
  } else {
    console.error("Could not seed available bundle:", error);
  }
  process.exitCode = 1;
});
