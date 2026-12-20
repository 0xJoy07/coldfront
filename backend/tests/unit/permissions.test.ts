import assert from "node:assert/strict";
import { test } from "node:test";
import { GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { db } from "../../src/infrastructure/persistence/dynamodb/client.js";
import { handler } from "../../src/interfaces/http/lambda.handler.js";
import { requireActiveProfile, type UserRole } from "../../src/modules/users/application/user-profile.js";

const now = Math.floor(Date.now() / 1000);
function event(path: string, method = "GET", body = {}, age = 0) {
  const claims = { sub: "actor", token_use: "id", exp: String(now + 600), auth_time: String(now - age) };
  return {
    version: "2.0", rawPath: path, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    requestContext: { http: { method, path }, authorizer: { jwt: { claims } } },
  };
}

test("operational access requires the approved role and an active account", async t => {
  const roles: UserRole[] = ["ADMIN", "VOLUNTEER", "COLLECTION_MANAGER", "SHELTER_MANAGER"];
  const profile = { role: "ADMIN", accountStatus: "ACTIVE", onboardingStatus: "APPROVED" };
  t.mock.method(db, "send", async () => ({ Item: profile }));
  for (const role of [...roles, "DONOR"]) {
    profile.role = role;
    for (const required of roles) {
      const request = requireActiveProfile(event("/"), required);
      if (role === required) assert.equal((await request).role, role);
      else await assert.rejects(request, { statusCode: 403 });
    }
  }
  profile.role = "ADMIN";
  for (const status of ["PENDING_REVIEW", "DISABLED"]) {
    profile.accountStatus = status;
    await assert.rejects(requireActiveProfile(event("/"), "ADMIN"), { statusCode: 403 });
  }
  profile.accountStatus = "ACTIVE";
  profile.onboardingStatus = "REJECTED";
  await assert.rejects(requireActiveProfile(event("/"), "ADMIN"), { statusCode: 403 });
});

test("admin reviews require recent sign-in and bind both parties to the write", async t => {
  const admin = { userId: "actor", role: "ADMIN", accountStatus: "ACTIVE", onboardingStatus: "APPROVED", reviewedBy: "private" };
  const applicant = { role: "SHELTER_MANAGER", organizationId: "s", accountStatus: "PENDING_REVIEW", onboardingStatus: "PENDING_REVIEW" };
  const writes: TransactWriteCommand[] = [];
  t.mock.method(db, "send", async (cmd: GetCommand | TransactWriteCommand) => {
    if (cmd instanceof GetCommand) return { Item: cmd.input.Key?.userId === "actor" ? admin : applicant };
    writes.push(cmd);
    return {};
  });
  const path = "/v1/admin/onboarding/applicant";
  const decision = { decision: "APPROVED" };
  assert.equal((await handler(event(path, "PATCH", decision, 901))).statusCode, 403);
  assert.equal((await handler(event("/v1/admin/onboarding/actor", "PATCH", decision))).statusCode, 403);
  assert.equal((await handler(event(path, "PATCH", { ...decision, role: "ADMIN" }))).statusCode, 400);
  assert.equal((await handler(event("/v1/me", "PATCH", { displayName: "A", role: "ADMIN" }))).statusCode, 400);
  assert.doesNotMatch((await handler(event("/v1/me"))).body, /reviewedBy/);
  assert.equal(writes.length, 0);
  assert.equal((await handler(event(path, "PATCH", decision))).statusCode, 200);
  const [guard, user, organization] = writes[0].input.TransactItems!;
  assert.equal(guard.ConditionCheck?.Key?.userId, "actor");
  assert.equal(user.Update?.ExpressionAttributeValues?.[":reviewer"], "actor");
  assert.equal(organization.Update?.ExpressionAttributeValues?.[":owner"], "applicant");
  assert.equal(organization.Update?.ExpressionAttributeNames?.["#owner"], "contactUserId");
});

test("managers can read only resources owned by their collection point or shelter", async t => {
  let owner = "other";
  let role = "COLLECTION_MANAGER";
  t.mock.method(db, "send", async (command: GetCommand) => {
    const key = command.input.Key!;
    if (key.userId) return { Item: { userId: "actor", role, accountStatus: "ACTIVE", onboardingStatus: "APPROVED" } };
    if (key.bundleId) return { Item: { collectionPointId: "point" } };
    if (key.needId) return { Item: { shelterId: "shelter" } };
    return { Item: { managerId: owner, contactUserId: owner } };
  });
  for (const path of ["/v1/inventory/bundle", "/v1/shelters/needs/need"]) {
    owner = "other";
    assert.equal((await handler(event(path))).statusCode, 404);
    owner = "actor";
    assert.equal((await handler(event(path))).statusCode, 200);
    role = "SHELTER_MANAGER";
  }
});
