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
