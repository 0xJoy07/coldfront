import { TransactWriteCommand, GetCommand } from "@aws-sdk/lib-dynamodb";
import {
  db,
  tableName,
} from "../../src/infrastructure/persistence/dynamodb/client.js";

function randomUUID(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

const bundleTable = tableName("inventory-bundles");
const needTable = tableName("shelter-needs");
const claimsTable = tableName("claims");
const idempotencyTable = tableName("idempotency");

async function attemptClaim(volunteerId: string) {
  const claimId = randomUUID();
  const now = new Date().toISOString();
  const idempotencyKey = `${volunteerId}#claim#${randomUUID()}`;

  try {
    await db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: bundleTable,
              Key: { bundleId: "bundle-demo-001" },
              UpdateExpression:
                "SET #status = :reserved, activeClaimId = :claimId, reservedForNeedId = :needId, updatedAt = :now, regionCategoryStatus = :reservedIndex, statusBundleSk = :reservedSk",
              ConditionExpression: "#status = :available",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":available": "AVAILABLE",
                ":reserved": "RESERVED",
                ":claimId": claimId,
                ":needId": "need-demo-001",
                ":now": now,
                ":reservedIndex": "KOLKATA-CENTRAL#BLANKET#RESERVED",
                ":reservedSk": `RESERVED#bundle-demo-001`,
              },
            },
          },
          {
            Update: {
              TableName: needTable,
              Key: { needId: "need-demo-001" },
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
                bundleId: "bundle-demo-001",
                needId: "need-demo-001",
                shelterId: "shelter-demo-001",
                collectionPointId: "cp-demo-001",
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
                requestHash: `bundle-demo-001#need-demo-001`,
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

async function main() {
  const results = await Promise.all([
    attemptClaim("demo-volunteer-1"),
    attemptClaim("demo-volunteer-2"),
  ]);

  const [bundle, need] = await Promise.all([
    db.send(
      new GetCommand({
        TableName: bundleTable,
        Key: { bundleId: "bundle-demo-001" },
      }),
    ),
    db.send(
      new GetCommand({
        TableName: needTable,
        Key: { needId: "need-demo-001" },
      }),
    ),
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
}

main().catch((error) => {
  console.error("Claim concurrency test failed:", error);
  throw error;
});
