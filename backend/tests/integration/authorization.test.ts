import "../../scripts/local/environment.js";
import { randomUUID } from "node:crypto";
import { DeleteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";
import { handler } from "../../src/interfaces/http/lambda.handler.js";
import { updateProfile } from "../../src/modules/users/application/user-profile.js";
import type { HttpApiEvent } from "../../src/shared/http/types.js";

const suffix = randomUUID();
const profiles = [
  { userId: `security-manager-${suffix}`, role: "SHELTER_MANAGER", accountStatus: "ACTIVE", onboardingStatus: "APPROVED", phone: "+919876543210" },
  { userId: `security-pending-${suffix}`, role: "VOLUNTEER", accountStatus: "PENDING_REVIEW", onboardingStatus: "PENDING_REVIEW" },
  { userId: `security-disabled-${suffix}`, role: "VOLUNTEER", accountStatus: "DISABLED", onboardingStatus: "APPROVED" },
  { userId: `security-volunteer-${suffix}`, role: "VOLUNTEER", accountStatus: "ACTIVE", onboardingStatus: "APPROVED" },
  { userId: `security-admin-${suffix}`, role: "ADMIN", accountStatus: "ACTIVE", onboardingStatus: "APPROVED" },
];

function event(method: string, path: string, userId: string): HttpApiEvent {
  return {
    version: "2.0",
    rawPath: path,
    headers: {},
    requestContext: {
      requestId: `security-${suffix}`,
      stage: "$default",
      http: { method, path },
      authorizer: { jwt: { claims: { token_use: "id", exp: String(Math.floor(Date.now() / 1000) + 300), sub: userId, email: "security-test@example.test", email_verified: "true" } } },
    },
  } as HttpApiEvent;
}

async function main() {
  const table = tableName("users");
  try {
    for (const profile of profiles) {
      await db.send(new PutCommand({
        TableName: table,
        Item: {
          ...profile,
          email: "security-test@example.test",
          displayName: "Isolated Security Test",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        ConditionExpression: "attribute_not_exists(userId)",
      }));
    }

    const cases: Array<{ label: string; userId: string; path: string; expected: number }> = [
      { label: "active manager cannot access volunteer matching", userId: profiles[0].userId, path: "/v1/matches", expected: 403 },
      { label: "pending volunteer cannot access operational routes", userId: profiles[1].userId, path: "/v1/claims", expected: 403 },
      { label: "disabled volunteer cannot access operational routes", userId: profiles[2].userId, path: "/v1/claims", expected: 403 },
      { label: "volunteer cannot access administrator routes", userId: profiles[3].userId, path: "/v1/admin/onboarding", expected: 403 },
      { label: "administrator cannot access volunteer-only matching", userId: profiles[4].userId, path: "/v1/matches", expected: 403 },
      { label: "unknown profile cannot access operational routes", userId: `security-missing-${suffix}`, path: "/v1/claims", expected: 404 },
    ];

    for (const test of cases) {
      const response = await handler(event("GET", test.path, test.userId));
      if (response.statusCode !== test.expected) {
        throw new Error(`${test.label}: expected ${test.expected}, received ${response.statusCode}: ${response.body}`);
      }
    }

    const clearedPhone = await updateProfile(profiles[0].userId, { phone: "" });
    if (Object.hasOwn(clearedPhone, "phone")) {
      throw new Error("Clearing a phone number must remove the optional phone attribute, not store null.");
    }

    console.log("Authorization integration tests passed: role isolation, pending/disabled account denial and missing-profile denial.");
  } finally {
    await Promise.all(profiles.map((profile) => db.send(new DeleteCommand({
      TableName: table, Key: { userId: profile.userId },
    }))));
  }
}

main().catch((error) => {
  console.error("Authorization integration tests failed.", error);
  process.exitCode = 1;
});
