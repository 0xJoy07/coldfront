import { requireActiveProfile } from "../../modules/users/application/user-profile.js";
import { jsonBody, resourceId, validateId } from "../../shared/http/validation.js";
import type { HttpApiEvent } from "../../shared/http/types.js";
import { parsePageOptions } from "../../shared/http/pagination.js";
import {
  completePasswordReset, confirmRegistration, login, refreshSession, registerAccount,
  resendConfirmation, startPasswordReset,
} from "../../modules/identity/application/authentication.js";
import { createCollectionPoint, listCollectionPoints } from "../../modules/collection-points/application/collection-points.js";
import { createShelter, listShelters } from "../../modules/shelters/application/shelters.js";
import { createInventoryBundle, getOwnedInventoryBundle, listInventoryBundles } from "../../modules/inventory/application/inventory.js";
import { createShelterNeed, getOwnedShelterNeed, listShelterNeeds, updateShelterNeed } from "../../modules/shelter-needs/application/shelter-needs.js";

type Route = (event: HttpApiEvent, id: string) => Promise<unknown>;
type Action = (input: Record<string, unknown>) => Promise<unknown>;

const post = (fields: string, action: Action): Route => event => action(jsonBody(event, fields));
const manager = (
  role: "SHELTER_MANAGER" | "COLLECTION_MANAGER",
  run: (userId: string, event: HttpApiEvent, id: string) => Promise<unknown>,
): Route => async (event, id) => run((await requireActiveProfile(event, role)).userId, event, id);

const organization = "name address location regionId";
const routes: Record<string, Route> = {
  "POST /v1/auth/register": post("email password displayName phone", registerAccount),
  "POST /v1/auth/confirm": post("email code", confirmRegistration),
  "POST /v1/auth/resend-code": post("email", resendConfirmation),
  "POST /v1/auth/login": post("email password username code session challenge", login),
  "POST /v1/auth/refresh": post("refreshToken", refreshSession),
  "POST /v1/auth/forgot-password": post("email", startPasswordReset),
  "POST /v1/auth/reset-password": post("email code newPassword", completePasswordReset),
  "GET /v1/collection-points": manager("COLLECTION_MANAGER", (user, e) =>
    listCollectionPoints(user, parsePageOptions(e.queryStringParameters))),
  "POST /v1/collection-points": manager("COLLECTION_MANAGER", (user, e) =>
    createCollectionPoint(user, jsonBody(e, organization))),
  "GET /v1/inventory": manager("COLLECTION_MANAGER", (user, e) =>
    listInventoryBundles(user, queryValue(e, "collectionPointId"), parsePageOptions(e.queryStringParameters))),
  "POST /v1/inventory": manager("COLLECTION_MANAGER", (user, e) =>
    createInventoryBundle(user, jsonBody(e, "collectionPointId category condition quantity"))),
  "GET /v1/shelters": manager("SHELTER_MANAGER", (user, e) =>
    listShelters(user, parsePageOptions(e.queryStringParameters))),
  "POST /v1/shelters": manager("SHELTER_MANAGER", (user, e) => createShelter(user, jsonBody(e, organization))),
  "GET /v1/shelters/needs": manager("SHELTER_MANAGER", (user, e) =>
    listShelterNeeds(user, queryValue(e, "shelterId"), parsePageOptions(e.queryStringParameters))),
  "POST /v1/shelters/needs": manager("SHELTER_MANAGER", (user, e) =>
    createShelterNeed(user, jsonBody(e, "shelterId category priority requestedQty neededBy"))),
};

const byId: Record<string, Route> = {
  "GET /v1/inventory": manager("COLLECTION_MANAGER", (user, _, id) => getOwnedInventoryBundle(user, resourceId(id))),
  "GET /v1/shelters/needs": manager("SHELTER_MANAGER", (user, _, id) => getOwnedShelterNeed(user, resourceId(id))),
  "PATCH /v1/shelters/needs": manager("SHELTER_MANAGER", (user, e, id) =>
    updateShelterNeed(user, resourceId(id), jsonBody(e, "version requestedQty priority neededBy"))),
};

export function routeFor(method: string, path: string) {
  const key = method + " " + path;
  const split = key.lastIndexOf("/");
  const id = key.slice(split + 1);
  const run = routes[key] ?? (id ? byId[key.slice(0, split)] : undefined);
  if (!run) return;
  const created = method === "POST" && (!path.startsWith("/v1/auth/") || path === "/v1/auth/register");
  return { status: created ? 201 : 200, execute: (event: HttpApiEvent) => run(event, id) };
}

export function queryValue(event: HttpApiEvent, name: string): string | undefined {
  const value = event.queryStringParameters?.[name];
  if (!value?.trim()) return undefined;
  return name.endsWith("Id") ? validateId(value.trim()) : value.trim();
}
