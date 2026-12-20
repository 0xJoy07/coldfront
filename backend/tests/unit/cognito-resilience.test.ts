import assert from "node:assert/strict";
import { ApiError } from "../../src/shared/http/errors.js";
import { registerAccount } from "../../src/modules/identity/application/authentication.js";
import { cognitoRequest } from "../../src/modules/identity/infrastructure/cognito/client.js";

process.env.COGNITO_APP_CLIENT_ID = "test-client-id";

const originalFetch = globalThis.fetch;
async function withFetch(mock: typeof fetch, run: () => Promise<void>) {
  globalThis.fetch = mock;
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

await withFetch((async () => new Response(JSON.stringify({
  UserSub: "new-user-sub", UserConfirmed: false,
  CodeDeliveryDetails: { Destination: "a***@example.test" },
}), { status: 200 })) as typeof fetch, async () => {
  const newlyRegistered = await registerAccount({
    email: "person@example.test", password: "LongPassword1!", displayName: "Person",
  });
  assert.deepEqual(newlyRegistered, { submitted: true });
});

await withFetch((async () => new Response(JSON.stringify({
  __type: "UsernameExistsException",
}), { status: 400 })) as typeof fetch, async () => {
  const existingAccount = await registerAccount({
    email: "person@example.test", password: "LongPassword1!", displayName: "Person",
  });
  assert.deepEqual(existingAccount, { submitted: true });
});

await withFetch((async () => new Response(JSON.stringify({
  __type: "InternalErrorException",
}), { status: 500 })) as typeof fetch, async () => {
  await assert.rejects(
    cognitoRequest("InitiateAuth", {}),
    (error: unknown) => error instanceof ApiError && error.statusCode === 503,
  );
});

await withFetch((async (_input, init) => {
  assert.ok(init?.signal, "Cognito requests need a bounded abort signal.");
  throw Object.assign(new Error("request timed out"), { name: "TimeoutError" });
}) as typeof fetch, async () => {
  await assert.rejects(
    cognitoRequest("InitiateAuth", {}),
    (error: unknown) => error instanceof ApiError && error.statusCode === 503,
  );
});

console.log("Cognito resilience and registration privacy tests passed.");
