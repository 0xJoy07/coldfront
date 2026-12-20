import assert from "node:assert/strict";
import { test } from "node:test";
import { GetCommand, QueryCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { db } from "../../src/infrastructure/persistence/dynamodb/client.js";
import { confirmPickup, expireReservation } from "../../src/modules/claims/application/claims.js";
import { handler } from "../../src/modules/claims/application/expire-reservations.js";

test("expiry releases only overdue stock and restores demand in one transaction", async t => {
  const claim = { claimId: "c", volunteerId: "v", bundleId: "b", needId: "n", shelterId: "s",
    quantity: 3, status: "RESERVED", reservedUntil: new Date(Date.now() + 60000).toISOString() };
  const bundle = { ...claim, activeClaimId: "c", reservedForNeedId: "n", category: "BLANKET", regionId: "r" };
  const need = { ...bundle, status: "OPEN", version: 2, requestedQty: 5, remainingQty: 2,
    reservedQty: 3, inTransitQty: 0, deliveredQty: 0 };
  const writes: TransactWriteCommand[] = [];
  t.mock.method(db, "send", async (cmd: GetCommand | QueryCommand | TransactWriteCommand) => {
    if (cmd instanceof QueryCommand) {
      assert.equal(cmd.input.IndexName, "byReservationDeadline");
      return { Items: [claim] };
    }
    if (cmd instanceof TransactWriteCommand) return writes.push(cmd);
    const key = cmd.input.Key!;
    return { Item: key.claimId ? claim : key.bundleId ? bundle : key.needId ? need : undefined };
  });
  await assert.rejects(expireReservation("v", "c"), { statusCode: 409 });
  claim.reservedUntil = new Date(0).toISOString();
  await assert.rejects(confirmPickup("v", "c", "late-pickup"), { statusCode: 409 });
  need.remainingQty = 5;
  await assert.rejects(expireReservation("v", "c"), { statusCode: 409 });
  need.remainingQty = 2;
  assert.equal(writes.length, 0);
  assert.deepEqual(await handler(), { released: 1 });
  const [stock, demand, reservation, replay] = writes[0].input.TransactItems!;
  assert.equal(stock.Update?.ExpressionAttributeValues?.[":nextStatus"], "AVAILABLE");
  assert.equal(demand.Update?.ExpressionAttributeValues?.[":remainingQty"], 5);
  assert.match(reservation.Update!.ConditionExpression!, /reservedUntil <= :now/);
  assert.equal(replay.Put?.Item?.idempotencyKey, "v#EXPIRE#expire-c");
});
