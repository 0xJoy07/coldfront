import { ApiError, badRequest } from "./errors.js";
import type { HttpApiEvent } from "./types.js";

export type BodyValidator<T> = (value: unknown) => T;

export function parseJsonBody<T>(event: HttpApiEvent, validator: BodyValidator<T>): T {
  if (!event.body) throw badRequest("A JSON request body is required.");

  const contentType = Object.entries(event.headers ?? {})
    .find(([key]) => key.toLowerCase() === "content-type")?.[1]
    ?.split(";")[0].trim().toLowerCase();

  if (contentType !== "application/json") {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json.");
  }

  const limit = 32 * 1024;
  if (Buffer.byteLength(event.body, event.isBase64Encoded ? "base64" : "utf8") > limit) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "JSON body exceeds 32 KiB.");
  }
  let value: unknown;
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body, "base64").toString("utf8")
      : event.body;
    value = JSON.parse(rawBody);
  } catch {
    throw badRequest("Request body must contain valid JSON.");
  }
  return validator(value);
}

export function objectBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw badRequest("Request body must be a JSON object.");
  }
  return value as Record<string, unknown>;
}

export function requiredString(
  object: Record<string, unknown>,
  field: string,
  options: { minLength?: number; maxLength?: number } = {},
): string {
  const value = object[field];
  const minLength = options.minLength ?? 1;
  const maxLength = options.maxLength ?? 200;
  if (
    typeof value !== "string" ||
    value.trim().length < minLength ||
    value.trim().length > maxLength
  ) {
    throw badRequest(`'${field}' must be a string between ${minLength} and ${maxLength} characters.`);
  }
  return value.trim();
}

const numericFields = new Set(["lat", "lng", "quantity", "requestedQty", "version"]);
const nestedFields = new Map([["address", "line1 line2 city state postalCode"], ["location", "lat lng"]]);

function checkFields(body: Record<string, unknown>, fields: string) {
  const allowed = new Set(fields.split(" ").filter(Boolean));
  for (const [key, value] of Object.entries(body)) {
    if (!allowed.has(key)) throw badRequest("Unexpected request field.");
    if (key === "neededBy" && value === null) continue;
    const nested = nestedFields.get(key);
    if (key.endsWith("Id") && key !== "regionId" && typeof value === "string") validateId(value);
    if (nested) checkFields(objectBody(value), nested);
    else if (numericFields.has(key) ? !Number.isFinite(value) : typeof value !== "string") {
      throw badRequest("Invalid type for " + key + ".");
    }
  }
}

export function jsonBody(event: HttpApiEvent, fields: string) {
  const body = parseJsonBody(event, objectBody);
  checkFields(body, fields);
  return body;
}

export function resourceId(raw: string) {
  let id: string;
  try { id = decodeURIComponent(raw); }
  catch { throw badRequest("Invalid resource identifier."); }
  return validateId(id);
}

export function validateId(id: string) {
  if (!/^[a-zA-Z0-9_:.@-]{1,128}$/.test(id) || id === "." || id === "..") {
    throw badRequest("Invalid resource identifier.");
  }
  return id;
}
