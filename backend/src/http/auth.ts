import { forbidden, unauthorized } from "./errors.js";
import type { AuthenticatedUser, HttpApiEvent } from "./types.js";

/** API Gateway validates JWT signature, issuer, expiry and audience before Lambda runs. */
export function requireAuth(event: HttpApiEvent): AuthenticatedUser {
  const claims = event.requestContext.authorizer?.jwt?.claims;
  const userId = claims?.sub;
  if (!claims || !userId) throw unauthorized();

  return {
    userId,
    username: claims["cognito:username"],
    email: claims.email,
    roles: extractRoles(claims),
    claims,
  };
}

export function requireRoles(
  user: AuthenticatedUser,
  allowedRoles: readonly string[],
): AuthenticatedUser {
  if (!allowedRoles.some((role) => user.roles.includes(role))) {
    throw forbidden("Your account role cannot access this resource.");
  }
  return user;
}

function extractRoles(claims: Record<string, string | undefined>): string[] {
  const roles = new Set<string>();
  const customRole = claims["custom:role"];
  if (customRole) roles.add(customRole.toUpperCase());

  const groups = claims["cognito:groups"];
  if (groups) {
    try {
      const parsed: unknown = JSON.parse(groups);
      if (Array.isArray(parsed)) {
        for (const group of parsed) {
          if (typeof group === "string") roles.add(group.toUpperCase());
        }
      } else {
        roles.add(groups.toUpperCase());
      }
    } catch {
      for (const group of groups.split(",")) {
        if (group.trim()) roles.add(group.trim().toUpperCase());
      }
    }
  }
  return [...roles];
}
