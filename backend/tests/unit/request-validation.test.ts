import assert from "node:assert/strict";
import { test } from "node:test";
import { handler } from "../../src/interfaces/http/lambda.handler.js";
import { jsonBody, resourceId } from "../../src/shared/http/validation.js";

function event(body: string, isBase64Encoded = false) {
  return {
    rawPath: "/v1/auth/login", body, isBase64Encoded,
    headers: { "content-type": "application/json" },
    requestContext: { http: { method: "POST", path: "/v1/auth/login" } },
  };
}

test("JSON limits apply to UTF-8 and base64 bodies", async () => {
  const large = "é".repeat(16385);
  for (const input of [event(large), event(Buffer.from(large).toString("base64"), true)]) {
    assert.equal((await handler(input)).statusCode, 413);
  }
});

test("only documented properties and types are accepted", () => {
  const fields = "address location requestedQty neededBy";
  for (const body of [{ address: { extra: true } }, { location: { lat: "22" } }, { requestedQty: [] }, { role: "ADMIN" }]) {
    assert.throws(() => jsonBody(event(JSON.stringify(body)), fields), { statusCode: 400 });
  }
  const valid = { location: { lat: 22, lng: 88 }, requestedQty: 2, neededBy: null };
  assert.deepEqual(jsonBody(event(JSON.stringify(valid)), fields), valid);
});

test("invalid resource identifiers return a client error", () => {
  assert.equal(resourceId("cp-demo-001"), "cp-demo-001");
  for (const id of ["%", "bad%2Fid", "..", "a".repeat(129)]) {
    assert.throws(() => resourceId(id), { statusCode: 400 });
  }
});

test("unsupported methods and error responses use safe defaults", async () => {
  const input = event("{}");
  input.requestContext.http.method = "TRACE";
  const result = await handler(input);
  assert.equal(result.statusCode, 405);
  assert.equal(result.headers["x-content-type-options"], "nosniff");
  assert.equal(result.headers["cache-control"], "no-store");
});
