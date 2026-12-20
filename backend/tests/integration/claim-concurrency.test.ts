import "../../scripts/local/environment.js";
import { randomUUID } from "node:crypto";
import { DeleteCommand, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";
import { createClaim } from "../../src/modules/claims/application/claims.js";

const runId = randomUUID();
const regionId = "KOLKATA-CENTRAL";
const needId = "test-need-" + runId;
const sameBundleNeedId = "test-same-bundle-need-" + runId;
const shelterId = "test-shelter-" + runId;
const collectionPointId = "test-cp-" + runId;
const bundleIds = ["test-bundle-a-" + runId, "test-bundle-b-" + runId, "test-bundle-c-" + runId];
const claimIds: string[] = [];
const idempotencyKeys: string[] = [];
const bundleTable = tableName("inventory-bundles");
const needTable = tableName("shelter-needs");
const shelterTable = tableName("shelters");
const claimsTable = tableName("claims");
const idempotencyTable = tableName("idempotency");

async function seedFixture() {
  const now = new Date().toISOString();
  await db.send(new PutCommand({
    TableName: shelterTable,
    Item: { shelterId, name: "Claim test shelter", regionId, status: "ACTIVE" },
    ConditionExpression: "attribute_not_exists(shelterId)",
  }));
  for (const id of [needId, sameBundleNeedId]) {
    await db.send(new PutCommand({
      TableName: needTable,
      Item: {
        needId: id, shelterId, regionId, category: "BLANKET", requestedQty: 10,
        reservedQty: 0, inTransitQty: 0, deliveredQty: 0, remainingQty: 10,
        priority: "CRITICAL", status: "OPEN", version: 1,
        shelterNeedSk: "OPEN#BLANKET#" + id,
        regionCategoryStatus: regionId + "#BLANKET#OPEN",
        priorityNeedSk: "0#" + now + "#" + id, createdAt: now, updatedAt: now,
      },
      ConditionExpression: "attribute_not_exists(needId)",
    }));
  }
  for (const [index, id] of bundleIds.entries()) {
    await db.send(new PutCommand({
      TableName: bundleTable,
      Item: {
        bundleId: id, collectionPointId, createdBy: "claim-service-integration-test",
        category: "BLANKET", quantity: index === 2 ? 4 : 6, condition: "GOOD", status: "AVAILABLE",
        regionId, location: { lat: 22.5726, lng: 88.3639 },
        regionCategoryStatus: regionId + "#BLANKET#AVAILABLE",
        createdBundleSk: now + "#" + id, statusBundleSk: "AVAILABLE#" + id,
        createdAt: now, updatedAt: now,
      },
      ConditionExpression: "attribute_not_exists(bundleId)",
    }));
  }
}

function rememberRequest(volunteerId: string, key: string) {
  idempotencyKeys.push(volunteerId + "#CREATE_CLAIM#" + key);
}
async function attempt(volunteerId: string, bundleId: string, needId: string, key: string) {
  rememberRequest(volunteerId, key);
  try {
    const result = await createClaim(volunteerId, regionId, { bundleId, needId, idempotencyKey: key });
    if (!result.replayed) claimIds.push(result.claim.claimId);
    return { volunteerId, success: true, replayed: result.replayed, claimId: result.claim.claimId };
  } catch (error) {
    return { volunteerId, success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}
async function readNeed(id: string) {
  const result = await db.send(new GetCommand({ TableName: needTable, Key: { needId: id } }));
  return result.Item;
}
async function replayWinner(volunteerId: string, bundleId: string, targetNeedId: string, key: string, claimId?: string) {
  if (!claimId) throw new Error("Winning claim has no ID.");
  const result = await createClaim(volunteerId, regionId, { bundleId, needId: targetNeedId, idempotencyKey: key });
  if (!result.replayed || result.claim.claimId !== claimId) throw new Error("Idempotency retry did not return the original claim.");
}

async function cleanup() {
  const bundles = await Promise.all(bundleIds.map((bundleId) =>
    db.send(new GetCommand({ TableName: bundleTable, Key: { bundleId } }))));
  await Promise.all([
    ...bundleIds.map((bundleId) => db.send(new DeleteCommand({ TableName: bundleTable, Key: { bundleId } }))),
    db.send(new DeleteCommand({ TableName: needTable, Key: { needId } })),
    db.send(new DeleteCommand({ TableName: needTable, Key: { needId: sameBundleNeedId } })),
    db.send(new DeleteCommand({ TableName: shelterTable, Key: { shelterId } })),
    ...claimIds.map((claimId) => db.send(new DeleteCommand({ TableName: claimsTable, Key: { claimId } }))),
    ...idempotencyKeys.map((idempotencyKey) => db.send(new DeleteCommand({ TableName: idempotencyTable, Key: { idempotencyKey } }))),
  ]);
  for (const bundle of bundles) {
    const activeClaimId = bundle.Item?.activeClaimId as string | undefined;
    if (activeClaimId && !claimIds.includes(activeClaimId)) {
      await db.send(new DeleteCommand({ TableName: claimsTable, Key: { claimId: activeClaimId } }));
    }
  }
}

async function main() {
  try {
    await seedFixture();

    // Two different bundles compete for only ten pieces of demand. Only one six-piece reservation may commit.
    const demandRace = await Promise.all([
      attempt("test-volunteer-demand-a-" + runId, bundleIds[0], needId, "demand-race-a-" + runId),
      attempt("test-volunteer-demand-b-" + runId, bundleIds[1], needId, "demand-race-b-" + runId),
    ]);
    const demandWinners = demandRace.filter((result) => result.success);
    const demand = await readNeed(needId);
    const demandBundleStates = await Promise.all(bundleIds.slice(0, 2).map(async (id) =>
      (await db.send(new GetCommand({ TableName: bundleTable, Key: { bundleId: id } }))).Item?.status));
    console.table(demandRace);
    if (demandWinners.length !== 1 || demand?.reservedQty !== 6 || demand?.remainingQty !== 4 ||
        demand?.version !== 2 || demandBundleStates.filter((status) => status === "RESERVED").length !== 1) {
      throw new Error("Demand concurrency invariant failed: two six-piece bundles must not reserve more than ten pieces of demand.");
    }
    const demandWinnerIndex = demandRace.findIndex((result) => result.success);
    const demandWinnerRequest = demandWinnerIndex === 0
      ? { volunteerId: "test-volunteer-demand-a-" + runId, bundleId: bundleIds[0], key: "demand-race-a-" + runId }
      : { volunteerId: "test-volunteer-demand-b-" + runId, bundleId: bundleIds[1], key: "demand-race-b-" + runId };
    await replayWinner(demandWinnerRequest.volunteerId, demandWinnerRequest.bundleId, needId, demandWinnerRequest.key, demandWinners[0].claimId);

    // Two volunteers compete for the same bundle. Exactly one may reserve it.
    const bundleRace = await Promise.all([
      attempt("test-volunteer-bundle-a-" + runId, bundleIds[2], sameBundleNeedId, "bundle-race-a-" + runId),
      attempt("test-volunteer-bundle-b-" + runId, bundleIds[2], sameBundleNeedId, "bundle-race-b-" + runId),
    ]);
    const bundleWinners = bundleRace.filter((result) => result.success);
    const [sameBundle, sameBundleNeed] = await Promise.all([
      db.send(new GetCommand({ TableName: bundleTable, Key: { bundleId: bundleIds[2] } })),
      readNeed(sameBundleNeedId),
    ]);
    console.table(bundleRace);
    if (bundleWinners.length !== 1 || sameBundle.Item?.status !== "RESERVED" ||
        sameBundleNeed?.reservedQty !== 4 || sameBundleNeed?.remainingQty !== 6 || sameBundleNeed?.version !== 2) {
      throw new Error("Bundle concurrency invariant failed: exactly one volunteer must reserve a bundle.");
    }
    const bundleWinnerIndex = bundleRace.findIndex((result) => result.success);
    const bundleWinnerRequest = bundleWinnerIndex === 0
      ? { volunteerId: "test-volunteer-bundle-a-" + runId, key: "bundle-race-a-" + runId }
      : { volunteerId: "test-volunteer-bundle-b-" + runId, key: "bundle-race-b-" + runId };
    await replayWinner(bundleWinnerRequest.volunteerId, bundleIds[2], sameBundleNeedId, bundleWinnerRequest.key, bundleWinners[0].claimId);

    console.log("PASS: production claim service prevents aggregate demand over-allocation, duplicate bundle claims, and duplicate retry writes.");
  } finally {
    await cleanup();
    console.log("Cleaned up isolated claim-service integration records.");
  }
}

main().catch((error) => {
  console.error("Claim service integration test failed:", error);
  throw error;
});
