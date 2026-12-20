import assert from "node:assert/strict";
import { mock } from "node:test";
import { BatchGetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";
import { findMatches } from "../../src/modules/matching/application/find-matches.js";

const regionId = "BENCH";
const location = { lat: 22.57, lng: 88.36 };
for (const size of [25, 100, 250]) {
  const ids = Array.from({ length: size }, (_, i) => String(i));
  const bundles = ids.map(bundleId => ({ bundleId, collectionPointId: "point", location,
    category: "BLANKET", quantity: 1, status: "AVAILABLE" }));
  const needs = ids.map(needId => ({ needId, shelterId: needId, category: "BLANKET",
    remainingQty: 1, priority: "HIGH", status: "OPEN" }));
  const shelters = tableName("shelters");
  mock.method(db, "send", async (cmd: QueryCommand | BatchGetCommand) => {
    if (cmd instanceof QueryCommand) {
      return { Items: cmd.input.TableName === tableName("inventory-bundles") ? bundles : needs };
    }
    const keys = cmd.input.RequestItems![shelters].Keys!;
    return { Responses: { [shelters]: keys.map(key => ({ ...key, regionId, location, status: "ACTIVE" })) } };
  });
  const times: number[] = [];
  for (let i = 0; i <= 20; i++) {
    const start = performance.now();
    const matches = await findMatches({ regionId, categories: ["BLANKET"] });
    if (i) times.push(performance.now() - start);
    assert.equal(new Set(matches.map(m => m.bundleId)).size, size);
    assert.equal(new Set(matches.map(m => m.needId)).size, size);
  }
  times.sort((a, b) => a - b);
  console.log({ pairs: size * size, p50ms: times[9].toFixed(2), p95ms: times[18].toFixed(2) });
  mock.restoreAll();
}
