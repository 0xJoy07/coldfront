import { createHash, randomUUID } from "node:crypto";
import { GetCommand, QueryCommand, TransactWriteCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { badRequest, conflict, notFound } from "../../../shared/http/errors.js";
import { createPage, decodePageToken, type Page, type PageOptions } from "../../../shared/http/pagination.js";

type Bundle = {
  bundleId: string; collectionPointId: string; category: "BLANKET" | "JACKET";
  quantity: number; status: string; regionId: string;
};
type Need = {
  needId: string; shelterId: string; regionId: string; category: "BLANKET" | "JACKET";
  requestedQty: number; remainingQty: number; reservedQty: number; inTransitQty: number; deliveredQty: number;
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; status: string; version: number;
  shelterNeedSk: string; regionCategoryStatus: string; priorityNeedSk: string; createdAt: string;
};
export type Claim = {
  claimId: string; bundleId: string; needId: string; shelterId: string;
  collectionPointId: string; volunteerId: string; quantity: number;
  status: "RESERVED" | "IN_TRANSIT" | "DELIVERED" | "CANCELLED";
  reservedUntil?: string; expiredAt?: string;
  volunteerClaimSk: string; shelterClaimSk: string;
  bundleClaimSk: string; claimedAt: string; updatedAt: string;
};
type IdempotencyRecord = {
  idempotencyKey: string; requestHash: string; responseBody: string;
  responseStatus: number; expiresAt: number;
};

const bundleTable = () => tableName("inventory-bundles");
const needTable = () => tableName("shelter-needs");
const shelterTable = () => tableName("shelters");
const claimsTable = () => tableName("claims");
const idempotencyTable = () => tableName("idempotency");

function readIdempotencyKey(value: string | undefined): string {
  if (!value || !/^[A-Za-z0-9._:-]{8,128}$/.test(value)) {
    throw badRequest("A valid Idempotency-Key header (8-128 letters, numbers, dots, underscores, colons or hyphens) is required.");
  }
  return value;
}
function requestHash(bundleId: string, needId: string): string {
  return createHash("sha256").update(bundleId + "#" + needId).digest("hex");
}
async function getReplay(key: string, hash: string): Promise<Claim | undefined> {
  const result = await db.send(new GetCommand({ TableName: idempotencyTable(), Key: { idempotencyKey: key }, ConsistentRead: true }));
  const record = result.Item as IdempotencyRecord | undefined;
  if (!record) return undefined;
  if (record.requestHash !== hash) throw conflict("This Idempotency-Key was already used for a different claim request.");
  if (record.expiresAt <= Math.floor(Date.now() / 1000)) throw conflict("This Idempotency-Key has expired. Generate a new key for a new claim attempt.");
  return JSON.parse(record.responseBody) as Claim;
}

function checkDemand(need: Need, quantity: number) {
  const { requestedQty, remainingQty, reservedQty, inTransitQty, deliveredQty, version } = need;
  const committed = reservedQty + inTransitQty + deliveredQty;
  if (![requestedQty, remainingQty, reservedQty, inTransitQty, deliveredQty, version, quantity, committed]
      .every(n => Number.isSafeInteger(n) && n >= 0) || version < 1 || quantity < 1 ||
      remainingQty !== Math.max(0, requestedQty - committed)) {
    throw conflict("Inventory or shelter demand is inconsistent. Refresh before retrying.");
  }
}

export async function createClaim(
  volunteerId: string,
  serviceRegionId: string,
  input: { bundleId: unknown; needId: unknown; idempotencyKey: string | undefined },
): Promise<{ claim: Claim; replayed: boolean }> {
  if (typeof input.bundleId !== "string" || !input.bundleId.trim()) throw badRequest("bundleId is required.");
  if (typeof input.needId !== "string" || !input.needId.trim()) throw badRequest("needId is required.");
  if (!serviceRegionId) throw badRequest("Your volunteer profile does not have a service region.");
  const bundleId = input.bundleId.trim();
  const needId = input.needId.trim();
  const keyPart = readIdempotencyKey(input.idempotencyKey);
  const idempotencyKey = volunteerId + "#CREATE_CLAIM#" + keyPart;
  const hash = requestHash(bundleId, needId);
  const replay = await getReplay(idempotencyKey, hash);
  if (replay) return { claim: replay, replayed: true };

  const [bundleResult, needResult] = await Promise.all([
    db.send(new GetCommand({ TableName: bundleTable(), Key: { bundleId }, ConsistentRead: true })),
    db.send(new GetCommand({ TableName: needTable(), Key: { needId }, ConsistentRead: true })),
  ]);
  const bundle = bundleResult.Item as Bundle | undefined;
  const need = needResult.Item as Need | undefined;
  if (!bundle) throw notFound("Inventory bundle was not found.");
  if (!need) throw notFound("Shelter need was not found.");
  if (bundle.status !== "AVAILABLE") throw conflict("This inventory bundle is no longer available.");
  checkDemand(need, bundle.quantity);
  if (need.status !== "OPEN" || need.remainingQty <= 0) throw conflict("This shelter need is no longer open.");
  if (bundle.regionId !== serviceRegionId || need.regionId !== serviceRegionId || bundle.regionId !== need.regionId) {
    throw conflict("The bundle and shelter need must belong to your volunteer service region.");
  }
  if (bundle.category !== need.category) throw conflict("The bundle category does not match the shelter need.");
  if (bundle.quantity > need.remainingQty) throw conflict("The bundle quantity exceeds the shelter's remaining demand.");


  const claimId = randomUUID();
  const timestamp = Date.now();
  const now = new Date(timestamp).toISOString();
  const remainingAfterClaim = need.remainingQty - bundle.quantity;
  const nextNeedStatus = remainingAfterClaim === 0 ? "FULFILLED" : "OPEN";
  const claim: Claim = {
    claimId, bundleId, needId, shelterId: need.shelterId,
    collectionPointId: bundle.collectionPointId, volunteerId, quantity: bundle.quantity,
    status: "RESERVED", volunteerClaimSk: now + "#" + claimId,
    shelterClaimSk: now + "#" + claimId, bundleClaimSk: now + "#" + claimId,
    reservedUntil: new Date(timestamp + 2 * 60 * 60 * 1000).toISOString(),
    claimedAt: now, updatedAt: now,
  };
  const idempotencyRecord = {
    idempotencyKey, userId: volunteerId, operation: "CREATE_CLAIM",
    requestHash: hash, responseStatus: 201, responseBody: JSON.stringify(claim),
    createdAt: now, expiresAt: Math.floor(Date.now() / 1000) + 86400,
  };

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        { ConditionCheck: {
          TableName: shelterTable(), Key: { shelterId: need.shelterId },
          ConditionExpression: "#status = :active AND regionId = :region",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: { ":active": "ACTIVE", ":region": serviceRegionId },
        } },
        { Update: {
          TableName: bundleTable(), Key: { bundleId },
          UpdateExpression: "SET #status = :reserved, activeClaimId = :claimId, reservedForNeedId = :needId, updatedAt = :now, regionCategoryStatus = :regionKey, statusBundleSk = :statusKey",
          ConditionExpression: "#status = :available AND category = :category AND quantity = :quantity AND regionId = :regionId",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":available": "AVAILABLE", ":reserved": "RESERVED", ":claimId": claimId,
            ":needId": needId, ":now": now, ":regionKey": bundle.regionId + "#" + bundle.category + "#RESERVED",
            ":statusKey": "RESERVED#" + bundleId, ":category": bundle.category,
            ":quantity": bundle.quantity, ":regionId": serviceRegionId,
          },
        } },
        { Update: {
          TableName: needTable(), Key: { needId },
          UpdateExpression: "SET reservedQty = reservedQty + :qty, remainingQty = remainingQty - :qty, version = version + :one, updatedAt = :now, #status = :nextStatus, shelterNeedSk = :shelterSk, regionCategoryStatus = :regionKey",
          ConditionExpression: "#status = :open AND version = :version AND remainingQty = :remaining AND shelterId = :shelter AND category = :category AND regionId = :regionId",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: {
            ":qty": bundle.quantity, ":one": 1, ":now": now, ":nextStatus": nextNeedStatus,
            ":shelterSk": nextNeedStatus + "#" + need.category + "#" + needId,
            ":regionKey": need.regionId + "#" + need.category + "#" + nextNeedStatus,
            ":remaining": need.remainingQty, ":shelter": need.shelterId, ":open": "OPEN", ":version": need.version, ":category": bundle.category,
            ":regionId": serviceRegionId,
          },
        } },
        { Put: {
          TableName: claimsTable(), Item: claim,
          ConditionExpression: "attribute_not_exists(claimId)",
        } },
        { Put: {
          TableName: idempotencyTable(), Item: idempotencyRecord,
          ConditionExpression: "attribute_not_exists(idempotencyKey)",
        } },
      ],
    }));
    return { claim, replayed: false };
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === "TransactionCanceledException" || name === "ConditionalCheckFailedException") {
      const concurrentReplay = await getReplay(idempotencyKey, hash);
      if (concurrentReplay) return { claim: concurrentReplay, replayed: true };
      throw conflict("The bundle or shelter demand changed while you were claiming it. Refresh matches and try again.");
    }
    throw error;
  }
}

export async function listVolunteerClaims(volunteerId: string, options: PageOptions): Promise<Page<Claim>> {
  const scope = `claims:volunteer:${volunteerId}`;
  const result = await db.send(new QueryCommand({
    TableName: claimsTable(), IndexName: "byVolunteer",
    KeyConditionExpression: "volunteerId = :volunteerId",
    ExpressionAttributeValues: { ":volunteerId": volunteerId },
    Limit: options.limit, ScanIndexForward: false,
    ExclusiveStartKey: decodePageToken(options.nextToken, scope) as QueryCommandInput["ExclusiveStartKey"],
  }));
  return createPage((result.Items ?? []) as Claim[], result.LastEvaluatedKey, scope);
}


type LifecycleOperation = "PICKUP" | "DELIVERY" | "CANCEL";
type LifecycleBundle = Bundle & {
  activeClaimId?: string;
  reservedForNeedId?: string;
};

function lifecycleRequestHash(operation: LifecycleOperation, claimId: string): string {
  return createHash("sha256").update(operation + "#" + claimId).digest("hex");
}

function lifecycleNeedStatus(
  need: Need,
  reservedQty: number,
  inTransitQty: number,
  deliveredQty: number,
  remainingQty: number,
): string {
  if (need.status === "CANCELLED") return "CANCELLED";
  const committed = reservedQty + inTransitQty + deliveredQty;
  if (committed > need.requestedQty) return "OVER_ALLOCATED";
  return remainingQty === 0 ? "FULFILLED" : "OPEN";
}

async function transitionClaim(
  volunteerId: string,
  claimIdInput: string,
  operation: LifecycleOperation,
  idempotencyKeyInput: string | undefined,
  expiry = false,
): Promise<{ claim: Claim; replayed: boolean }> {
  if (typeof claimIdInput !== "string" || !claimIdInput.trim()) {
    throw badRequest("A valid claimId is required.");
  }
  const claimId = claimIdInput.trim();
  const keyPart = readIdempotencyKey(idempotencyKeyInput);
  const idempotencyKey = volunteerId + "#" + (expiry ? "EXPIRE" : operation) + "#" + keyPart;
  const hash = lifecycleRequestHash(operation, claimId);
  const replay = await getReplay(idempotencyKey, hash);
  if (replay) return { claim: replay, replayed: true };

  const claimResult = await db.send(new GetCommand({
    TableName: claimsTable(), Key: { claimId }, ConsistentRead: true,
  }));
  const claim = claimResult.Item as Claim | undefined;
  if (!claim || claim.volunteerId !== volunteerId) {
    throw notFound("Claim was not found.");
  }

  const [bundleResult, needResult] = await Promise.all([
    db.send(new GetCommand({
      TableName: bundleTable(), Key: { bundleId: claim.bundleId }, ConsistentRead: true,
    })),
    db.send(new GetCommand({
      TableName: needTable(), Key: { needId: claim.needId }, ConsistentRead: true,
    })),
  ]);
  const bundle = bundleResult.Item as LifecycleBundle | undefined;
  const need = needResult.Item as Need | undefined;
  if (!bundle || !need) throw conflict("The claim's inventory or shelter need no longer exists.");
  if (bundle.activeClaimId !== claimId || bundle.bundleId !== claim.bundleId ||
      bundle.reservedForNeedId !== claim.needId || bundle.quantity !== claim.quantity ||
      need.shelterId !== claim.shelterId) {
    throw conflict("The claim is no longer the active assignment for this bundle and need.");
  }
  checkDemand(need, claim.quantity);

  const overdue = claim.reservedUntil && claim.reservedUntil <= new Date().toISOString();
  if (expiry && !overdue) throw conflict("The reservation is not due for release.");
  if (operation === "PICKUP" && overdue) throw conflict("The reservation has expired.");
  const expectedStatus = operation === "DELIVERY" ? "IN_TRANSIT" : "RESERVED";
  const nextStatus = operation === "PICKUP" ? "IN_TRANSIT"
    : operation === "DELIVERY" ? "DELIVERED" : "CANCELLED";
  if (claim.status !== expectedStatus || bundle.status !== expectedStatus) {
    throw conflict(operation === "PICKUP"
      ? "Only a reserved claim can be picked up."
      : operation === "DELIVERY"
        ? "Only an in-transit claim can be marked delivered."
        : "Only a reserved claim can be cancelled. Picked-up bundles cannot be returned automatically.");
  }
  if (operation !== "CANCEL" && need.status === "CANCELLED") {
    throw conflict("The shelter need has been cancelled; this claim cannot progress.");
  }

  const quantity = claim.quantity;
  let reservedQty = need.reservedQty;
  let inTransitQty = need.inTransitQty;
  let deliveredQty = need.deliveredQty;
  if (operation === "PICKUP" || operation === "CANCEL") {
    if (reservedQty < quantity) throw conflict("The shelter need's reserved quantity is inconsistent with this claim.");
    reservedQty -= quantity;
  }
  if (operation === "PICKUP") inTransitQty += quantity;
  if (operation === "DELIVERY") {
    if (inTransitQty < quantity) throw conflict("The shelter need's in-transit quantity is inconsistent with this claim.");
    inTransitQty -= quantity;
    deliveredQty += quantity;
  }
  const remainingQty = operation === "CANCEL"
    ? Math.max(0, need.requestedQty - reservedQty - inTransitQty - deliveredQty)
    : need.remainingQty;
  const nextNeedStatus = lifecycleNeedStatus(need, reservedQty, inTransitQty, deliveredQty, remainingQty);
  const now = new Date().toISOString();
  const updatedClaim: Claim = {
    ...claim, reservedUntil: undefined,
    ...(expiry ? { expiredAt: now } : {}),
    status: nextStatus,
    updatedAt: now,
    ...(operation === "PICKUP" ? { pickedUpAt: now } : {}),
    ...(operation === "DELIVERY" ? { deliveredAt: now } : {}),
  };
  const idempotencyRecord = {
    idempotencyKey, userId: volunteerId, operation,
    requestHash: hash, responseStatus: 200, responseBody: JSON.stringify(updatedClaim),
    createdAt: now, expiresAt: Math.floor(Date.now() / 1000) + 86400,
  };
  const needIndexKey = nextNeedStatus + "#" + need.category + "#" + need.needId;
  const regionNeedKey = need.regionId + "#" + need.category + "#" + nextNeedStatus;
  const bundleStatus = operation === "CANCEL" ? "AVAILABLE" : nextStatus;
  const bundleStatusKey = bundleStatus + "#" + bundle.bundleId;
  const regionBundleKey = bundle.regionId + "#" + bundle.category + "#" + bundleStatus;

  const bundleUpdate = operation === "CANCEL"
    ? {
        UpdateExpression: "SET #status = :nextStatus, updatedAt = :now, regionCategoryStatus = :regionKey, statusBundleSk = :statusKey REMOVE activeClaimId, reservedForNeedId",
        ConditionExpression: "#status = :expectedStatus AND activeClaimId = :claimId AND reservedForNeedId = :needId",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":nextStatus": "AVAILABLE", ":now": now,
          ":regionKey": bundle.regionId + "#" + bundle.category + "#AVAILABLE",
          ":statusKey": "AVAILABLE#" + bundle.bundleId,
          ":expectedStatus": "RESERVED", ":claimId": claimId, ":needId": need.needId,
        },
      }
    : {
        UpdateExpression: "SET #status = :nextStatus, updatedAt = :now, regionCategoryStatus = :regionKey, statusBundleSk = :statusKey",
        ConditionExpression: "#status = :expectedStatus AND activeClaimId = :claimId AND reservedForNeedId = :needId",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":nextStatus": bundleStatus, ":now": now, ":regionKey": regionBundleKey,
          ":statusKey": bundleStatusKey, ":expectedStatus": expectedStatus,
          ":claimId": claimId, ":needId": need.needId,
        },
      };

  const needCounterCondition = operation === "DELIVERY"
    ? "inTransitQty >= :qty"
    : "reservedQty >= :qty";
  const needUpdate = {
    UpdateExpression: "SET reservedQty = :reservedQty, inTransitQty = :inTransitQty, deliveredQty = :deliveredQty, remainingQty = :remainingQty, version = version + :one, updatedAt = :now, #status = :nextStatus, shelterNeedSk = :shelterNeedSk, regionCategoryStatus = :regionKey",
    ConditionExpression: "#status = :currentNeedStatus AND version = :version AND " + needCounterCondition,
    ExpressionAttributeNames: { "#status": "status" },
    ExpressionAttributeValues: {
      ":reservedQty": reservedQty, ":inTransitQty": inTransitQty, ":deliveredQty": deliveredQty,
      ":remainingQty": remainingQty, ":one": 1, ":now": now, ":nextStatus": nextNeedStatus,
      ":shelterNeedSk": needIndexKey, ":regionKey": regionNeedKey,
      ":currentNeedStatus": need.status, ":version": need.version, ":qty": quantity,
    },
  };

  const claimUpdate = {
    UpdateExpression: "SET #status = :nextStatus, updatedAt = :now" +
      (operation === "PICKUP" ? ", pickedUpAt = :now" : "") +
      (operation === "DELIVERY" ? ", deliveredAt = :now" : "") +
      (expiry ? ", expiredAt = :now" : "") + " REMOVE reservedUntil",
    ConditionExpression: "volunteerId = :volunteerId AND #status = :expectedStatus" +
      (expiry ? " AND reservedUntil <= :now" : operation === "PICKUP"
        ? " AND (attribute_not_exists(reservedUntil) OR reservedUntil > :now)" : ""),
    ExpressionAttributeNames: { "#status": "status" },
    ExpressionAttributeValues: {
      ":nextStatus": nextStatus, ":now": now, ":volunteerId": volunteerId,
      ":expectedStatus": expectedStatus,
    },
  };

  try {
    await db.send(new TransactWriteCommand({
      TransactItems: [
        { Update: { TableName: bundleTable(), Key: { bundleId: claim.bundleId }, ...bundleUpdate } },
        { Update: { TableName: needTable(), Key: { needId: claim.needId }, ...needUpdate } },
        { Update: { TableName: claimsTable(), Key: { claimId }, ...claimUpdate } },
        { Put: {
          TableName: idempotencyTable(), Item: idempotencyRecord,
          ConditionExpression: "attribute_not_exists(idempotencyKey)",
        } },
      ],
    }));
    return { claim: updatedClaim, replayed: false };
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === "TransactionCanceledException" || name === "ConditionalCheckFailedException") {
      const concurrentReplay = await getReplay(idempotencyKey, hash);
      if (concurrentReplay) return { claim: concurrentReplay, replayed: true };
      throw conflict("The claim, bundle or shelter need changed during this operation. Refresh the claim and try again.");
    }
    throw error;
  }
}

export const confirmPickup = (
  volunteerId: string, claimId: string, idempotencyKey: string | undefined,
) => transitionClaim(volunteerId, claimId, "PICKUP", idempotencyKey);

export const confirmDelivery = (
  volunteerId: string, claimId: string, idempotencyKey: string | undefined,
) => transitionClaim(volunteerId, claimId, "DELIVERY", idempotencyKey);

export const cancelClaim = (
  volunteerId: string, claimId: string, idempotencyKey: string | undefined,
) => transitionClaim(volunteerId, claimId, "CANCEL", idempotencyKey);

export const expireReservation = (volunteerId: string, claimId: string) =>
  transitionClaim(volunteerId, claimId, "CANCEL", "expire-" + claimId, true);
