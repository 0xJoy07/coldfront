import { randomUUID } from "node:crypto";
import { GetCommand, PutCommand, QueryCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { badRequest, conflict, notFound } from "../../../shared/http/errors.js";
import { createPage, decodePageToken, type Page, type PageOptions } from "../../../shared/http/pagination.js";

type Address = { line1: string; line2?: string; city: string; state: string; postalCode: string };
type Location = { lat: number; lng: number };
export type Shelter = {
  shelterId: string; name: string; contactUserId: string; address: Address; regionId: string; location: Location;
  status: "ACTIVE" | "INACTIVE" | "VERIFICATION_PENDING"; statusShelterSk: string; createdAt: string; updatedAt: string;
};
function requiredText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw badRequest(field + " is required and must be at most " + max + " characters.");
  return value.trim();
}
function parseAddress(value: unknown): Address {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw badRequest("address must be an object.");
  const a = value as Record<string, unknown>;
  return { line1: requiredText(a.line1, "address.line1", 120),
    ...(typeof a.line2 === "string" && a.line2.trim() ? { line2: a.line2.trim().slice(0, 120) } : {}),
    city: requiredText(a.city, "address.city", 80), state: requiredText(a.state, "address.state", 80),
    postalCode: requiredText(a.postalCode, "address.postalCode", 12) };
}
function parseLocation(value: unknown): Location {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw badRequest("location must contain lat and lng.");
  const v = value as Record<string, unknown>;
  if (typeof v.lat !== "number" || typeof v.lng !== "number" || !Number.isFinite(v.lat) || !Number.isFinite(v.lng) || Math.abs(v.lat) > 90 || Math.abs(v.lng) > 180) throw badRequest("location must contain valid latitude and longitude coordinates.");
  return { lat: v.lat, lng: v.lng };
}
export async function createShelter(managerId: string, input: Record<string, unknown>): Promise<Shelter> {
  const now = new Date().toISOString(); const id = randomUUID();
  const item: Shelter = {
    shelterId: id, name: requiredText(input.name, "name", 120), contactUserId: managerId,
    address: parseAddress(input.address), regionId: requiredText(input.regionId, "regionId", 60).toUpperCase().replace(/\s+/g, "-"),
    location: parseLocation(input.location), status: "ACTIVE", statusShelterSk: "ACTIVE#" + id, createdAt: now, updatedAt: now,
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
  const result = await db.send(new GetCommand({ TableName: tableName("shelters"), Key: { shelterId } }));
  const shelter = result.Item as Shelter | undefined;
  if (!shelter || shelter.contactUserId !== managerId) throw notFound("Shelter was not found.");
  return shelter;
}
