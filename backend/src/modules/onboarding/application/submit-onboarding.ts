import { randomUUID } from "node:crypto";
import { GetCommand, QueryCommand, TransactWriteCommand, type QueryCommandInput, type TransactWriteCommandInput } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { ApiError, badRequest, conflict } from "../../../shared/http/errors.js";
import { createPage, decodePageToken, type Page, type PageOptions } from "../../../shared/http/pagination.js";
import type { UserRole, UserProfile } from "../../users/application/user-profile.js";

import { addressValue, locationValue, text } from "../../../shared/location.js";

export async function submitOnboarding(userId: string, email: string, input: Record<string, unknown>): Promise<UserProfile> {
  if (["accountStatus", "onboardingStatus", "organizationId", "reviewedBy", "userId"].some(key => key in input)) {
    throw badRequest("Account and organization identifiers and approval status are assigned by the server.");
  }
  const role = input.role;
  if (role !== "VOLUNTEER" && role !== "SHELTER_MANAGER" && role !== "COLLECTION_MANAGER") {
    throw badRequest("Choose Volunteer, Shelter or Collection Point as your account type.");
  }
  const displayName = text(input.displayName, "displayName", 80);
  const phone = typeof input.phone === "string" && input.phone.trim() ? input.phone.trim() : undefined;
  if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) throw badRequest("Phone number must use international format.");
  const regionId = text(input.regionId, "regionId", 60).toUpperCase().replace(/\s+/g, "-");
  const now = new Date().toISOString();
  const profile: UserProfile = {
    userId, email, displayName, ...(phone ? { phone } : {}), role: role as UserRole,
    accountStatus: "PENDING_REVIEW",
    onboardingStatus: "PENDING_REVIEW",
    onboardingStatusPk: "PENDING_REVIEW",
    onboardingStatusSk: `${now}#${userId}`,
    ...(role === "VOLUNTEER" ? { serviceRegionId: regionId } : {}),
    createdAt: now, updatedAt: now,
  };
  const existing = await db.send(new GetCommand({ ConsistentRead: true, TableName: tableName("users"), Key: { userId } }));
  if (existing.Item) throw conflict("Your profile has already been created.");

  const transactItems: NonNullable<TransactWriteCommandInput["TransactItems"]> = [];
  if (role === "VOLUNTEER") {
    transactItems.push({ Put: {
      TableName: tableName("users"), Item: profile,
      ConditionExpression: "attribute_not_exists(userId)",
    } });
  } else {
    const organizationId = randomUUID();
    profile.organizationId = organizationId; profile.orgRolePk = organizationId;
    profile.roleUserSk = `${role}#${userId}`;
    const organizationName = text(input.organizationName, "organizationName", 120);
    const address = addressValue(input.address); const location = locationValue(input.location);
    if (role === "SHELTER_MANAGER") {
      transactItems.push({ Put: {
        TableName: tableName("shelters"),
        Item: {
          shelterId: organizationId, name: organizationName, contactUserId: userId,
          address, regionId, location, status: "VERIFICATION_PENDING",
          statusShelterSk: `VERIFICATION_PENDING#${organizationId}`, createdAt: now, updatedAt: now,
        },
        ConditionExpression: "attribute_not_exists(shelterId)",
      } });
    } else {
      transactItems.push({ Put: {
        TableName: tableName("collection-points"),
        Item: {
          collectionPointId: organizationId, name: organizationName, address, regionId,
          location, managerId: userId, status: "INACTIVE",
          statusPointSk: `INACTIVE#${organizationId}`, createdAt: now, updatedAt: now,
        },
        ConditionExpression: "attribute_not_exists(collectionPointId)",
      } });
    }
    transactItems.push({ Put: {
      TableName: tableName("users"), Item: profile,
      ConditionExpression: "attribute_not_exists(userId)",
    } });
  }
  try {
    await db.send(new TransactWriteCommand({ TransactItems: transactItems }));
  } catch (error) {
    if (error instanceof Error && error.name === "TransactionCanceledException") {
      throw conflict("Your profile or organization was created by another request. Refresh and sign in again.");
    }
    throw error;
  }
  return profile;
}

export async function listPendingOnboarding(options: PageOptions): Promise<Page<Record<string, unknown>>> {
  const scope = "onboarding:pending";
  const result = await db.send(new QueryCommand({
    TableName: tableName("users"),
    IndexName: "byOnboardingStatus",
    KeyConditionExpression: "onboardingStatusPk = :status",
    ExpressionAttributeValues: { ":status": "PENDING_REVIEW" },
    Limit: options.limit,
    ExclusiveStartKey: decodePageToken(options.nextToken, scope) as QueryCommandInput["ExclusiveStartKey"],
  }));
  const applications = (result.Items ?? []).filter((item) =>
    item.role === "VOLUNTEER" || item.role === "SHELTER_MANAGER" || item.role === "COLLECTION_MANAGER"
  ).map((item) => ({
    userId: item.userId, email: item.email, displayName: item.displayName,
    phone: item.phone, role: item.role, organizationId: item.organizationId,
    serviceRegionId: item.serviceRegionId,
    onboardingStatus: item.onboardingStatus, createdAt: item.createdAt,
  }));
  return createPage(applications, result.LastEvaluatedKey, scope);
}

export async function reviewOnboarding(
  adminUserId: string, targetUserId: string, decision: "APPROVED" | "REJECTED",
): Promise<{ userId: string; onboardingStatus: string; accountStatus: string }> {
  if (adminUserId === targetUserId) throw new ApiError(403, "SELF_APPROVAL_NOT_ALLOWED", "Administrators cannot approve their own account.");
  const result = await db.send(new GetCommand({ ConsistentRead: true, TableName: tableName("users"), Key: { userId: targetUserId } }));
  const profile = result.Item as UserProfile | undefined;
  const reviewableRole = profile?.role === "VOLUNTEER" ||
    profile?.role === "SHELTER_MANAGER" || profile?.role === "COLLECTION_MANAGER";
  if (!profile || !reviewableRole || profile.accountStatus !== "PENDING_REVIEW" || profile.onboardingStatus !== "PENDING_REVIEW" ||
      (profile.role !== "VOLUNTEER" && !profile.organizationId)) {
    throw new ApiError(404, "ONBOARDING_NOT_FOUND", "A pending application was not found.");
  }

  const approved = decision === "APPROVED";
  const now = new Date().toISOString();
  const transactItems: NonNullable<TransactWriteCommandInput["TransactItems"]> = [{
    ConditionCheck: {
      TableName: tableName("users"), Key: { userId: adminUserId },
      ConditionExpression: "#role = :admin AND accountStatus = :active AND onboardingStatus = :approved",
      ExpressionAttributeNames: { "#role": "role" },
      ExpressionAttributeValues: { ":admin": "ADMIN", ":active": "ACTIVE", ":approved": "APPROVED" },
    },
  }, {
    Update: {
      TableName: tableName("users"), Key: { userId: targetUserId },
      ExpressionAttributeNames: { "#role": "role" },
      UpdateExpression: "SET accountStatus = :accountStatus, onboardingStatus = :onboardingStatus, onboardingStatusPk = :onboardingStatusPk, onboardingStatusSk = :onboardingStatusSk, updatedAt = :updatedAt, reviewedAt = :updatedAt, reviewedBy = :reviewer",
      ExpressionAttributeValues: {
        ":accountStatus": approved ? "ACTIVE" : "DISABLED",
        ":onboardingStatus": decision, ":onboardingStatusPk": decision,
        ":onboardingStatusSk": `${now}#${targetUserId}`,
        ":updatedAt": now, ":pending": "PENDING_REVIEW",
        ":reviewer": adminUserId, ":role": profile.role,
        ...(profile.role === "VOLUNTEER" ? {} : { ":org": profile.organizationId }),
      },
      ConditionExpression: "#role = :role AND onboardingStatus = :pending AND accountStatus = :pending" +
        (profile.role === "VOLUNTEER" ? "" : " AND organizationId = :org"),
    },
  }];

  if (profile.role !== "VOLUNTEER") {
    const entityTable = profile.role === "SHELTER_MANAGER" ? "shelters" : "collection-points";
    const entityKey = profile.role === "SHELTER_MANAGER" ? "shelterId" : "collectionPointId";
    const status = approved ? "ACTIVE" : "INACTIVE";
    const statusSortKey = `${status}#${profile.organizationId}`;
    transactItems.push({ Update: {
      TableName: tableName(entityTable), Key: { [entityKey]: profile.organizationId },
      UpdateExpression: "SET #status = :status, #statusSk = :statusSk, updatedAt = :updatedAt",
      ExpressionAttributeNames: {
        "#owner": profile.role === "SHELTER_MANAGER" ? "contactUserId" : "managerId", "#status": "status",
        "#statusSk": profile.role === "SHELTER_MANAGER" ? "statusShelterSk" : "statusPointSk",
      },
      ExpressionAttributeValues: {
        ":status": status, ":statusSk": statusSortKey, ":updatedAt": now,
        ":owner": targetUserId, ":expectedStatus": profile.role === "SHELTER_MANAGER" ? "VERIFICATION_PENDING" : "INACTIVE",
      },
      ConditionExpression: "#owner = :owner AND #status = :expectedStatus",
    } });
  }

  try {
    await db.send(new TransactWriteCommand({ TransactItems: transactItems }));
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === "TransactionCanceledException" || name === "ConditionalCheckFailedException") {
      throw conflict("This application was reviewed concurrently. Refresh the onboarding queue.");
    }
    throw error;
  }
  return { userId: targetUserId, onboardingStatus: decision, accountStatus: approved ? "ACTIVE" : "DISABLED" };
}
