import "../../scripts/local/environment.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DeleteCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../src/infrastructure/persistence/dynamodb/client.js";
import { handler } from "../../src/interfaces/http/lambda.handler.js";
import type { HttpApiEvent } from "../../src/shared/http/types.js";
import { getProfile } from "../../src/modules/users/application/user-profile.js";
import { listPendingOnboarding, reviewOnboarding, submitOnboarding } from "../../src/modules/onboarding/application/submit-onboarding.js";

const suffix = randomUUID();
const adminId = "admin-" + suffix;
const approvedId = `volunteer-approved-${suffix}`;
const rejectedId = `volunteer-rejected-${suffix}`;
const racedId = `volunteer-raced-${suffix}`;

function event(method: string, path: string, userId: string): HttpApiEvent {
  return {
    version: "2.0", rawPath: path, headers: {},
    requestContext: {
      requestId: `onboarding-${suffix}`, stage: "$default",
      http: { method, path },
      authorizer: { jwt: { claims: { token_use: "id", exp: String(Math.floor(Date.now() / 1000) + 300), sub: userId, email: "volunteer-test@example.test", email_verified: "true" } } },
    },
  } as HttpApiEvent;
}

async function main() {
  const table = tableName("users");
  try {
    await db.send(new PutCommand({ TableName: table, Item: { userId: adminId, role: "ADMIN", accountStatus: "ACTIVE", onboardingStatus: "APPROVED" } }));
    const approvedApplication = await submitOnboarding(approvedId, "approved-volunteer@example.test", {
      role: "VOLUNTEER", displayName: "Volunteer Approval Test", regionId: "KOLKATA-CENTRAL",
    });
    const rejectedApplication = await submitOnboarding(rejectedId, "rejected-volunteer@example.test", {
      role: "VOLUNTEER", displayName: "Volunteer Rejection Test", regionId: "KOLKATA-NORTH",
    });
    await submitOnboarding(racedId, "raced-volunteer@example.test", {
      role: "VOLUNTEER", displayName: "Volunteer Concurrent Review Test", regionId: "KOLKATA-CENTRAL",
    });

    for (const profile of [approvedApplication, rejectedApplication]) {
      if (profile.accountStatus !== "PENDING_REVIEW" ||
          profile.onboardingStatus !== "PENDING_REVIEW" ||
          profile.onboardingStatusPk !== "PENDING_REVIEW") {
        throw new Error("New volunteer must be stored as PENDING_REVIEW.");
      }
      const matches = await handler(event("GET", "/v1/matches", profile.userId));
      const claims = await handler(event("GET", "/v1/claims", profile.userId));
      if (matches.statusCode !== 403 || claims.statusCode !== 403) {
        throw new Error("Pending volunteer accessed a protected volunteer endpoint.");
      }
    }

    const queuePage = await listPendingOnboarding({ limit: 50 });
    const queue = queuePage.items;
    const queuedIds = new Set(queue.map((application) => application.userId));
    if (!queuedIds.has(approvedId) || !queuedIds.has(rejectedId)) {
      throw new Error("Pending volunteer applications must appear in the administrator queue.");
    }

    await assert.rejects(reviewOnboarding(rejectedId, approvedId, "APPROVED"), { statusCode: 409 });
    const approval = await reviewOnboarding(adminId, approvedId, "APPROVED");
    const approvedProfile = await getProfile(approvedId);
    if (approval.accountStatus !== "ACTIVE" || approvedProfile?.onboardingStatus !== "APPROVED") {
      throw new Error("Admin approval did not activate the volunteer.");
    }

    const rejection = await reviewOnboarding(adminId, rejectedId, "REJECTED");
    const rejectedProfile = await getProfile(rejectedId);
    if (rejection.accountStatus !== "DISABLED" || rejectedProfile?.onboardingStatus !== "REJECTED") {
      throw new Error("Admin rejection did not disable the volunteer.");
    }

    // Both competing decisions must be made by a real, seeded administrator.
    // The target application's conditional update is what should reject the loser.
    const concurrentReviews = await Promise.allSettled([
      reviewOnboarding(adminId, racedId, "APPROVED"),
      reviewOnboarding(adminId, racedId, "REJECTED"),
    ]);
    const successfulReviews = concurrentReviews.filter((result) => result.status === "fulfilled");
    const failedReview = concurrentReviews.find((result) => result.status === "rejected");
    if (successfulReviews.length !== 1 || !failedReview || failedReview.status !== "rejected" ||
        ![404, 409].includes((failedReview.reason as { statusCode?: number }).statusCode ?? 0)) {
      throw new Error("Concurrent onboarding reviews must produce one decision and a deliberate 404/409 for the loser.");
    }

    console.log("Volunteer onboarding approval tests passed: pending by default, protected routes denied, approval/rejection and concurrent review are handled safely.");
  } finally {
    await Promise.all([approvedId, rejectedId, racedId, adminId].map((userId) =>
      db.send(new DeleteCommand({ TableName: table, Key: { userId } }))
    ));
  }
}

main().catch((error) => {
  console.error("Volunteer onboarding approval tests failed.", error);
  process.exitCode = 1;
});
