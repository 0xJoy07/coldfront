import assert from "node:assert/strict";
import { test } from "node:test";
import { BatchGetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";
import { queryIndex } from "../../src/infrastructure/persistence/dynamodb/query.js";
import { findMatches } from "../../src/modules/matching/application/find-matches.js";

test("index reads deduplicate partitions, follow empty pages and bound concurrency", async t => {
  let active = 0, peak = 0, calls = 0;
  t.mock.method(db, "send", async ({ input }: QueryCommand) => {
    peak = Math.max(peak, ++active);
    calls++;
    await Promise.resolve();
    active--;
    return input.ExclusiveStartKey ? { Items: [{ id: input.ExpressionAttributeValues![":value"] }] }
      : { Items: [], LastEvaluatedKey: { id: "next" } };
  });
  const keys = Array.from({ length: 13 }, (_, i) => String(i));
  const rows = await queryIndex("byCollectionPoint", [...keys, ...keys]);
  assert.equal(rows.length, 13);
  assert.equal(calls, 26);
  assert.equal(peak, 6);
});

test("matching batches unique shelters and retries only outstanding keys", async t => {
  const table = tableName("shelters");
  const location = { lat: 22, lng: 88 };
  const bundle = { category: "BLANKET", status: "AVAILABLE", bundleId: "b", quantity: 1, location };
  const needs = Array.from({ length: 101 }, (_, i) => ({
    shelterId: String(i), needId: String(i), category: "BLANKET", status: "OPEN", remainingQty: 1, priority: "HIGH",
  }));
  const sizes: number[] = [];
  let blocked = false;
  t.mock.method(db, "send", async (cmd: QueryCommand | BatchGetCommand) => {
    if (cmd instanceof QueryCommand) {
      return { Items: cmd.input.TableName === tableName("inventory-bundles") ? [bundle] : [...needs, needs[0]] };
    }
    const request = cmd.input.RequestItems![table];
    const keys = request.Keys!;
    sizes.push(keys.length);
    assert.equal(request.ConsistentRead, true);
    if (blocked) return { UnprocessedKeys: { [table]: { Keys: keys } } };
    const pending = sizes.length === 1 ? keys.slice(0, 1) : [];
    const items = keys.slice(pending.length).map(key => ({ ...key, location, status: "ACTIVE", regionId: "R" }));
    return { Responses: { [table]: items }, UnprocessedKeys: { [table]: { Keys: pending } } };
  });
  const run = () => findMatches({ regionId: "R", categories: ["BLANKET", "BLANKET"] });
  assert.equal((await run())[0].needId, "0");
  assert.deepEqual(sizes, [100, 1, 1]);
  blocked = true;
  await assert.rejects(run(), { statusCode: 503 });
  assert.equal(sizes.length, 7);
});
