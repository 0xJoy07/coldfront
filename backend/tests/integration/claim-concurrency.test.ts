import { randomUUID } from "node:crypto";
import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";
import { createClaim } from "../../src/modules/claims/application/claims.js";

const runId = randomUUID();
const regionId = "KOLKATA-CENTRAL";
const bundleId = "test-bundle-" + runId;
const needId = "test-need-" + runId;
const shelterId = "test-shelter-" + runId;
const collectionPointId = "test-cp-" + runId;
const claimIds: string[] = [];
const idempotencyKeys: string[] = [];
const bundleTable = tableName("inventory-bundles");
const needTable = tableName("shelter-needs");
const shelterTable = tableName("shelters");
const claimsTable = tableName("claims");
const idempotencyTable = tableName("idempotency");

async function seedFixture() {
  const now = new Date().toISOString();
  await Promise.all([
    db.send(new PutCommand({
      TableName: shelterTable,
      Item: { shelterId, name: "Claim test shelter", regionId, status: "ACTIVE" },
      ConditionExpression: "attribute_not_exists(shelterId)",
    })),
    db.send(new PutCommand({
      TableName: needTable,
      Item: {
        needId, shelterId, regionId, category: "BLANKET", requestedQty: 10,
        reservedQty: 0, inTransitQty: 0, deliveredQty: 0, remainingQty: 10,
        priority: "CRITICAL", status: "OPEN", version: 1,
        shelterNeedSk: "OPEN#BLANKET#" + needId,
        regionCategoryStatus: regionId + "#BLANKET#OPEN",
        priorityNeedSk: "0#" + now + "#" + needId, createdAt: now, updatedAt: now,
      },
      ConditionExpression: "attribute_not_exists(needId)",
    })),
    db.send(new PutCommand({
      TableName: bundleTable,
      Item: {
        bundleId, collectionPointId, createdBy: "claim-service-integration-test",
        category: "BLANKET", quantity: 4, condition: "GOOD", status: "AVAILABLE",
        regionId, location: { lat: 22.5726, lng: 88.3639 },
        regionCategoryStatus: regionId + "#BLANKET#AVAILABLE",
        createdBundleSk: now + "#" + bundleId, statusBundleSk: "AVAILABLE#" + bundleId,
        createdAt: now, updatedAt: now,
      },
      ConditionExpression: "attribute_not_exists(bundleId)",
    })),
  ]);
}

async function cleanup() {
  const claimRows = await db.send(new GetCommand({ TableName: bundleTable, Key: { bundleId } }));
  const activeClaimId = claimRows.Item?.activeClaimId as string | undefined;
  await Promise.all([
    db.send(new DeleteCommand({ TableName: bundleTable, Key: { bundleId } })),
    db.send(new DeleteCommand({ TableName: needTable, Key: { needId } })),
    db.send(new DeleteCommand({ TableName: shelterTable, Key: { shelterId } })),
    ...(activeClaimId ? [db.send(new DeleteCommand({ TableName: claimsTable, Key: { claimId: activeClaimId } }))] : []),
    ...idempotencyKeys.map((idempotencyKey) => db.send(new DeleteCommand({ TableName: idempotencyTable, Key: { idempotencyKey } }))),
  ]);
}

async function main() {
  try {
    await seedFixture();
    const requests = [
      { volunteerId: "test-volunteer-a-" + runId, idempotencyKey: "race-a-" + runId },
      { volunteerId: "test-volunteer-b-" + runId, idempotencyKey: "race-b-" + runId },
    ];
    for (const request of requests) {
      idempotencyKeys.push(request.volunteerId + "#CREATE_CLAIM#" + request.idempotencyKey);
    }
    const results = await Promise.all(requests.map(async (request) => {
      try {
        const result = await createClaim(request.volunteerId, regionId, {
          bundleId, needId, idempotencyKey: request.idempotencyKey,
        });
        if (!result.replayed) claimIds.push(result.claim.claimId);
        return { volunteerId: request.volunteerId, success: true, replayed: result.replayed, claimId: result.claim.claimId };
      } catch (error) {
        return { volunteerId: request.volunteerId, success: false, error: error instanceof Error ? error.message : "Unknown error" };
      }
    }));

    const [bundle, need] = await Promise.all([
      db.send(new GetCommand({ TableName: bundleTable, Key: { bundleId } })),
      db.send(new GetCommand({ TableName: needTable, Key: { needId } })),
    ]);
    console.table(results);
    console.log("Bundle status:", bundle.Item?.status);
    console.log("Need counters:", {
      reservedQty: need.Item?.reservedQty, remainingQty: need.Item?.remainingQty, version: need.Item?.version,
    });
    const winners = results.filter((result) => result.success);
    if (winners.length !== 1 || bundle.Item?.status !== "RESERVED" ||
        need.Item?.reservedQty !== 4 || need.Item?.remainingQty !== 6 || need.Item?.version !== 2) {
      throw new Error("Concurrency invariant failed: exactly one volunteer must reserve the bundle and demand counters must update once.");
    }

    const winnerRequest = requests.find((request) => request.volunteerId === winners[0].volunteerId)!;
    const replay = await createClaim(winnerRequest.volunteerId, regionId, {
      bundleId, needId, idempotencyKey: winnerRequest.idempotencyKey,
    });
    if (!replay.replayed || replay.claim.claimId !== winners[0].claimId) {
      throw new Error("Idempotency invariant failed: retry must return the original claim.");
    }
    console.log("PASS: production claim service allowed one winner, updated demand once, and replayed an idempotent retry.");
  } finally {
    await cleanup();
    console.log("Cleaned up isolated claim-service integration records.");
  }
}

main().catch((error) => {
  console.error("Claim service integration test failed:", error);
  throw error;
});
