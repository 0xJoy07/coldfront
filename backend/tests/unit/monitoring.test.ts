import assert from "node:assert/strict";
import { test } from "node:test";
import { handler } from "../../src/interfaces/http/lambda.handler.js";

test("access denials include correlation data but omit private input", async t => {
  const logs: unknown[] = [];
  t.mock.method(console, "warn", (entry: unknown) => logs.push(entry));
  const path = "/v1/claims/private-identifier/pickup";
  const result = await handler({
    requestContext: { requestId: "trace-test", http: { method: "POST", path } },
    headers: { authorization: "Bearer private-token" }, body: "private-body",
  });
  assert.equal(result.statusCode, 401);
  assert.equal(logs.length, 1);
  assert.doesNotMatch(JSON.stringify(logs), /private-/);
  assert.match(JSON.stringify(logs), /trace-test/);
  assert.match(JSON.stringify(logs), /pickup/);
});
