import { ApiError, badRequest, notFound } from "../../shared/http/errors.js";
import { bearerToken, requireAuth } from "../../shared/http/auth.js";
import { parseJsonBody, objectBody } from "../../shared/http/validation.js";
import type { HttpApiEvent, HttpApiResponse } from "../../shared/http/types.js";
import {
  completePasswordReset, confirmRegistration, login, refreshSession, registerAccount,
  resendConfirmation, signOut, startPasswordReset,
} from "../../modules/identity/application/authentication.js";
import { currentProfile, requireActiveProfile, updateProfile } from "../../modules/users/application/user-profile.js";
import { listPendingOnboarding, reviewOnboarding, submitOnboarding } from "../../modules/onboarding/application/submit-onboarding.js";
import { createCollectionPoint, listCollectionPoints } from "../../modules/collection-points/application/collection-points.js";
import { createShelter, listShelters } from "../../modules/shelters/application/shelters.js";
import { createInventoryBundle, getOwnedInventoryBundle, listInventoryBundles } from "../../modules/inventory/application/inventory.js";
import { createShelterNeed, getOwnedShelterNeed, listShelterNeeds, updateShelterNeed } from "../../modules/shelter-needs/application/shelter-needs.js";
import { findMatches, type ItemCategory } from "../../modules/matching/application/find-matches.js";
import { cancelClaim, confirmDelivery, confirmPickup, createClaim, listVolunteerClaims } from "../../modules/claims/application/claims.js";
import { parsePageOptions } from "../../shared/http/pagination.js";

const corsHeaders: Record<string, string> = {
  "access-control-allow-origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:5173",
  "access-control-allow-headers": "authorization,content-type,idempotency-key",
  "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "content-type": "application/json; charset=utf-8", vary: "origin",
};
function response(statusCode: number, payload: unknown, requestId?: string): HttpApiResponse {
  return { statusCode, headers: corsHeaders, body: JSON.stringify({
    ...((payload && typeof payload === "object") ? payload : { data: payload }), requestId,
  }) };
}
function errorResponse(error: unknown, requestId?: string): HttpApiResponse {
  if (error instanceof ApiError) return response(error.statusCode, {
    error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) },
  }, requestId);
  console.error("Unhandled API error", { requestId, error: error instanceof Error ? error.message : "Unknown error" });
  return response(500, { error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred." } }, requestId);
}
function jsonBody(event: HttpApiEvent) { return parseJsonBody(event, objectBody); }
function queryValue(event: HttpApiEvent, name: string): string | undefined {
  const value = event.queryStringParameters?.[name];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function matchingOptions(event: HttpApiEvent): { categories: ItemCategory[]; maxDistanceKm: number } {
  const categoryValue = queryValue(event, "category");
  const categories = categoryValue
    ? categoryValue.split(",").map((value) => value.trim().toUpperCase())
    : ["BLANKET", "JACKET"];
  if (categories.length === 0 || categories.some((value) => value !== "BLANKET" && value !== "JACKET") ||
      new Set(categories).size !== categories.length) {
    throw badRequest("category must be BLANKET, JACKET, or a comma-separated combination of both.");
  }

  const distanceValue = queryValue(event, "maxDistanceKm");
  const maxDistanceKm = distanceValue === undefined ? 50 : Number(distanceValue);
  if (!Number.isFinite(maxDistanceKm) || maxDistanceKm < 0 || maxDistanceKm > 500) {
    throw badRequest("maxDistanceKm must be a number between 0 and 500.");
  }
  return { categories: categories as ItemCategory[], maxDistanceKm };
}

export async function handler(event: HttpApiEvent): Promise<HttpApiResponse> {
  const requestId = event.requestContext.requestId;
  const method = event.requestContext.http.method.toUpperCase();
  const rawPath = event.rawPath ?? event.requestContext.http.path;
  const stage = event.requestContext.stage;
  const stagePrefix = stage && stage !== "$default" ? `/${stage}` : undefined;
  const path = stagePrefix && (rawPath === stagePrefix || rawPath.startsWith(`${stagePrefix}/`))
    ? rawPath.slice(stagePrefix.length) || "/"
    : rawPath;
  try {
    if (method === "OPTIONS") return { statusCode: 204, headers: corsHeaders, body: "" };
    if (method === "GET" && path === "/health") {
      return response(200, { data: { status: "ok", service: "blanket-run-api", timestamp: new Date().toISOString() } }, requestId);
    }
    if (method === "POST" && path === "/v1/auth/register") return response(201, { data: await registerAccount(jsonBody(event)) }, requestId);
    if (method === "POST" && path === "/v1/auth/confirm") return response(200, { data: await confirmRegistration(jsonBody(event)) }, requestId);
    if (method === "POST" && path === "/v1/auth/resend-code") return response(200, { data: await resendConfirmation(jsonBody(event)) }, requestId);
    if (method === "POST" && path === "/v1/auth/login") return response(200, { data: await login(jsonBody(event)) }, requestId);
    if (method === "POST" && path === "/v1/auth/refresh") return response(200, { data: await refreshSession(jsonBody(event)) }, requestId);
    if (method === "POST" && path === "/v1/auth/forgot-password") return response(200, { data: await startPasswordReset(jsonBody(event)) }, requestId);
    if (method === "POST" && path === "/v1/auth/reset-password") return response(200, { data: await completePasswordReset(jsonBody(event)) }, requestId);
    if (method === "POST" && path === "/v1/auth/logout") {
      requireAuth(event); return response(200, { data: await signOut(bearerToken(event)) }, requestId);
    }
    if (method === "GET" && path === "/v1/me") {
      const identity = requireAuth(event); const profile = await currentProfile(event);
      return response(200, { data: {
        identity: { userId: identity.userId, username: identity.username, email: identity.email },
        profile: profile ?? null,
      } }, requestId);
    }
    if (method === "PATCH" && path === "/v1/me") {
      const identity = requireAuth(event);
      return response(200, { data: await updateProfile(identity.userId, jsonBody(event)) }, requestId);
    }
    if (method === "POST" && path === "/v1/onboarding") {
      const identity = requireAuth(event);
      if (!identity.email || identity.claims.email_verified !== "true") throw badRequest("Verify your email address before completing onboarding.");
      return response(201, { data: await submitOnboarding(identity.userId, identity.email, jsonBody(event)) }, requestId);
    }
    if (method === "GET" && path === "/v1/admin/onboarding") {
      await requireActiveProfile(event, ["ADMIN"]);
      const page = await listPendingOnboarding(parsePageOptions(event.queryStringParameters));
      return response(200, { data: page.items, nextToken: page.nextToken }, requestId);
    }
    const reviewMatch = path.match(/^\/v1\/admin\/onboarding\/([^/]+)$/);
    if (method === "PATCH" && reviewMatch) {
      const admin = await requireActiveProfile(event, ["ADMIN"]); const body = jsonBody(event);
      if (body.decision !== "APPROVED" && body.decision !== "REJECTED") throw badRequest("decision must be APPROVED or REJECTED.");
      return response(200, { data: await reviewOnboarding(admin.userId, decodeURIComponent(reviewMatch[1]), body.decision) }, requestId);
    }
    if (method === "POST" && path === "/v1/claims") {
      const volunteer = await requireActiveProfile(event, ["VOLUNTEER"]);
      const idempotencyKey = Object.entries(event.headers ?? {}).find(([key]) => key.toLowerCase() === "idempotency-key")?.[1];
      const body = jsonBody(event);
      const result = await createClaim(volunteer.userId, volunteer.serviceRegionId ?? "", {
        bundleId: body.bundleId, needId: body.needId, idempotencyKey,
      });
      return response(result.replayed ? 200 : 201, { data: result.claim, replayed: result.replayed }, requestId);
    }
    if (method === "GET" && path === "/v1/claims") {
      const volunteer = await requireActiveProfile(event, ["VOLUNTEER"]);
      const page = await listVolunteerClaims(volunteer.userId, parsePageOptions(event.queryStringParameters));
      return response(200, { data: page.items, nextToken: page.nextToken }, requestId);
    }
    const claimLifecycleMatch = path.match(/^\/v1\/claims\/([^/]+)\/(pickup|delivery|cancel)$/);
    if (method === "POST" && claimLifecycleMatch) {
      const volunteer = await requireActiveProfile(event, ["VOLUNTEER"]);
      const idempotencyKey = Object.entries(event.headers ?? {}).find(([key]) => key.toLowerCase() === "idempotency-key")?.[1];
      const claimId = decodeURIComponent(claimLifecycleMatch[1]);
      const action = claimLifecycleMatch[2];
      const result = action === "pickup"
        ? await confirmPickup(volunteer.userId, claimId, idempotencyKey)
        : action === "delivery"
          ? await confirmDelivery(volunteer.userId, claimId, idempotencyKey)
          : await cancelClaim(volunteer.userId, claimId, idempotencyKey);
      return response(200, { data: result.claim, replayed: result.replayed }, requestId);
    }
    if (method === "GET" && path === "/v1/matches") {
      const volunteer = await requireActiveProfile(event, ["VOLUNTEER"]);
      if (!volunteer.serviceRegionId) throw badRequest("Your volunteer profile does not have a service region. Contact support to correct your onboarding profile.");
      const options = matchingOptions(event);
      const matches = await findMatches({
        regionId: volunteer.serviceRegionId,
        categories: options.categories,
        maxDistanceKm: options.maxDistanceKm,
      });
      return response(200, { data: {
        regionId: volunteer.serviceRegionId,
        categories: options.categories,
        maxDistanceKm: options.maxDistanceKm,
        count: matches.length,
        matches,
      } }, requestId);
    }
    if (method === "POST" && path === "/v1/collection-points") { const manager = await requireActiveProfile(event, ["COLLECTION_MANAGER"]); return response(201, { data: await createCollectionPoint(manager.userId, jsonBody(event)) }, requestId); }
    if (method === "GET" && path === "/v1/collection-points") { const manager = await requireActiveProfile(event, ["COLLECTION_MANAGER"]); const page = await listCollectionPoints(manager.userId, parsePageOptions(event.queryStringParameters)); return response(200, { data: page.items, nextToken: page.nextToken }, requestId); }
    if (method === "POST" && path === "/v1/shelters") { const manager = await requireActiveProfile(event, ["SHELTER_MANAGER"]); return response(201, { data: await createShelter(manager.userId, jsonBody(event)) }, requestId); }
    if (method === "GET" && path === "/v1/shelters") { const manager = await requireActiveProfile(event, ["SHELTER_MANAGER"]); const page = await listShelters(manager.userId, parsePageOptions(event.queryStringParameters)); return response(200, { data: page.items, nextToken: page.nextToken }, requestId); }
    if (method === "POST" && path === "/v1/inventory") { const manager = await requireActiveProfile(event, ["COLLECTION_MANAGER"]); return response(201, { data: await createInventoryBundle(manager.userId, jsonBody(event)) }, requestId); }
    if (method === "GET" && path === "/v1/inventory") { const manager = await requireActiveProfile(event, ["COLLECTION_MANAGER"]); const page = await listInventoryBundles(manager.userId, queryValue(event, "collectionPointId"), parsePageOptions(event.queryStringParameters)); return response(200, { data: page.items, nextToken: page.nextToken }, requestId); }
    const inventoryMatch = path.match(/^\/v1\/inventory\/([^/]+)$/);
    if (method === "GET" && inventoryMatch) { const manager = await requireActiveProfile(event, ["COLLECTION_MANAGER"]); return response(200, { data: await getOwnedInventoryBundle(manager.userId, decodeURIComponent(inventoryMatch[1])) }, requestId); }
    if (method === "POST" && path === "/v1/shelters/needs") { const manager = await requireActiveProfile(event, ["SHELTER_MANAGER"]); return response(201, { data: await createShelterNeed(manager.userId, jsonBody(event)) }, requestId); }
    if (method === "GET" && path === "/v1/shelters/needs") { const manager = await requireActiveProfile(event, ["SHELTER_MANAGER"]); const page = await listShelterNeeds(manager.userId, queryValue(event, "shelterId"), parsePageOptions(event.queryStringParameters)); return response(200, { data: page.items, nextToken: page.nextToken }, requestId); }
    const needMatch = path.match(/^\/v1\/shelters\/needs\/([^/]+)$/);
    if (method === "GET" && needMatch) { const manager = await requireActiveProfile(event, ["SHELTER_MANAGER"]); return response(200, { data: await getOwnedShelterNeed(manager.userId, decodeURIComponent(needMatch[1])) }, requestId); }
    if (method === "PATCH" && needMatch) { const manager = await requireActiveProfile(event, ["SHELTER_MANAGER"]); return response(200, { data: await updateShelterNeed(manager.userId, decodeURIComponent(needMatch[1]), jsonBody(event)) }, requestId); }
    throw notFound("No API route matches this request.");
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
