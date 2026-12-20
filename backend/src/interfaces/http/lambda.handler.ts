import { randomUUID } from "node:crypto";
import { errorResponse, listResponse, response } from "../../shared/http/response.js";
import { queryValue, routeFor } from "./routes.js";
import { methodNotAllowed, badRequest, notFound } from "../../shared/http/errors.js";
import { bearerToken, requireAuth, requireRecentSignIn } from "../../shared/http/auth.js";
import { jsonBody, resourceId } from "../../shared/http/validation.js";
import type { HttpApiEvent, HttpApiResponse } from "../../shared/http/types.js";
import { signOut } from "../../modules/identity/application/authentication.js";
import { getProfile, requireActiveProfile, updateProfile } from "../../modules/users/application/user-profile.js";
import { listPendingOnboarding, reviewOnboarding, submitOnboarding } from "../../modules/onboarding/application/submit-onboarding.js";
import { findMatches, type ItemCategory } from "../../modules/matching/application/find-matches.js";
import { cancelClaim, confirmDelivery, confirmPickup, createClaim, listVolunteerClaims } from "../../modules/claims/application/claims.js";
import { parsePageOptions } from "../../shared/http/pagination.js";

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

async function dispatch(event: HttpApiEvent): Promise<HttpApiResponse> {
  const requestId = event.requestContext.requestId ?? randomUUID();
  const method = event.requestContext.http.method.toUpperCase();
  const rawPath = event.rawPath ?? event.requestContext.http.path;
  const stage = event.requestContext.stage;
  const stagePrefix = stage && stage !== "$default" ? `/${stage}` : undefined;
  const path = stagePrefix && (rawPath === stagePrefix || rawPath.startsWith(`${stagePrefix}/`))
    ? rawPath.slice(stagePrefix.length) || "/"
    : rawPath;
  const idempotencyKey = Object.entries(event.headers ?? {}).find(([key]) => key.toLowerCase() === "idempotency-key")?.[1];
  try {
    if (!["GET", "POST", "PATCH", "OPTIONS"].includes(method)) throw methodNotAllowed();
    if (method === "OPTIONS") return response(204, { data: null }, requestId);
    if (method === "GET" && path === "/health") {
      return response(200, { data: { status: "ok", service: "blanket-run-api", timestamp: new Date().toISOString() } }, requestId);
    }
    const route = routeFor(method, path);
    if (route) {
      const data = await route.execute(event);
      if (Array.isArray(data)) return listResponse(data, event, requestId);
      if (data && typeof data === "object" && Array.isArray((data as { items?: unknown }).items)) {
        const page = data as { items: unknown[]; nextToken?: string };
        return response(route.status, {
          data: page.items,
          ...(page.nextToken ? { nextToken: page.nextToken } : {}),
        }, requestId);
      }
      return response(route.status, { data }, requestId);
    }
    if (method === "POST" && path === "/v1/auth/logout") {
      requireAuth(event, "access");
      if (event.body) jsonBody(event, "");
      return response(200, { data: await signOut(bearerToken(event)) }, requestId);
    }
    if (method === "GET" && path === "/v1/me") {
      const identity = requireAuth(event); const profile = await getProfile(identity.userId);
      return response(200, { data: {
        identity: { userId: identity.userId, username: identity.username, email: identity.email },
        profile: profile ?? null,
      } }, requestId);
    }
    if (method === "PATCH" && path === "/v1/me") {
      const identity = requireAuth(event);
      return response(200, { data: await updateProfile(identity.userId, jsonBody(event, "displayName phone")) }, requestId);
    }
    if (method === "POST" && path === "/v1/onboarding") {
      const identity = requireAuth(event);
      if (!identity.email || identity.claims.email_verified !== "true") throw badRequest("Verify your email address before completing onboarding.");
      return response(201, { data: await submitOnboarding(identity.userId, identity.email, jsonBody(event, "role displayName phone regionId organizationName address location")) }, requestId);
    }
    if (method === "GET" && path === "/v1/admin/onboarding") {
      await requireActiveProfile(event, "ADMIN");
      const page = await listPendingOnboarding(parsePageOptions(event.queryStringParameters));
      return response(200, { data: page.items, nextToken: page.nextToken }, requestId);
    }
    const reviewMatch = path.match(/^\/v1\/admin\/onboarding\/([^/]+)$/);
    if (method === "PATCH" && reviewMatch) {
      const admin = await requireActiveProfile(event, "ADMIN");
      requireRecentSignIn(event);
      const body = jsonBody(event, "decision");
      if (body.decision !== "APPROVED" && body.decision !== "REJECTED") throw badRequest("decision must be APPROVED or REJECTED.");
      return response(200, { data: await reviewOnboarding(admin.userId, resourceId(reviewMatch[1]), body.decision) }, requestId);
    }
    if (method === "POST" && path === "/v1/claims") {
      const volunteer = await requireActiveProfile(event, "VOLUNTEER");
      const body = jsonBody(event, "bundleId needId");
      const result = await createClaim(volunteer.userId, volunteer.serviceRegionId ?? "", {
        bundleId: body.bundleId, needId: body.needId, idempotencyKey,
      });
      return response(result.replayed ? 200 : 201, { data: result.claim, replayed: result.replayed }, requestId);
    }
    if (method === "GET" && path === "/v1/claims") {
      const volunteer = await requireActiveProfile(event, "VOLUNTEER");
      const page = await listVolunteerClaims(volunteer.userId, parsePageOptions(event.queryStringParameters));
      return response(200, { data: page.items, nextToken: page.nextToken }, requestId);
    }
    const claimLifecycleMatch = path.match(/^\/v1\/claims\/([^/]+)\/(pickup|delivery|cancel)$/);
    if (method === "POST" && claimLifecycleMatch) {
      const volunteer = await requireActiveProfile(event, "VOLUNTEER");
      if (event.body) jsonBody(event, "");
      const claimId = resourceId(claimLifecycleMatch[1]);
      const action = claimLifecycleMatch[2];
      const result = action === "pickup"
        ? await confirmPickup(volunteer.userId, claimId, idempotencyKey)
        : action === "delivery"
          ? await confirmDelivery(volunteer.userId, claimId, idempotencyKey)
          : await cancelClaim(volunteer.userId, claimId, idempotencyKey);
      return response(200, { data: result.claim, replayed: result.replayed }, requestId);
    }
    if (method === "GET" && path === "/v1/matches") {
      const volunteer = await requireActiveProfile(event, "VOLUNTEER");
      if (!volunteer.serviceRegionId) throw badRequest("Your volunteer profile does not have a service region. Contact support to correct your onboarding profile.");
      const options = matchingOptions(event);
      const regionId = volunteer.serviceRegionId;
      const matches = await findMatches({ regionId, ...options });
      return response(200, { data: { regionId, ...options, count: matches.length, matches } }, requestId);
    }
    throw notFound("No API route matches this request.");
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function handler(event: HttpApiEvent): Promise<HttpApiResponse> {
  const start = performance.now();
  const result = await dispatch(event);
  const path = event.requestContext.http.path;
  const action = path.match(/\/v1\/claims\/[^/]+\/(pickup|delivery|cancel)$/)?.[1];
  const feature = path.match(/\/v1\/(auth|admin|claims|matches|inventory|shelters|onboarding|collection-points|me)(?:\/|$)/)?.[1];
  const status = result.statusCode;
  const entry = {
    event: "api_request", requestId: result.headers["x-request-id"], status,
    operation: action ?? feature ?? "other", durationMs: Math.round(performance.now() - start),
  };
  if (status >= 400) console.warn(entry);
  else console.info(entry);
  return result;
}
