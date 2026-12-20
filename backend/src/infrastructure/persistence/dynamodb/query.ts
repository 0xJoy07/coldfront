import { QueryCommand, type QueryCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "./client.js";

const indexes = {
  available: ["inventory-bundles", "regionCategoryStatus", "byRegionCategoryStatus"],
  demand: ["shelter-needs", "regionCategoryStatus", "byRegionCategoryStatus"],
  "byManager": ["collection-points", "managerId"],
  "byContactUser": ["shelters", "contactUserId"],
  "byCollectionPoint": ["inventory-bundles", "collectionPointId"],
  "byShelterAndStatus": ["shelter-needs", "shelterId"],
  "byVolunteer": ["claims", "volunteerId"],
  "byOnboardingStatus": ["users", "onboardingStatusPk"],
} as const;

export async function queryIndex<T>(index: keyof typeof indexes, keys: string[]) {
  const [table, field, name = index] = indexes[index];
  const items: T[] = [];
  const partitions = [...new Set(keys)];
  async function read(value: string) {
    let cursor: QueryCommandInput["ExclusiveStartKey"];
    do {
      const page = await db.send(new QueryCommand({
        TableName: tableName(table), IndexName: name, ExclusiveStartKey: cursor,
        KeyConditionExpression: "#key = :value", ExpressionAttributeNames: { "#key": field },
        ExpressionAttributeValues: { ":value": value },
      }));
      items.push(...(page.Items ?? []) as T[]);
      cursor = page.LastEvaluatedKey;
    } while (cursor);
  }
  for (let i = 0; i < partitions.length; i += 6) {
    await Promise.all(partitions.slice(i, i + 6).map(read));
  }
  return items;
}
