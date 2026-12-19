import { unauthorized } from "./errors.js";
import type { AuthenticatedUser, HttpApiEvent } from "./types.js";

/** API Gateway validates JWT signature, issuer and audience before Lambda runs. */
export function requireAuth(event: HttpApiEvent): AuthenticatedUser {
  const claims = event.requestContext.authorizer?.jwt?.claims;
  const userId = claims?.sub;
  if (!claims || !userId) throw unauthorized();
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
