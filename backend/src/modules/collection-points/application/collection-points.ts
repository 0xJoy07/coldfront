import { randomUUID } from "node:crypto";
import { GetCommand, PutCommand, QueryCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { conflict, notFound } from "../../../shared/http/errors.js";
import { addressValue, locationValue, text, type Address, type Location } from "../../../shared/location.js";
import { createPage, decodePageToken, type Page, type PageOptions } from "../../../shared/http/pagination.js";

export type CollectionPoint = {
  collectionPointId: string; name: string; address: Address; regionId: string; location: Location;
  managerId: string; status: "ACTIVE" | "INACTIVE"; statusPointSk: string; createdAt: string; updatedAt: string;
};
export async function createCollectionPoint(managerId: string, input: Record<string, unknown>): Promise<CollectionPoint> {
  const now = new Date().toISOString(); const id = randomUUID();
  const item: CollectionPoint = {
    collectionPointId: id, name: text(input.name, "name", 120), address: addressValue(input.address),
    regionId: text(input.regionId, "regionId", 60).toUpperCase().replace(/\s+/g, "-"),
    location: locationValue(input.location), managerId, status: "ACTIVE", statusPointSk: "ACTIVE#" + id,
    createdAt: now, updatedAt: now,
  };
  try {
    await db.send(new PutCommand({ TableName: tableName("collection-points"), Item: item, ConditionExpression: "attribute_not_exists(collectionPointId)" }));
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") throw conflict("Collection point could not be created.");
    throw error;
  }
  return item;
}
export async function listCollectionPoints(managerId: string, options: PageOptions): Promise<Page<CollectionPoint>> {
  const scope = `collection-points:manager:${managerId}`;
  const result = await db.send(new QueryCommand({ TableName: tableName("collection-points"), IndexName: "byManager",
    KeyConditionExpression: "managerId = :managerId", ExpressionAttributeValues: { ":managerId": managerId },
    Limit: options.limit, ExclusiveStartKey: decodePageToken(options.nextToken, scope) as QueryCommandInput["ExclusiveStartKey"] }));
  return createPage((result.Items ?? []) as CollectionPoint[], result.LastEvaluatedKey, scope);
}
export async function getOwnedCollectionPoint(managerId: string, collectionPointId: string): Promise<CollectionPoint> {
  const result = await db.send(new GetCommand({ ConsistentRead: true, TableName: tableName("collection-points"), Key: { collectionPointId } }));
  const point = result.Item as CollectionPoint | undefined;
  if (!point || point.managerId !== managerId) throw notFound("Collection point was not found.");
  return point;
}
