import "../../scripts/local/environment.js";
import { randomUUID } from "node:crypto";
import { DeleteCommand, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";
import {
  cancelClaim, confirmDelivery, confirmPickup, createClaim, expireReservation,
} from "../../src/modules/claims/application/claims.js";

const runId = randomUUID();
const regionId = "KOLKATA-CENTRAL";
const shelterId = "lifecycle-shelter-" + runId;
const lifecycleNeedId = "lifecycle-need-" + runId;
const cancelNeedId = "cancel-need-" + runId;
const lifecycleBundleId = "lifecycle-bundle-" + runId;
const cancelBundleId = "cancel-bundle-" + runId;
const volunteerId = "lifecycle-volunteer-" + runId;
const cancelVolunteerId = "cancel-volunteer-" + runId;
const reclaimerVolunteerId = "reclaimer-volunteer-" + runId;
const claimsTable = tableName("claims");
const bundleTable = tableName("inventory-bundles");
const needTable = tableName("shelter-needs");
const shelterTable = tableName("shelters");
const idempotencyTable = tableName("idempotency");
const claimIds: string[] = [];
const idempotencyKeys: string[] = [];

function rememberKey(userId: string, operation: string, key: string) {
  idempotencyKeys.push(userId + "#" + operation + "#" + key);
}
async function read(table: string, key: Record<string, string>) {
  return (await db.send(new GetCommand({ TableName: table, Key: key, ConsistentRead: true }))).Item;
}
async function seed() {
  const now = new Date().toISOString();
  await db.send(new PutCommand({
    TableName: shelterTable,
    Item: { shelterId, name: "Lifecycle integration shelter", regionId, status: "ACTIVE" },
    ConditionExpression: "attribute_not_exists(shelterId)",
  }));
  for (const [id, quantity] of [[lifecycleNeedId, 10], [cancelNeedId, 10]] as const) {
    await db.send(new PutCommand({
      TableName: needTable,
      Item: {
        needId: id, shelterId, regionId, category: "BLANKET", requestedQty: quantity,
        reservedQty: 0, inTransitQty: 0, deliveredQty: 0, remainingQty: quantity,
        priority: "HIGH", status: "OPEN", version: 1,
        shelterNeedSk: "OPEN#BLANKET#" + id,
        regionCategoryStatus: regionId + "#BLANKET#OPEN",
        priorityNeedSk: "1#" + now + "#" + id, createdAt: now, updatedAt: now,
      },
      ConditionExpression: "attribute_not_exists(needId)",
    }));
  }
  for (const [id, quantity] of [[lifecycleBundleId, 4], [cancelBundleId, 3]] as const) {
    await db.send(new PutCommand({
      TableName: bundleTable,
      Item: {
        bundleId: id, collectionPointId: "lifecycle-cp-" + runId,
        createdBy: "claim-lifecycle-integration-test", category: "BLANKET",
        quantity, condition: "GOOD", status: "AVAILABLE", regionId,
        location: { lat: 22.5535, lng: 88.3520 },
        regionCategoryStatus: regionId + "#BLANKET#AVAILABLE",
        createdBundleSk: now + "#" + id, statusBundleSk: "AVAILABLE#" + id,
        createdAt: now, updatedAt: now,
      },
      ConditionExpression: "attribute_not_exists(bundleId)",
    }));
  }
}
async function makeClaim(userId: string, bundleId: string, needId: string, key: string) {
  rememberKey(userId, "CREATE_CLAIM", key);
  const result = await createClaim(userId, regionId, { bundleId, needId, idempotencyKey: key });
  if (result.replayed) throw new Error("Fixture claim unexpectedly replayed.");
  claimIds.push(result.claim.claimId);
  return result.claim;
}
async function action(
  fn: (userId: string, claimId: string, key: string) => Promise<{claim: {claimId: string; status: string}; replayed: boolean}>,
  userId: string, operation: string, claimId: string, key: string,
) {
  rememberKey(userId, operation, key);
  return fn(userId, claimId, key);
}
async function expectConflict(promise: Promise<unknown>, label: string) {
  try { await promise; } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 409) return;
    throw error;
  }
  throw new Error(label + " should have returned a conflict.");
}
async function cleanup() {
  await Promise.all([
    db.send(new DeleteCommand({ TableName: bundleTable, Key: { bundleId: lifecycleBundleId } })),
    db.send(new DeleteCommand({ TableName: bundleTable, Key: { bundleId: cancelBundleId } })),
    db.send(new DeleteCommand({ TableName: needTable, Key: { needId: lifecycleNeedId } })),
    db.send(new DeleteCommand({ TableName: needTable, Key: { needId: cancelNeedId } })),
    db.send(new DeleteCommand({ TableName: shelterTable, Key: { shelterId } })),
    ...claimIds.map((claimId) => db.send(new DeleteCommand({ TableName: claimsTable, Key: { claimId } }))),
    ...idempotencyKeys.map((idempotencyKey) =>
      db.send(new DeleteCommand({ TableName: idempotencyTable, Key: { idempotencyKey } }))),
  ]);
}

async function main() {
  try {
    await seed();

    const deliveryClaim = await makeClaim(volunteerId, lifecycleBundleId, lifecycleNeedId, "create-delivery-" + runId);
    const pickup = await action(confirmPickup, volunteerId, "PICKUP", deliveryClaim.claimId, "pickup-" + runId);
    if (pickup.claim.status !== "IN_TRANSIT" || pickup.replayed) throw new Error("Pickup did not transition claim to IN_TRANSIT.");
    const pickupRetry = await action(confirmPickup, volunteerId, "PICKUP", deliveryClaim.claimId, "pickup-" + runId);
    if (!pickupRetry.replayed || pickupRetry.claim.status !== "IN_TRANSIT") throw new Error("Pickup retry was not idempotent.");

    const afterPickup = await read(needTable, { needId: lifecycleNeedId });
    const bundleAfterPickup = await read(bundleTable, { bundleId: lifecycleBundleId });
    if (afterPickup?.reservedQty !== 0 || afterPickup?.inTransitQty !== 4 ||
        afterPickup?.deliveredQty !== 0 || afterPickup?.remainingQty !== 6 ||
        afterPickup?.version !== 3 || bundleAfterPickup?.status !== "IN_TRANSIT") {
      throw new Error("Pickup counters or bundle state are inconsistent.");
    }

    await expectConflict(
      confirmPickup(volunteerId, deliveryClaim.claimId, "pickup-again-" + runId),
      "A second pickup with a new idempotency key",
    );
    await expectConflict(
      cancelClaim(volunteerId, deliveryClaim.claimId, "cancel-after-pickup-" + runId),
      "Cancellation after pickup",
    );

    const delivery = await action(confirmDelivery, volunteerId, "DELIVERY", deliveryClaim.claimId, "delivery-" + runId);
    if (delivery.claim.status !== "DELIVERED" || delivery.replayed) throw new Error("Delivery did not transition claim to DELIVERED.");
    const deliveryRetry = await action(confirmDelivery, volunteerId, "DELIVERY", deliveryClaim.claimId, "delivery-" + runId);
    if (!deliveryRetry.replayed || deliveryRetry.claim.status !== "DELIVERED") throw new Error("Delivery retry was not idempotent.");

    const afterDelivery = await read(needTable, { needId: lifecycleNeedId });
    const bundleAfterDelivery = await read(bundleTable, { bundleId: lifecycleBundleId });
    if (afterDelivery?.reservedQty !== 0 || afterDelivery?.inTransitQty !== 0 ||
        afterDelivery?.deliveredQty !== 4 || afterDelivery?.remainingQty !== 6 ||
        afterDelivery?.version !== 4 || bundleAfterDelivery?.status !== "DELIVERED") {
      throw new Error("Delivery counters or bundle state are inconsistent.");
    }
    await expectConflict(
      cancelClaim(volunteerId, deliveryClaim.claimId, "cancel-after-delivery-" + runId),
      "Cancellation after delivery",
    );

    const cancellableClaim = await makeClaim(
      cancelVolunteerId, cancelBundleId, cancelNeedId, "create-cancel-" + runId,
    );
    const cancellation = await action(
      cancelClaim, cancelVolunteerId, "CANCEL", cancellableClaim.claimId, "cancel-" + runId,
    );
    if (cancellation.claim.status !== "CANCELLED" || cancellation.replayed) throw new Error("Cancellation did not mark the claim CANCELLED.");
    const cancellationRetry = await action(
      cancelClaim, cancelVolunteerId, "CANCEL", cancellableClaim.claimId, "cancel-" + runId,
    );
    if (!cancellationRetry.replayed || cancellationRetry.claim.status !== "CANCELLED") {
      throw new Error("Cancellation retry was not idempotent.");
    }

    const afterCancel = await read(needTable, { needId: cancelNeedId });
    const bundleAfterCancel = await read(bundleTable, { bundleId: cancelBundleId });
    const cancelledRecord = await read(claimsTable, { claimId: cancellableClaim.claimId });
    if (afterCancel?.reservedQty !== 0 || afterCancel?.inTransitQty !== 0 ||
        afterCancel?.deliveredQty !== 0 || afterCancel?.remainingQty !== 10 ||
        afterCancel?.version !== 3 || afterCancel?.status !== "OPEN" ||
        bundleAfterCancel?.status !== "AVAILABLE" || bundleAfterCancel?.activeClaimId !== undefined ||
        bundleAfterCancel?.reservedForNeedId !== undefined || cancelledRecord?.status !== "CANCELLED") {
      throw new Error("Cancellation did not atomically release inventory and restore demand.");
    }

    const reclaimed = await makeClaim(
      reclaimerVolunteerId, cancelBundleId, cancelNeedId, "reclaim-after-cancel-" + runId,
    );
    const bundleAfterReclaim = await read(bundleTable, { bundleId: cancelBundleId });
    if (reclaimed.status !== "RESERVED" || bundleAfterReclaim?.status !== "RESERVED") {
      throw new Error("A cancelled bundle was not available for a new claim.");
    }

    const { claimId, reservedUntil, claimedAt } = reclaimed;
    if (!reservedUntil || Date.parse(reservedUntil) - Date.parse(claimedAt) !== 7200000) {
      throw new Error("Expected a two-hour reservation.");
    }
    await expectConflict(expireReservation(reclaimerVolunteerId, claimId), "Early release");
    await db.send(new UpdateCommand({
      TableName: claimsTable, Key: { claimId }, UpdateExpression: "SET reservedUntil = :past",
      ExpressionAttributeValues: { ":past": new Date(Date.now() - 1000).toISOString() },
    }));
    await expectConflict(confirmPickup(reclaimerVolunteerId, claimId, "late-" + runId), "Late pickup");
    rememberKey(reclaimerVolunteerId, "EXPIRE", "expire-" + claimId);
    const expired = await expireReservation(reclaimerVolunteerId, claimId);
    const retry = await expireReservation(reclaimerVolunteerId, claimId);
    const restored = await read(needTable, { needId: cancelNeedId });
    const released = await read(bundleTable, { bundleId: cancelBundleId });
    if (!expired.claim.expiredAt || !retry.replayed || restored?.remainingQty !== 10 ||
        restored.reservedQty !== 0 || released?.status !== "AVAILABLE") {
      throw new Error("Expired reservation did not release exactly once.");
    }

    console.log("PASS: expiry, pickup, delivery, cancellation, reservation counters, bundle reuse, state guards and lifecycle idempotency.");
  } finally {
    await cleanup();
    console.log("Cleaned up isolated claim lifecycle integration records.");
  }
}

main().catch((error) => {
  console.error("Claim lifecycle integration test failed:", error);
  throw error;
});
