import { badRequest } from "./errors.js";

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export type PageOptions = { limit: number; nextToken?: string };
export type Page<T> = { items: T[]; nextToken?: string };

export function parsePageOptions(
  query: Record<string, string | undefined> | null | undefined,
): PageOptions {
  const rawLimit = query?.limit;
  let limit = DEFAULT_PAGE_SIZE;
  if (rawLimit !== undefined) {
    if (!/^\d+$/.test(rawLimit)) throw badRequest(`limit must be an integer between 1 and ${MAX_PAGE_SIZE}.`);
    limit = Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) {
      throw badRequest(`limit must be an integer between 1 and ${MAX_PAGE_SIZE}.`);
    }
  }

  const rawToken = query?.nextToken?.trim();
  if (rawToken && rawToken.length > 4096) throw badRequest("nextToken is too long.");
  return { limit, nextToken: rawToken || undefined };
}

export function encodePageToken(scope: string, key: Record<string, string>): string {
  return Buffer.from(JSON.stringify({ version: 1, scope, key }), "utf8").toString("base64url");
}

export function decodePageToken(
  token: string | undefined,
  expectedScope: string,
): Record<string, string> | undefined {
  if (!token) return undefined;
  try {
    const value: unknown = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid token");
    const payload = value as Record<string, unknown>;
    const key = payload.key;
    if (payload.version !== 1 || payload.scope !== expectedScope || !key ||
        typeof key !== "object" || Array.isArray(key) ||
        Object.values(key).some((part) => typeof part !== "string")) {
      throw new Error("invalid token");
    }
    return key as Record<string, string>;
  } catch {
    throw badRequest("nextToken is invalid or does not belong to this query.");
  }
}

export function createPage<T>(
  items: T[],
  lastEvaluatedKey: Record<string, unknown> | undefined,
  scope: string,
): Page<T> {
  if (!lastEvaluatedKey) return { items };
  const key: Record<string, string> = {};
  for (const [name, value] of Object.entries(lastEvaluatedKey)) {
    if (typeof value !== "string") throw new Error("DynamoDB pagination key must contain only string attributes.");
    key[name] = value;
  }
  return { items, nextToken: encodePageToken(scope, key) };
}
