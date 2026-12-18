import { handler } from "../../src/interfaces/http/lambda.handler.js";
import {
  parseJsonBody,
  objectBody,
  requiredString,
} from "../../src/shared/http/validation.js";
import { ApiError } from "../../src/shared/http/errors.js";
import type { HttpApiEvent } from "../../src/shared/http/types.js";

const assert = {
  equal(actual: unknown, expected: unknown) {
    if (!Object.is(actual, expected)) {
      throw new Error(
        `Expected ${String(actual)} to equal ${String(expected)}.`,
      );
    }
  },
  match(actual: string, expected: RegExp) {
    if (!expected.test(actual)) {
      throw new Error(
        `Expected ${JSON.stringify(actual)} to match ${expected}.`,
      );
    }
  },
  throws(callback: () => unknown, expectedError: typeof ApiError) {
    try {
      callback();
    } catch (error) {
      if (error instanceof expectedError) return;
      throw new Error(
        `Expected ${expectedError.name}, but caught ${String(error)}.`,
      );
    }
    throw new Error(`Expected ${expectedError.name} to be thrown.`);
  },
};

function event(method: string, path: string, claims?: Record<string, string>) {
  return {
    version: "2.0",
    rawPath: path,
    headers: {},
    requestContext: {
      requestId: "local-smoke-test",
      http: { method, path },
      ...(claims ? { authorizer: { jwt: { claims } } } : {}),
    },
  } as HttpApiEvent;
}

async function main() {
  const health = await handler(event("GET", "/health"));
  assert.equal(health.statusCode, 200);
  assert.match(health.body, /"status":"ok"/);

  const unauthenticated = await handler(event("GET", "/v1/me"));
  assert.equal(unauthenticated.statusCode, 401);

  const authenticated = await handler(
    event("GET", "/v1/me", {
      sub: "cognito-user-123",
      email: "volunteer@example.test",
      "custom:role": "VOLUNTEER",
    }),
  );
  assert.equal(authenticated.statusCode, 200);
  assert.match(authenticated.body, /cognito-user-123/);
  assert.match(authenticated.body, /VOLUNTEER/);

  const missingRoute = await handler(event("GET", "/v1/unknown"));
  assert.equal(missingRoute.statusCode, 404);

  const bodyEvent = {
    ...event("POST", "/v1/example"),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ displayName: "Test Volunteer" }),
  } as HttpApiEvent;
  const parsed = parseJsonBody(bodyEvent, (value) => {
    const object = objectBody(value);
    return {
      displayName: requiredString(object, "displayName", { maxLength: 80 }),
    };
  });
  assert.equal(parsed.displayName, "Test Volunteer");

  assert.throws(
    () =>
      parseJsonBody(
        {
          ...bodyEvent,
          body: "{invalid",
        },
        (value) => objectBody(value),
      ),
    ApiError,
  );

  console.log(
    "API smoke tests passed: health, auth, identity, 404 and JSON validation.",
  );
}

main().catch((error) => {
  console.error("API smoke tests failed.", error);
  throw error;
});
