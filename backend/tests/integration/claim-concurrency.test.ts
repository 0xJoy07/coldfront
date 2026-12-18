import { randomUUID } from "node:crypto";
import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  db,
  tableName,
} from "../../src/infrastructure/persistence/dynamodb/client.js";

const bundleTable = tableName("inventory-bundles");
const needTable = tableName("shelter-needs");
const claimsTable = tableName("claims");
const idempotencyTable = tableName("idempotency");

const testRunId = randomUUID();
const bundleId = `test-bundle-${testRunId}`;
const needId = `test-need-${testRunId}`;
const shelterId = `test-shelter-${testRunId}`;
const collectionPointId = `test-cp-${testRunId}`;
const claimIds: string[] = [];
const idempotencyKeys: string[] = [];

async function createIsolatedFixture() {
  const now = new Date().toISOString();
  const regionId = "KOLKATA-CENTRAL";

  await db.send(
    new PutCommand({
      TableName: needTable,
      Item: {
        needId,
        shelterId,
        category: "BLANKET",
        requestedQty: 10,
        reservedQty: 0,
        inTransitQty: 0,
        deliveredQty: 0,
        remainingQty: 10,
        priority: "CRITICAL",
        status: "OPEN",
        version: 1,
        shelterNeedSk: `OPEN#BLANKET#${needId}`,
        regionCategoryStatus: `${regionId}#BLANKET#OPEN`,
        priorityNeedSk: `0#${now}#${needId}`,
        createdAt: now,
        updatedAt: now,
      },
      ConditionExpression: "attribute_not_exists(needId)",
    }),
  );

  await db.send(
    new PutCommand({
      TableName: bundleTable,
      Item: {
        bundleId,
        collectionPointId,
        createdBy: "claim-concurrency-test",
        category: "BLANKET",
        quantity: 4,
        condition: "GOOD",
        status: "AVAILABLE",
        regionId,
        location: { lat: 22.5726, lng: 88.3639 },
        regionCategoryStatus: `${regionId}#BLANKET#AVAILABLE`,
        createdBundleSk: `${now}#${bundleId}`,
        statusBundleSk: `AVAILABLE#${bundleId}`,
        createdAt: now,
        updatedAt: now,
      },
      ConditionExpression: "attribute_not_exists(bundleId)",
    }),
  );
}

async function attemptClaim(volunteerId: string) {
  const claimId = randomUUID();
  const now = new Date().toISOString();
  const idempotencyKey = `test#${testRunId}#${volunteerId}`;
  claimIds.push(claimId);
  idempotencyKeys.push(idempotencyKey);

  try {
    await db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: bundleTable,
              Key: { bundleId },
              UpdateExpression:
                "SET #status = :reserved, activeClaimId = :claimId, reservedForNeedId = :needId, updatedAt = :now, regionCategoryStatus = :reservedIndex, statusBundleSk = :reservedSk",
              ConditionExpression: "#status = :available",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":available": "AVAILABLE",
                ":reserved": "RESERVED",
                ":claimId": claimId,
                ":needId": needId,
                ":now": now,
                ":reservedIndex": "KOLKATA-CENTRAL#BLANKET#RESERVED",
                ":reservedSk": `RESERVED#${bundleId}`,
              },
            },
          },
          {
            Update: {
              TableName: needTable,
              Key: { needId },
              UpdateExpression:
                "SET reservedQty = reservedQty + :qty, remainingQty = remainingQty - :qty, version = version + :one, updatedAt = :now",
              ConditionExpression:
                "#status = :open AND version = :expectedVersion AND remainingQty >= :qty",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":open": "OPEN",
                ":expectedVersion": 1,
                ":qty": 4,
                ":one": 1,
                ":now": now,
              },
            },
          },
          {
            Put: {
              TableName: claimsTable,
              Item: {
                claimId,
                bundleId,
                needId,
                shelterId,
                collectionPointId,
                volunteerId,
                quantity: 4,
                status: "RESERVED",
                volunteerClaimSk: `${now}#${claimId}`,
                shelterClaimSk: `${now}#${claimId}`,
                bundleClaimSk: `${now}#${claimId}`,
                claimedAt: now,
                updatedAt: now,
              },
              ConditionExpression: "attribute_not_exists(claimId)",
            },
          },
          {
            Put: {
              TableName: idempotencyTable,
              Item: {
                idempotencyKey,
                userId: volunteerId,
                operation: "CREATE_CLAIM",
                requestHash: `${bundleId}#${needId}`,
                responseStatus: 201,
                responseBody: JSON.stringify({ claimId }),
                createdAt: now,
                expiresAt: Math.floor(Date.now() / 1000) + 86400,
              },
              ConditionExpression: "attribute_not_exists(idempotencyKey)",
            },
          },
        ],
      }),
    );
    return { volunteerId, success: true, claimId };
  } catch (error) {
    const name = (error as { name?: string }).name ?? "UnknownError";
    if (
      name === "TransactionCanceledException" ||
      name === "ConditionalCheckFailedException"
    ) {
      return {
        volunteerId,
        success: false,
        reason: "Conflict: bundle or need was already claimed/updated.",
      };
    }
    throw error;
  }
}

async function cleanup() {
  await Promise.all([
    db.send(new DeleteCommand({ TableName: bundleTable, Key: { bundleId } })),
    db.send(new DeleteCommand({ TableName: needTable, Key: { needId } })),
    ...claimIds.map((claimId) =>
      db.send(new DeleteCommand({ TableName: claimsTable, Key: { claimId } })),
    ),
    ...idempotencyKeys.map((idempotencyKey) =>
      db.send(
        new DeleteCommand({
          TableName: idempotencyTable,
          Key: { idempotencyKey },
        }),
      ),
    ),
  ]);
}

async function main() {
  try {
    await createIsolatedFixture();
    const results = await Promise.all([
      attemptClaim("demo-volunteer-1"),
      attemptClaim("demo-volunteer-2"),
    ]);

    const [bundle, need] = await Promise.all([
      db.send(new GetCommand({ TableName: bundleTable, Key: { bundleId } })),
      db.send(new GetCommand({ TableName: needTable, Key: { needId } })),
    ]);

    console.table(results);
    console.log("Bundle status:", bundle.Item?.status);
    console.log("Need counters:", {
      reservedQty: need.Item?.reservedQty,
      remainingQty: need.Item?.remainingQty,
      version: need.Item?.version,
    });

    const winners = results.filter((result) => result.success).length;
    if (
      winners !== 1 ||
      bundle.Item?.status !== "RESERVED" ||
      need.Item?.reservedQty !== 4 ||
      need.Item?.remainingQty !== 6 ||
      need.Item?.version !== 2
    ) {
      throw new Error(
        `Concurrency invariant failed: expected exactly one winner; got ${winners}.`,
      );
    }

    console.log(
      "PASS: exactly one volunteer claimed the bundle; counters changed once.",
    );
  } finally {
    await cleanup();
    console.log("Cleaned up isolated concurrency-test records.");
  }
}

main().catch((error) => {
  console.error("Claim concurrency test failed:", error);
  throw error;
});
