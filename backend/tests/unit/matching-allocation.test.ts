import { allocateCandidates, MATCHING_MAX_BUNDLES, MATCHING_MAX_NEEDS, MATCHING_MAX_SHELTERS, type BundleMatch } from "../../src/modules/matching/application/find-matches.js";

function candidate(overrides: Partial<BundleMatch> & Pick<BundleMatch, "bundleId" | "needId" | "quantity" | "remainingNeed">): BundleMatch {
  return {
    collectionPointId: "cp-1",
    shelterId: "shelter-" + overrides.needId, shelterName: "Test Shelter",
    category: "BLANKET",
    priority: "MEDIUM", distanceKm: 5, ...overrides,
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const allocated = allocateCandidates([
  candidate({ bundleId: "bundle-a", needId: "need-a", quantity: 6, remainingNeed: 10 }),
  candidate({ bundleId: "bundle-b", needId: "need-a", quantity: 6, remainingNeed: 10 }),
]);
assert(allocated.length === 1, "Two six-piece bundles must not be recommended against ten pieces of demand.");
assert(allocated[0].remainingNeed === 4, "Remaining demand after the first allocation must be four.");

const sharedBundle = allocateCandidates([
  candidate({ bundleId: "bundle-shared", needId: "need-low", quantity: 5, remainingNeed: 10, priority: "LOW" }),
  candidate({ bundleId: "bundle-shared", needId: "need-critical", quantity: 5, remainingNeed: 10, priority: "CRITICAL" }),
]);
assert(sharedBundle.length === 1, "One bundle must never be recommended to two different needs.");
assert(sharedBundle[0].needId === "need-critical", "A shared bundle must be assigned to the highest-ranked need.");

const independentNeeds = allocateCandidates([
  candidate({ bundleId: "bundle-c", needId: "need-c", quantity: 6, remainingNeed: 6 }),
  candidate({ bundleId: "bundle-d", needId: "need-d", quantity: 6, remainingNeed: 6 }),
]);
assert(independentNeeds.length === 2, "Independent demand may receive separate bundles.");
assert(MATCHING_MAX_BUNDLES > 0 && MATCHING_MAX_NEEDS > 0 && MATCHING_MAX_SHELTERS > 0,
  "Matching work limits must remain positive.");
assert(MATCHING_MAX_BUNDLES <= 200 && MATCHING_MAX_NEEDS <= 200 && MATCHING_MAX_SHELTERS <= 200,
  "Matching work limits must protect a 15-second Lambda invocation.");

const valid = candidate({ bundleId: "valid", needId: "target", remainingNeed: 10, quantity: 2 });
for (const invalid of [{ remainingNeed: NaN }, { distanceKm: -1 }, { quantity: 1.5 }]) {
  assert(allocateCandidates([{ ...valid, ...invalid }]).length === 0, "Skip inconsistent candidates.");
}
const tied = [valid, { ...valid, bundleId: "another" }];
assert(allocateCandidates(tied)[0].bundleId === allocateCandidates(tied.reverse())[0].bundleId, "Stable tie break.");

console.log("Matching allocation tests passed: no aggregate over-allocation, no duplicate bundle assignment, priority preserved, stable ties and bounded work.");
