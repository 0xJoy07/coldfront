import "../../scripts/local/environment.js";
import { findMatches, type ItemCategory } from "../../src/modules/matching/application/find-matches.js";

declare const process: {
  env: Record<string, string | undefined>;
  exitCode?: number;
};

async function main() {
  const regionId = process.env.MATCH_REGION_ID ?? "KOLKATA-CENTRAL";
  const categoryValue = process.env.MATCH_CATEGORY;
  const categories: ItemCategory[] = categoryValue
    ? [categoryValue as ItemCategory]
    : ["BLANKET", "JACKET"];
  const maxDistanceKm = Number(process.env.MATCH_MAX_DISTANCE_KM ?? "50");

  if (categories.some((category) => !["BLANKET", "JACKET"].includes(category))) {
    throw new Error("MATCH_CATEGORY must be BLANKET or JACKET.");
  }

  console.log("Finding available bundle matches...");
  console.log({ regionId, categories, maxDistanceKm });

  const matches = await findMatches({ regionId, categories, maxDistanceKm });

  if (!matches.length && process.env.EXPECT_MATCHES === "true") throw new Error("Seeded fixtures produced no matches.");
  if (matches.length === 0) {
    console.log("No matching bundles found. Check availability, need quantities, category, region and distance.");
    return;
  }

  console.table(matches.map((match, index) => ({
    rank: index + 1,
    bundleId: match.bundleId,
    needId: match.needId,
    shelter: match.shelterName,
    category: match.category,
    bundleQty: match.quantity,
    remainingNeed: match.remainingNeed,
    priority: match.priority,
    distanceKm: match.distanceKm,
  })));
  console.log(`Found ${matches.length} candidate match(es). No inventory was reserved.`);
}

main().catch((error) => {
  console.error("Local matching test failed:", error);
  process.exitCode = 1;
});
