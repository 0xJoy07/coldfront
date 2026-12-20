import assert from "node:assert/strict";
import { ApiError } from "../../src/shared/http/errors.js";
import { decodePageToken, encodePageToken, parsePageOptions } from "../../src/shared/http/pagination.js";

assert.deepEqual(parsePageOptions({ limit: "25" }), { limit: 25, nextToken: undefined });
assert.deepEqual(parsePageOptions({}), { limit: 50, nextToken: undefined });
assert.throws(() => parsePageOptions({ limit: "0" }), ApiError);
assert.throws(() => parsePageOptions({ limit: "1.5" }), ApiError);

const token = encodePageToken("claims:user-1", { volunteerId: "user-1", volunteerClaimSk: "time#claim" });
assert.deepEqual(decodePageToken(token, "claims:user-1"), {
  volunteerId: "user-1", volunteerClaimSk: "time#claim",
});
assert.throws(() => decodePageToken(token, "claims:user-2"), ApiError);

console.log("Pagination token tests passed.");
