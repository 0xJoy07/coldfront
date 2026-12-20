import { ApiError, unauthorized } from "./errors.js";
import type { AuthenticatedUser, HttpApiEvent } from "./types.js";

/** API Gateway validates JWT signature, issuer and audience before Lambda runs. */
export function requireAuth(event: HttpApiEvent, use: "id" | "access" = "id"): AuthenticatedUser {
  const claims = event.requestContext.authorizer?.jwt?.claims;
  const userId = claims?.sub;
  if (!userId || claims?.token_use !== use || !(Number(claims.exp) > Date.now() / 1000)) throw unauthorized();
  return {
    userId,
    username: claims["cognito:username"],
    email: claims.email,
    claims,
  };
}

export function bearerToken(event: HttpApiEvent): string {
  const header = Object.entries(event.headers ?? {})
    .find(([key]) => key.toLowerCase() === "authorization")?.[1];
  const match = header?.match(/^Bearer\s+(.+)$/i);
  if (!match) throw unauthorized();
  return match[1];
}

export function requireRecentSignIn(event: HttpApiEvent) {
  const age = Math.floor(Date.now() / 1000) - Number(requireAuth(event).claims.auth_time);
  if (!Number.isInteger(age) || age < 0 || age > 15 * 60) {
    throw new ApiError(403, "REAUTH_REQUIRED", "Sign in again before reviewing an application.");
  }
}
