import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import * as api from "../../../frontend/src/lib/operations.js";
import { handler } from "../../src/interfaces/http/lambda.handler.js";
import { db } from "../../src/infrastructure/persistence/dynamodb/client.js";

function installSession(t: TestContext) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: () => "fixture-token" } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  });
}

test("dashboard reads use authenticated routes and enforce role changes", async t => {
  const profile = { userId: "fixture", role: "VOLUNTEER", accountStatus: "ACTIVE", onboardingStatus: "APPROVED", serviceRegionId: "TEST" };
  t.mock.method(db, "send", async (cmd: GetCommand | QueryCommand) =>
    cmd instanceof GetCommand ? { Item: profile } : { Items: [] });
  installSession(t)
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer fixture-token");
    const claims = { sub: profile.userId, token_use: "id", exp: String(Date.now() / 1000 + 120) };
    const response = await handler({ requestContext: { http: { method: "GET", path }, authorizer: { jwt: { claims } } } });
    return new Response(response.body, { status: response.statusCode });
  });
  assert.deepEqual(await api.matches(), []);
  assert.deepEqual(await api.claims(), []);
  await assert.rejects(api.applications(), { status: 403 });
  profile.role = "ADMIN";
  assert.deepEqual(await api.applications(), []);
  profile.role = "COLLECTION_MANAGER";
  assert.deepEqual(await api.stock(), []);
  profile.role = "SHELTER_MANAGER";
  assert.deepEqual(await api.needs(), []);
});

test("writes preserve idempotency, version and decision fields", async t => {
  const calls: RequestInit[] = [];
  installSession(t)
  t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
    calls.push(init);
    return Response.json({ data: {} });
  });
  await api.claimAction("/c/pickup", {}, "pickup-test");
  await api.publish("point", "BLANKET", 3);
  await api.publish("s", "JACKET", 4, "HIGH");
  await api.review("applicant", "APPROVED");
  await api.revise({ needId: "n", shelterId: "s", category: "BLANKET", priority: "HIGH",
    requestedQty: 2, remainingQty: 1, version: 3 }, 5);
  assert.equal(new Headers(calls[0].headers).get("Idempotency-Key"), "pickup-test");
  assert.deepEqual(calls.map(c => JSON.parse(String(c.body))), [
    {}, { collectionPointId: "point", category: "BLANKET", quantity: 3 },
    { shelterId: "s", category: "JACKET", requestedQty: 4, priority: "HIGH" }, { decision: "APPROVED" }, { requestedQty: 5, version: 3 },
  ]);
});
