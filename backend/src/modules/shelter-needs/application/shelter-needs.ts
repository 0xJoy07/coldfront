import { randomUUID } from "node:crypto";
import { GetCommand, PutCommand, QueryCommand, UpdateCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { ApiError, badRequest, conflict, notFound } from "../../../shared/http/errors.js";
import { getOwnedShelter, listShelters } from "../../shelters/application/shelters.js";

export type NeedPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type NeedCategory = "BLANKET" | "JACKET";
export type ShelterNeed = {
  needId: string; shelterId: string; regionId: string; category: NeedCategory;
  requestedQty: number; reservedQty: number; inTransitQty: number; deliveredQty: number; remainingQty: number;
  priority: NeedPriority; neededBy?: string; status: "OPEN" | "FULFILLED" | "OVER_ALLOCATED" | "CANCELLED";
  version: number; shelterNeedSk: string; regionCategoryStatus: string; priorityNeedSk: string;
  createdAt: string; updatedAt: string;
};
const rank: Record<NeedPriority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
function quantity(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0 || (value as number) > 1000000) throw badRequest("requestedQty must be a positive integer no greater than 1000000.");
  return value as number;
}
function parsePriority(value: unknown): NeedPriority {
  if (value !== "LOW" && value !== "MEDIUM" && value !== "HIGH" && value !== "CRITICAL") throw badRequest("priority must be LOW, MEDIUM, HIGH or CRITICAL.");
  return value;
}
function parseNeededBy(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(T.*Z)?$/.test(value) || !Number.isFinite(Date.parse(value))) throw badRequest("neededBy must be an ISO date or UTC timestamp.");
  return new Date(value.length === 10 ? value + "T23:59:59.999Z" : value).toISOString();
}
function derived(requested: number, committed: number) {
  const remainingQty = Math.max(0, requested - committed);
  return { remainingQty, status: requested < committed ? "OVER_ALLOCATED" as const : remainingQty === 0 ? "FULFILLED" as const : "OPEN" as const };
}
function keys(regionId: string, category: NeedCategory, status: "OPEN" | "FULFILLED" | "OVER_ALLOCATED", priority: NeedPriority, createdAt: string, needId: string) {
  return { shelterNeedSk: status + "#" + category + "#" + needId,
    regionCategoryStatus: regionId + "#" + category + "#" + status,
    priorityNeedSk: rank[priority] + "#" + createdAt + "#" + needId };
}
export async function createShelterNeed(managerId: string, input: Record<string, unknown>): Promise<ShelterNeed> {
  if (typeof input.shelterId !== "string" || !input.shelterId.trim()) throw badRequest("shelterId is required.");
  const shelter = await getOwnedShelter(managerId, input.shelterId.trim());
  if (shelter.status !== "ACTIVE") throw new ApiError(403, "SHELTER_INACTIVE", "Needs can only be published for an active shelter.");
  if (input.category !== "BLANKET" && input.category !== "JACKET") throw badRequest("category must be BLANKET or JACKET.");
  const category = input.category as NeedCategory;
  const requestedQty = quantity(input.requestedQty);
  const priorityValue = input.priority === undefined ? "MEDIUM" : parsePriority(input.priority);
  const due = parseNeededBy(input.neededBy); const now = new Date().toISOString(); const needId = randomUUID();
  const item: ShelterNeed = {
    needId, shelterId: shelter.shelterId, regionId: shelter.regionId, category,
    requestedQty, reservedQty: 0, inTransitQty: 0, deliveredQty: 0, remainingQty: requestedQty,
    priority: priorityValue, ...(due ? { neededBy: due } : {}), status: "OPEN", version: 1,
    ...keys(shelter.regionId, category, "OPEN", priorityValue, now, needId), createdAt: now, updatedAt: now,
  };
  try {
    await db.send(new PutCommand({ TableName: tableName("shelter-needs"), Item: item, ConditionExpression: "attribute_not_exists(needId)" }));
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") throw conflict("Shelter need could not be created.");
    throw error;
  }
  return item;
}
export async function listShelterNeeds(managerId: string, shelterId?: string): Promise<ShelterNeed[]> {
  const shelters = shelterId ? [await getOwnedShelter(managerId, shelterId)] : await listShelters(managerId);
  const groups = await Promise.all(shelters.map(async (shelter) => {
    const items: ShelterNeed[] = []; let cursor: QueryCommandInput["ExclusiveStartKey"];
    do {
      const result = await db.send(new QueryCommand({ TableName: tableName("shelter-needs"), IndexName: "byShelterAndStatus",
        KeyConditionExpression: "shelterId = :shelterId", ExpressionAttributeValues: { ":shelterId": shelter.shelterId }, ExclusiveStartKey: cursor }));
      items.push(...((result.Items ?? []) as ShelterNeed[])); cursor = result.LastEvaluatedKey;
    } while (cursor);
    return items;
  }));
  return groups.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function getOwnedShelterNeed(managerId: string, needId: string): Promise<ShelterNeed> {
  const result = await db.send(new GetCommand({ TableName: tableName("shelter-needs"), Key: { needId } }));
  const need = result.Item as ShelterNeed | undefined;
  if (!need) throw notFound("Shelter need was not found.");
  await getOwnedShelter(managerId, need.shelterId);
  return need;
}
export async function updateShelterNeed(managerId: string, needId: string, input: Record<string, unknown>): Promise<ShelterNeed> {
  const current = await getOwnedShelterNeed(managerId, needId);
  if (!Number.isSafeInteger(input.version) || input.version !== current.version) throw conflict("A current version is required. Refresh the need and retry with its latest version.");
  if (current.status === "CANCELLED") throw conflict("A cancelled need cannot be updated.");
  const requested = input.requestedQty === undefined ? current.requestedQty : quantity(input.requestedQty);
  const nextPriority = input.priority === undefined ? current.priority : parsePriority(input.priority);
  const due = input.neededBy === undefined ? current.neededBy : parseNeededBy(input.neededBy);
  const committed = current.reservedQty + current.inTransitQty + current.deliveredQty;
  const calculated = derived(requested, committed); const now = new Date().toISOString();
  const index = keys(current.regionId, current.category, calculated.status, nextPriority, current.createdAt, current.needId);
  try {
    const result = await db.send(new UpdateCommand({
      TableName: tableName("shelter-needs"), Key: { needId },
      UpdateExpression: "SET requestedQty = :requested, remainingQty = :remaining, #status = :status, #priority = :priority, priorityNeedSk = :prioritySk, shelterNeedSk = :shelterSk, regionCategoryStatus = :regionSk, neededBy = :neededBy, version = version + :one, updatedAt = :updatedAt",
      ConditionExpression: "shelterId = :shelterId AND version = :version AND #status <> :cancelled",
      ExpressionAttributeNames: { "#status": "status", "#priority": "priority" },
      ExpressionAttributeValues: {
        ":requested": requested, ":remaining": calculated.remainingQty, ":status": calculated.status,
        ":priority": nextPriority, ":prioritySk": index.priorityNeedSk, ":shelterSk": index.shelterNeedSk,
        ":regionSk": index.regionCategoryStatus, ":neededBy": due ?? null, ":one": 1, ":updatedAt": now,
        ":shelterId": current.shelterId, ":version": current.version, ":cancelled": "CANCELLED",
      },
      ReturnValues: "ALL_NEW",
    }));
    return result.Attributes as ShelterNeed;
  } catch (error) {
    if (error instanceof Error && error.name === "ConditionalCheckFailedException") throw conflict("The shelter need changed concurrently. Refresh and retry.");
    throw error;
  }
}
