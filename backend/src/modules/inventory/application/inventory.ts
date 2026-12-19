import { randomUUID } from "node:crypto";
import { GetCommand, PutCommand, QueryCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { ApiError, badRequest, conflict, notFound } from "../../../shared/http/errors.js";
import { getOwnedCollectionPoint, listCollectionPoints } from "../../collection-points/application/collection-points.js";

export type InventoryCategory = "BLANKET" | "JACKET";
export type InventoryCondition = "NEW" | "GOOD" | "USABLE";
export type InventoryBundle = {
  bundleId: string; collectionPointId: string; createdBy: string; category: InventoryCategory; quantity: number;
  condition?: InventoryCondition; status: "AVAILABLE"; regionId: string; location: { lat: number; lng: number };
  regionCategoryStatus: string; createdBundleSk: string; statusBundleSk: string; createdAt: string; updatedAt: string;
};
export async function createInventoryBundle(managerId: string, input: Record<string, unknown>): Promise<InventoryBundle> {
  if (typeof input.collectionPointId !== "string" || !input.collectionPointId.trim()) throw badRequest("collectionPointId is required.");
  const point = await getOwnedCollectionPoint(managerId, input.collectionPointId.trim());
  if (point.status !== "ACTIVE") throw new ApiError(403, "COLLECTION_POINT_INACTIVE", "Inventory can only be added to an active collection point.");
  if (input.category !== "BLANKET" && input.category !== "JACKET") throw badRequest("category must be BLANKET or JACKET.");
  if (!Number.isSafeInteger(input.quantity) || (input.quantity as number) <= 0 || (input.quantity as number) > 100000) throw badRequest("quantity must be a positive integer no greater than 100000.");
  if (input.condition !== undefined && input.condition !== "NEW" && input.condition !== "GOOD" && input.condition !== "USABLE") throw badRequest("condition must be NEW, GOOD or USABLE.");
  const now = new Date().toISOString(); const id = randomUUID(); const category = input.category as InventoryCategory;
  const item: InventoryBundle = {
    bundleId: id, collectionPointId: point.collectionPointId, createdBy: managerId, category,
    quantity: input.quantity as number, ...(input.condition ? { condition: input.condition as InventoryCondition } : {}),
    status: "AVAILABLE", regionId: point.regionId, location: point.location,
    regionCategoryStatus: point.regionId + "#" + category + "#AVAILABLE",
    createdBundleSk: now + "#" + id, statusBundleSk: "AVAILABLE#" + id, createdAt: now, updatedAt: now,
  };
  try {
    await db.send(new PutCommand({ TableName: tableName("inventory-bundles"), Item: item, ConditionExpression: "attribute_not_exists(bundleId)" }));
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") throw conflict("Inventory bundle could not be created.");
    throw error;
  }
  return item;
}
export async function listInventoryBundles(managerId: string, collectionPointId?: string): Promise<InventoryBundle[]> {
  const points = collectionPointId ? [await getOwnedCollectionPoint(managerId, collectionPointId)] : await listCollectionPoints(managerId);
  const groups = await Promise.all(points.map(async (point) => {
    const items: InventoryBundle[] = []; let cursor: QueryCommandInput["ExclusiveStartKey"];
    do {
      const result = await db.send(new QueryCommand({ TableName: tableName("inventory-bundles"), IndexName: "byCollectionPoint",
        KeyConditionExpression: "collectionPointId = :collectionPointId", ExpressionAttributeValues: { ":collectionPointId": point.collectionPointId }, ExclusiveStartKey: cursor }));
      items.push(...((result.Items ?? []) as InventoryBundle[])); cursor = result.LastEvaluatedKey;
    } while (cursor);
    return items;
  }));
  return groups.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function getOwnedInventoryBundle(managerId: string, bundleId: string): Promise<InventoryBundle> {
  const result = await db.send(new GetCommand({ TableName: tableName("inventory-bundles"), Key: { bundleId } }));
  const bundle = result.Item as InventoryBundle | undefined;
  if (!bundle) throw notFound("Inventory bundle was not found.");
  await getOwnedCollectionPoint(managerId, bundle.collectionPointId);
  return bundle;
}
