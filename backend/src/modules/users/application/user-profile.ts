import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { db, tableName } from "../../../infrastructure/persistence/dynamodb/client.js";
import { ApiError, badRequest, forbidden, notFound } from "../../../shared/http/errors.js";
import { requireAuth } from "../../../shared/http/auth.js";
import type { HttpApiEvent } from "../../../shared/http/types.js";

export type UserRole = "VOLUNTEER" | "SHELTER_MANAGER" | "COLLECTION_MANAGER" | "ADMIN" | "DONOR";
export type UserProfile = {
  userId: string; email: string; displayName: string; phone?: string; role: UserRole;
  organizationId?: string; orgRolePk?: string; roleUserSk?: string;
  accountStatus: "ACTIVE" | "PENDING_REVIEW" | "DISABLED";
  onboardingStatus: "NOT_STARTED" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  onboardingStatusPk?: string; onboardingStatusSk?: string;
  serviceRegionId?: string; createdAt: string; updatedAt: string;
};

function profileView({ reviewedBy, reviewedAt, ...profile }: Record<string, unknown>): UserProfile {
  return profile as UserProfile;
}

export async function getProfile(userId: string): Promise<UserProfile | undefined> {
  const result = await db.send(new GetCommand({ ConsistentRead: true, TableName: tableName("users"), Key: { userId } }));
  return result.Item && profileView(result.Item);
}
export async function requireActiveProfile(event: HttpApiEvent, role: UserRole): Promise<UserProfile> {
  const identity = requireAuth(event);
  const profile = await getProfile(identity.userId);
  if (!profile) throw notFound("Complete onboarding to create your user profile.");
  if (profile.accountStatus !== "ACTIVE") {
    throw forbidden(profile.accountStatus === "PENDING_REVIEW"
      ? "Your account is awaiting administrator approval." : "Your account is disabled.");
  }
  if (profile.onboardingStatus !== "APPROVED" || profile.role !== role) throw forbidden("Your account role cannot access this resource.");
  return profile;
}
export async function updateProfile(userId: string, input: Record<string, unknown>): Promise<UserProfile> {
  if (Object.keys(input).some(key => key !== "displayName" && key !== "phone")) {
    throw badRequest("Only displayName and phone can be updated.");
  }
  const updates: string[] = [];
  const removals: string[] = [];
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {
    ":updatedAt": new Date().toISOString(), ":disabled": "DISABLED",
  };
  if (input.displayName !== undefined) {
    if (typeof input.displayName !== "string" || input.displayName.trim().length < 1 || input.displayName.trim().length > 80) {
      throw badRequest("displayName must contain between 1 and 80 characters.");
    }
    names["#displayName"] = "displayName"; values[":displayName"] = input.displayName.trim();
    updates.push("#displayName = :displayName");
  }
  if (input.phone !== undefined) {
    if (typeof input.phone !== "string") {
      throw badRequest("phone must use international format, for example +919876543210.");
    }
    const phone = input.phone.trim();
    if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) {
      throw badRequest("phone must use international format, for example +919876543210.");
    }
    names["#phone"] = "phone";
    if (phone) {
      values[":phone"] = phone;
      updates.push("#phone = :phone");
    } else {
      removals.push("#phone");
    }
  }
  if (!updates.length && !removals.length) throw badRequest("Provide displayName or phone to update.");
  names["#updatedAt"] = "updatedAt"; updates.push("#updatedAt = :updatedAt");
  const result = await db.send(new UpdateCommand({
    TableName: tableName("users"), Key: { userId },
    UpdateExpression: `SET ${updates.join(", ")}${removals.length ? ` REMOVE ${removals.join(", ")}` : ""}`,
    ExpressionAttributeNames: names, ExpressionAttributeValues: values,
    ConditionExpression: "attribute_exists(userId) AND accountStatus <> :disabled",
    ReturnValues: "ALL_NEW",
  })).catch(error => {
    if (error.name === "ConditionalCheckFailedException") throw forbidden("Profile updates are unavailable.");
    throw error;
  });
  if (!result.Attributes) throw new ApiError(404, "PROFILE_NOT_FOUND", "User profile was not found.");
  return profileView(result.Attributes);
}
