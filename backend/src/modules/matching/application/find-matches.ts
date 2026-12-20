import { setTimeout as delay } from "node:timers/promises";
import { ApiError } from "../../../shared/http/errors.js";
import { queryIndex } from "../../../infrastructure/persistence/dynamodb/query.js";
import { BatchGetCommand } from "@aws-sdk/lib-dynamodb";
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
type Shelter = { regionId: string; shelterId: string; name: string; status: string; location: Location };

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

async function loadShelters(ids: string[], regionId: string) {
  const table = tableName("shelters");
  const shelters = new Map<string, Shelter>();
  for (let i = 0; i < ids.length; i += 100) {
    let keys = ids.slice(i, i + 100).map(shelterId => ({ shelterId }));
    for (let attempt = 0; keys.length; attempt++) {
      if (attempt === 4) throw new ApiError(503, "MATCHING_BUSY", "Please retry matching shortly.");
      if (attempt) await delay(25 * 2 ** attempt * Math.random());
      const result = await db.send(new BatchGetCommand({
        RequestItems: { [table]: {
          Keys: keys, ConsistentRead: true,
          ProjectionExpression: "shelterId, regionId, #name, #status, #location",
          ExpressionAttributeNames: { "#name": "name", "#status": "status", "#location": "location" },
        } },
      }));
      for (const item of (result.Responses?.[table] ?? []) as Shelter[]) {
        if (item.regionId === regionId && item.status === "ACTIVE" && isValidLocation(item.location)) {
          shelters.set(item.shelterId, item);
        }
      }
      keys = (result.UnprocessedKeys?.[table]?.Keys ?? []) as typeof keys;
    }
  }
  return shelters;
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
  const ranked = candidates.filter(c => Number.isSafeInteger(c.remainingNeed) && c.remainingNeed > 0 &&
    Number.isFinite(c.distanceKm) && c.distanceKm >= 0 && Object.hasOwn(priorityRank, c.priority)).sort((a, b) =>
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

  const selected = [...new Set(categories)];
  const [inventory, demand] = await Promise.all([
    queryIndex<InventoryBundle>("available", selected.map(c => regionId + "#" + c + "#AVAILABLE")),
    queryIndex<ShelterNeed>("demand", selected.map(c => regionId + "#" + c + "#OPEN")),
  ]);
  const bundles = inventory.filter(b => b.status === "AVAILABLE" && isValidLocation(b.location) &&
    Number.isSafeInteger(b.quantity) && b.quantity > 0).slice(0, MATCHING_MAX_BUNDLES);
  const minimum = new Map<ItemCategory, number>();
  for (const bundle of bundles) {
    minimum.set(bundle.category, Math.min(minimum.get(bundle.category) ?? Infinity, bundle.quantity));
  }
  const eligible = demand.filter(n => n.status === "OPEN" && n.remainingQty > 0 &&
    n.remainingQty >= (minimum.get(n.category) ?? Infinity)).slice(0, MATCHING_MAX_NEEDS);
  const shelterIds = [...new Set(eligible.map(n => n.shelterId))].slice(0, MATCHING_MAX_SHELTERS);
  const shelters = await loadShelters(shelterIds, regionId);
  const distances = new Map<string, number>();
  const matches: BundleMatch[] = [];
  for (const bundle of bundles) {
    for (const need of eligible) {
      if (bundle.category !== need.category || bundle.quantity > need.remainingQty) continue;
      const shelter = shelters.get(need.shelterId);
      if (!shelter) continue;
      const key = bundle.location.lat + "," + bundle.location.lng + ":" + need.shelterId;
      let distanceKm = distances.get(key);
      if (distanceKm === undefined) {
        distanceKm = haversineKm(bundle.location, shelter.location);
        if (distances.size < 4096) distances.set(key, distanceKm);
      }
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
