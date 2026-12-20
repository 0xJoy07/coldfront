import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { handler } from "../../src/interfaces/http/lambda.handler.js";
import { listResponse } from "../../src/shared/http/response.js";
import { addressValue, locationValue } from "../../src/shared/location.js";

const requestContext = { requestId: "contract", http: { method: "GET", path: "/" } };

test("documented routes retain their authentication and validation boundaries", async () => {
  const docs = readFileSync(new URL("../../../docs/backend-api.md", import.meta.url), "utf8");
  const routes = [...docs.matchAll(/^\| (GET|PATCH|POST) \| .(\/v1\/[^\s|]+). \|/gm)];
  assert.ok(routes.length >= 27);
  for (const [, method, template] of routes) {
    const path = template.replace(/\{[^}]+\}/g, "sample");
    const response = await handler({
      requestContext: { ...requestContext, http: { method, path } },
      headers: { "content-type": "application/json" }, body: "{}",
    });
    const publicAuth = path.startsWith("/v1/auth/") && !path.endsWith("/logout");
    assert.equal(response.statusCode, publicAuth ? 400 : 401, path);
    assert.equal(response.headers["x-request-id"], JSON.parse(response.body).requestId);
  }
});

test("list pagination is optional and reports the next offset", () => {
  const page = (params: Record<string, string>) =>
    JSON.parse(listResponse([1, 2, 3], { requestContext, queryStringParameters: params }, "test").body);
  assert.deepEqual(page({}), { data: [1, 2, 3], requestId: "test" });
  assert.equal(page({ limit: "2" }).nextOffset, 2);
  assert.deepEqual(page({ limit: "2", offset: "2" }), { data: [3], total: 3, nextOffset: null, requestId: "test" });
  assert.throws(() => page({ limit: "101" }), { statusCode: 400 });
  assert.throws(() => page({ limit: "2", offset: "-1" }), { statusCode: 400 });
});

test("shared location validation handles boundaries and incomplete addresses", () => {
  assert.deepEqual(locationValue({ lat: 90, lng: -180 }), { lat: 90, lng: -180 });
  assert.throws(() => locationValue({ lat: 91, lng: 0 }), { statusCode: 400 });
  assert.throws(() => addressValue({ city: "Kolkata" }), { statusCode: 400 });
});
