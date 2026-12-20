import { handler } from "../../src/interfaces/http/lambda.handler.js";
import { parseJsonBody, objectBody, requiredString } from "../../src/shared/http/validation.js";
import { ApiError } from "../../src/shared/http/errors.js";
import type { HttpApiEvent } from "../../src/shared/http/types.js";

const assert = {
  equal(actual: unknown, expected: unknown) {
    if (!Object.is(actual, expected)) throw new Error(`Expected ${String(actual)} to equal ${String(expected)}.`);
  },
  match(actual: string, expected: RegExp) {
    if (!expected.test(actual)) throw new Error(`Expected ${JSON.stringify(actual)} to match ${expected}.`);
  },
  throws(callback: () => unknown, expectedError: typeof ApiError) {
    try { callback(); } catch (error) {
      if (error instanceof expectedError) return;
      throw new Error(`Expected ${expectedError.name}, but caught ${String(error)}.`);
    }
    throw new Error(`Expected ${expectedError.name} to be thrown.`);
  },
};

function event(method: string, path: string, options: {
  claims?: Record<string, string>; body?: unknown; contentType?: string; stage?: string;
} = {}) {
  return {
    version: "2.0", rawPath: path,
    headers: options.contentType ? { "content-type": options.contentType } : {},
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    requestContext: {
      requestId: "local-smoke-test", http: { method, path },
      ...(options.stage ? { stage: options.stage } : {}),
      ...(options.claims ? { authorizer: { jwt: { claims: options.claims } } } : {}),
    },
  } as HttpApiEvent;
}

async function main() {
  const health = await handler(event("GET", "/health"));
  assert.equal(health.statusCode, 200);
  assert.match(health.body, /"status":"ok"/);

  const stageHealth = await handler(event("GET", "/dev/health", { stage: "dev" }));
  assert.equal(stageHealth.statusCode, 200);
  assert.match(stageHealth.body, /"status":"ok"/);

  const unauthenticated = await handler(event("GET", "/v1/me"));
  assert.equal(unauthenticated.statusCode, 401);

  assert.equal(health.headers["cache-control"], "no-store");
  const claims = { sub: "test", exp: String(Math.floor(Date.now() / 1000) + 60), token_use: "id" };
  for (const invalid of [{ ...claims, exp: "1" }, { ...claims, token_use: "access" }, { sub: "test" }]) {
    assert.equal((await handler(event("GET", "/v1/me", { claims: invalid }))).statusCode, 401);
  }

  const invalidRegistration = await handler(event("POST", "/v1/auth/register", {
    contentType: "application/json", body: {},
  }));
  assert.equal(invalidRegistration.statusCode, 400);
  assert.match(invalidRegistration.body, /email/i);

  const unverifiedOnboarding = await handler(event("POST", "/v1/onboarding", {
    contentType: "application/json",
    claims: { token_use: "id", exp: String(Math.floor(Date.now() / 1000) + 300), sub: "cognito-user-123", email: "volunteer@example.test", email_verified: "false" },
    body: { role: "VOLUNTEER", displayName: "Test Volunteer", regionId: "KOLKATA-CENTRAL" },
  }));
  assert.equal(unverifiedOnboarding.statusCode, 400);
  assert.match(unverifiedOnboarding.body, /Verify your email/i);

  const forbiddenRole = await handler(event("POST", "/v1/onboarding", {
    contentType: "application/json",
    claims: { token_use: "id", exp: String(Math.floor(Date.now() / 1000) + 300), sub: "cognito-user-123", email: "volunteer@example.test", email_verified: "true" },
    body: { role: "ADMIN", displayName: "Test User", regionId: "KOLKATA-CENTRAL" },
  }));
  assert.equal(forbiddenRole.statusCode, 400);
  assert.match(forbiddenRole.body, /Choose Volunteer/i);


  for (const [method, path] of [
    ["POST", "/v1/collection-points"],
    ["GET", "/v1/collection-points"],
    ["POST", "/v1/inventory"],
    ["GET", "/v1/inventory"],
    ["POST", "/v1/shelters"],
    ["GET", "/v1/shelters"],
    ["POST", "/v1/shelters/needs"],
    ["GET", "/v1/matches"],
    ["POST", "/v1/claims"],
    ["GET", "/v1/claims"],
    ["POST", "/v1/claims/claim-123/pickup"],
    ["POST", "/v1/claims/claim-123/delivery"],
    ["POST", "/v1/claims/claim-123/cancel"],
    ["GET", "/v1/shelters/needs"],
    ["GET", "/v1/shelters/needs/need-123"],
    ["PATCH", "/v1/shelters/needs/need-123"],
  ] as const) {
    const protectedRoute = await handler(event(method, path, {
      contentType: method === "GET" ? undefined : "application/json",
      body: method === "GET" ? undefined : {},
    }));
    assert.equal(protectedRoute.statusCode, 401);
  }

  const missingRoute = await handler(event("GET", "/v1/unknown"));
  assert.equal(missingRoute.statusCode, 404);

  const bodyEvent = event("POST", "/v1/example", {
    contentType: "application/json", body: { displayName: "Test Volunteer" },
  });
  const parsed = parseJsonBody(bodyEvent, (value) => {
    const object = objectBody(value);
    return { displayName: requiredString(object, "displayName", { maxLength: 80 }) };
  });
  assert.equal(parsed.displayName, "Test Volunteer");

  assert.throws(() => parseJsonBody(
    { ...bodyEvent, body: "{invalid" },
    (value) => objectBody(value),
  ), ApiError);

  console.log("API smoke tests passed: health, protected identity, registration validation, onboarding guards, core application route authentication and JSON parsing.");
}
main().catch((error) => { console.error("API smoke tests failed.", error); throw error; });
