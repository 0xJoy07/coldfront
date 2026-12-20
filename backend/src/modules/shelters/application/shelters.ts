import { randomUUID } from "node:crypto";
import { GetCommand, PutCommand, QueryCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { conflict, notFound } from "../../../shared/http/errors.js";
import { addressValue, locationValue, text, type Address, type Location } from "../../../shared/location.js";
import { createPage, decodePageToken, type Page, type PageOptions } from "../../../shared/http/pagination.js";

export type Shelter = {
  shelterId: string; name: string; contactUserId: string; address: Address; regionId: string; location: Location;
  status: "ACTIVE" | "INACTIVE" | "VERIFICATION_PENDING"; statusShelterSk: string; createdAt: string; updatedAt: string;
};
export async function createShelter(managerId: string, input: Record<string, unknown>): Promise<Shelter> {
  const now = new Date().toISOString(); const id = randomUUID();
  const item: Shelter = {
    shelterId: id, name: text(input.name, "name", 120), contactUserId: managerId,
    address: addressValue(input.address), regionId: text(input.regionId, "regionId", 60).toUpperCase().replace(/\s+/g, "-"),
    location: locationValue(input.location), status: "ACTIVE", statusShelterSk: "ACTIVE#" + id, createdAt: now, updatedAt: now,
  };
  try {
    await db.send(new PutCommand({ TableName: tableName("shelters"), Item: item, ConditionExpression: "attribute_not_exists(shelterId)" }));
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") throw conflict("Shelter could not be created.");
    throw error;
  }
  return item;
}
export async function listShelters(managerId: string, options: PageOptions): Promise<Page<Shelter>> {
  const scope = `shelters:manager:${managerId}`;
  const result = await db.send(new QueryCommand({ TableName: tableName("shelters"), IndexName: "byContactUser",
    KeyConditionExpression: "contactUserId = :managerId", ExpressionAttributeValues: { ":managerId": managerId },
    Limit: options.limit, ExclusiveStartKey: decodePageToken(options.nextToken, scope) as QueryCommandInput["ExclusiveStartKey"] }));
  return createPage((result.Items ?? []) as Shelter[], result.LastEvaluatedKey, scope);
}
export async function getOwnedShelter(managerId: string, shelterId: string): Promise<Shelter> {
  const result = await db.send(new GetCommand({ ConsistentRead: true, TableName: tableName("shelters"), Key: { shelterId } }));
  const shelter = result.Item as Shelter | undefined;
  if (!shelter || shelter.contactUserId !== managerId) throw notFound("Shelter was not found.");
  return shelter;
}
