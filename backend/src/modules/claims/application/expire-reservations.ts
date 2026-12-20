import { QueryCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { expireReservation } from "./claims.js";

export async function handler() {
  const cutoff = new Date().toISOString();
  let cursor: QueryCommandInput["ExclusiveStartKey"];
  let released = 0, failed = 0;
  do {
    const page = await db.send(new QueryCommand({
      TableName: tableName("claims"), IndexName: "byReservationDeadline",
      KeyConditionExpression: "#status = :reserved AND reservedUntil <= :cutoff",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: { ":reserved": "RESERVED", ":cutoff": cutoff },
      ExclusiveStartKey: cursor, Limit: 25,
    }));
    for (const item of page.Items ?? []) {
      try {
        const result = await expireReservation(item.volunteerId, item.claimId);
        if (!result.replayed) released++;
      } catch (error) {
        failed++;
        console.warn({ event: "expiry_failed", type: error instanceof Error ? error.name : "UnknownError" });
      }
    }
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  console.info({ event: "expiry_sweep", released, failed });
  if (failed) throw new Error("Reservation releases failed: " + failed);
  return { released };
}
