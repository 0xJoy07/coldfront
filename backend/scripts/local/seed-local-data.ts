import "./environment.js";
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";

const now = new Date().toISOString();
const regionId = "KOLKATA-CENTRAL";

const records: Array<[string, Record<string, unknown>]> = [
  ["users", { userId: "demo-volunteer-1", email: "volunteer1@example.test", displayName: "Demo Volunteer One", role: "VOLUNTEER", accountStatus: "ACTIVE", onboardingStatus: "APPROVED", serviceRegionId: regionId, createdAt: now, updatedAt: now }],
  ["users", { userId: "demo-volunteer-2", email: "volunteer2@example.test", displayName: "Demo Volunteer Two", role: "VOLUNTEER", accountStatus: "ACTIVE", onboardingStatus: "APPROVED", serviceRegionId: regionId, createdAt: now, updatedAt: now }],
  ["users", { userId: "demo-collection-manager", email: "collection@example.test", displayName: "Demo Collection Manager", role: "COLLECTION_MANAGER", accountStatus: "ACTIVE", onboardingStatus: "APPROVED", serviceRegionId: regionId, createdAt: now, updatedAt: now }],
  ["users", { userId: "demo-shelter-manager", email: "shelter@example.test", displayName: "Demo Shelter Manager", role: "SHELTER_MANAGER", accountStatus: "ACTIVE", onboardingStatus: "APPROVED", serviceRegionId: regionId, createdAt: now, updatedAt: now }],
  ["collection-points", {
    collectionPointId: "cp-demo-001", name: "Central Collection Point",
    address: { line1: "Demo Road", city: "Kolkata", state: "West Bengal", postalCode: "700001" },
    regionId, location: { lat: 22.5726, lng: 88.3639 }, managerId: "demo-collection-manager",
    status: "ACTIVE", statusPointSk: "ACTIVE#cp-demo-001", createdAt: now, updatedAt: now,
  }],
  ["shelters", {
    shelterId: "shelter-demo-001", name: "Central Demo Shelter", contactUserId: "demo-shelter-manager",
    address: { line1: "Demo Shelter Lane", city: "Kolkata", state: "West Bengal", postalCode: "700016" },
    regionId, location: { lat: 22.5550, lng: 88.3510 }, status: "ACTIVE",
    statusShelterSk: "ACTIVE#shelter-demo-001", createdAt: now, updatedAt: now,
  }],
  ["shelter-needs", {
    needId: "need-demo-001", shelterId: "shelter-demo-001", category: "BLANKET",
    requestedQty: 10, reservedQty: 0, inTransitQty: 0, deliveredQty: 0, remainingQty: 10,
    priority: "CRITICAL", neededBy: new Date(Date.now() + 3 * 86400000).toISOString(),
    status: "OPEN", version: 1, shelterNeedSk: "OPEN#BLANKET#need-demo-001",
    regionCategoryStatus: `${regionId}#BLANKET#OPEN`, priorityNeedSk: `0#${now}#need-demo-001`,
    createdAt: now, updatedAt: now,
  }],
  ["inventory-bundles", {
    bundleId: "bundle-demo-001", collectionPointId: "cp-demo-001", createdBy: "demo-collection-manager",
    category: "BLANKET", quantity: 4, condition: "GOOD", status: "AVAILABLE", regionId,
    location: { lat: 22.5726, lng: 88.3639 }, regionCategoryStatus: `${regionId}#BLANKET#AVAILABLE`,
    createdBundleSk: `${now}#bundle-demo-001`, statusBundleSk: "AVAILABLE#bundle-demo-001",
    createdAt: now, updatedAt: now,
  }],
];

async function main() {
  for (const [logicalName, item] of records) {
    const keyName = {
      users: "userId", "collection-points": "collectionPointId", shelters: "shelterId",
      "shelter-needs": "needId", "inventory-bundles": "bundleId",
    }[logicalName]!;
    await db.send(new PutCommand({
      TableName: tableName(logicalName),
      Item: item,
      ConditionExpression: "attribute_not_exists(#pk)",
      ExpressionAttributeNames: { "#pk": keyName },
    }));
    console.log(`+ seeded ${logicalName}: ${item[keyName]}`);
  }
  console.log("Seed complete. Run the claim race test next.");
}

main().catch((error) => {
  console.error("Seeding failed. If records already exist, recreate local tables or clear the local volume.", error);
  process.exitCode = 1;
});
