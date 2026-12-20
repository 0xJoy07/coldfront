import assert from "node:assert/strict";
import { ApiError } from "../../src/shared/http/errors.js";
import { parseNeededBy } from "../../src/modules/shelter-needs/application/shelter-needs.js";

assert.equal(parseNeededBy("2027-01-15"), "2027-01-15T23:59:59.999Z");
assert.throws(
  () => parseNeededBy("2026-02-31"),
  (error: unknown) => error instanceof ApiError && error.statusCode === 400,
  "an impossible calendar date must be rejected instead of normalized into March",
);

console.log("Shelter need date validation tests passed.");
