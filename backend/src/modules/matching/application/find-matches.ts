import { GetCommand, QueryCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";

export type ItemCategory = "BLANKET" | "JACKET";
export type NeedPriority = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
type Location = { lat: number; lng: number };
type InventoryBundle = {
  bundleId: string; collectionPointId: string; category: ItemCategory; quantity: number;
  condition?: "NEW" | "GOOD" | "USABLE"; status: string; regionId: string; location: Location;
};
type ShelterNeed = {
  needId: string; shelterId: string; category: ItemCategory; remainingQty: number;
  priority: NeedPriority; neededBy?: string; status: string;
};
type Shelter = { shelterId: string; name: string; status: string; location: Location };

export type BundleMatch = {
  bundleId: string; collectionPointId: string; needId: string; shelterId: string;
  shelterName: string; category: ItemCategory; quantity: number; remainingNeed: number;
  priority: NeedPriority; distanceKm: number; neededBy?: string;
};
type FindMatchesOptions = { regionId: string; categories?: ItemCategory[]; maxDistanceKm?: number };

const priorityRank: Record<NeedPriority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
export const MATCHING_MAX_BUNDLES = 200;
export const MATCHING_MAX_NEEDS = 200;
export const MATCHING_MAX_SHELTERS = 200;

async function queryPartition<T>(
  logicalTable: "inventory-bundles" | "shelter-needs",
  partitionValue: string,
): Promise<T[]> {
  const items: T[] = [];
  let exclusiveStartKey: QueryCommandInput["ExclusiveStartKey"];
  do {
    const result = await db.send(new QueryCommand({
      TableName: tableName(logicalTable),
      IndexName: "byRegionCategoryStatus",
      KeyConditionExpression: "#partitionKey = :partitionValue",
      ExpressionAttributeNames: { "#partitionKey": "regionCategoryStatus" },
      ExpressionAttributeValues: { ":partitionValue": partitionValue },
      ExclusiveStartKey: exclusiveStartKey,
    }));
    items.push(...((result.Items ?? []) as T[]));
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return items;
}

function haversineKm(from: Location, to: Location): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const latitudeDelta = radians(to.lat - from.lat);
  const longitudeDelta = radians(to.lng - from.lng);
  const a = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) *
    Math.sin(longitudeDelta / 2) ** 2;
  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isValidLocation(location: Location | undefined): location is Location {
  return Boolean(location && Number.isFinite(location.lat) && Number.isFinite(location.lng) &&
    Math.abs(location.lat) <= 90 && Math.abs(location.lng) <= 180);
}

export function allocateCandidates(candidates: BundleMatch[]): BundleMatch[] {
  const remainingByNeed = new Map<string, number>();
  const assignedBundles = new Set<string>();
  const ranked = [...candidates].sort((a, b) =>
    priorityRank[a.priority] - priorityRank[b.priority] ||
    a.distanceKm - b.distanceKm ||
    (a.neededBy ?? "9999-12-31").localeCompare(b.neededBy ?? "9999-12-31") ||
    a.bundleId.localeCompare(b.bundleId) ||
    a.needId.localeCompare(b.needId)
  );
  const allocated: BundleMatch[] = [];
  for (const candidate of ranked) {
    if (assignedBundles.has(candidate.bundleId)) continue;
    const remaining = remainingByNeed.get(candidate.needId) ?? candidate.remainingNeed;
    if (!Number.isSafeInteger(candidate.quantity) || candidate.quantity <= 0 || candidate.quantity > remaining) continue;
    assignedBundles.add(candidate.bundleId);
    const remainingAfterAllocation = remaining - candidate.quantity;
    remainingByNeed.set(candidate.needId, remainingAfterAllocation);
    allocated.push({ ...candidate, remainingNeed: remainingAfterAllocation });
  }
  return allocated;
}

export async function findMatches({
  regionId, categories = ["BLANKET", "JACKET"], maxDistanceKm = 50,
}: FindMatchesOptions): Promise<BundleMatch[]> {
  if (!regionId.trim()) throw new Error("regionId is required.");
  if (!Number.isFinite(maxDistanceKm) || maxDistanceKm < 0) {
    throw new Error("maxDistanceKm must be a non-negative number.");
  }

  const partitions = await Promise.all(categories.map(async (category) => {
    const [bundles, needs] = await Promise.all([
      queryPartition<InventoryBundle>("inventory-bundles", `${regionId}#${category}#AVAILABLE`),
      queryPartition<ShelterNeed>("shelter-needs", `${regionId}#${category}#OPEN`),
    ]);
    return { bundles, needs };
  }));

  const bundles = partitions.flatMap((partition) => partition.bundles)
    .filter((bundle) => bundle.status === "AVAILABLE")
    .slice(0, MATCHING_MAX_BUNDLES);
  const needs = partitions.flatMap((partition) => partition.needs)
    .filter((need) => need.status === "OPEN" && need.remainingQty > 0)
    .slice(0, MATCHING_MAX_NEEDS);

  const shelterIds = [...new Set(needs.map((need) => need.shelterId))].slice(0, MATCHING_MAX_SHELTERS);
  const shelterEntries = await Promise.all(shelterIds.map(async (shelterId) => {
    const result = await db.send(new GetCommand({
      TableName: tableName("shelters"), Key: { shelterId },
    }));
    return [shelterId, result.Item as Shelter | undefined] as const;
  }));
  const shelters = new Map(shelterEntries.filter((entry): entry is readonly [string, Shelter] =>
    Boolean(entry[1] && entry[1].status === "ACTIVE" && isValidLocation(entry[1].location))
  ));

  const matches: BundleMatch[] = [];
  for (const bundle of bundles) {
    if (!isValidLocation(bundle.location) || bundle.quantity <= 0) continue;
    for (const need of needs) {
      if (bundle.category !== need.category || bundle.quantity > need.remainingQty) continue;
      const shelter = shelters.get(need.shelterId);
      if (!shelter) continue;
      const distanceKm = haversineKm(bundle.location, shelter.location);
      if (distanceKm > maxDistanceKm) continue;
      matches.push({
        bundleId: bundle.bundleId, collectionPointId: bundle.collectionPointId,
        needId: need.needId, shelterId: need.shelterId, shelterName: shelter.name,
        category: bundle.category, quantity: bundle.quantity, remainingNeed: need.remainingQty,
        priority: need.priority, distanceKm: Number(distanceKm.toFixed(2)), neededBy: need.neededBy,
      });
    }
  }
  return allocateCandidates(matches);
}
