import { ApiError, badRequest } from "./errors.js";
import type { HttpApiEvent, HttpApiResponse } from "./types.js";

type Envelope = { data: unknown; replayed?: boolean; total?: number; nextOffset?: number | null; nextToken?: string } | { error: { code: string; message: string; details?: unknown } };

const corsHeaders: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
  "access-control-allow-origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:5173",
  "access-control-expose-headers": "x-request-id",
  "access-control-allow-headers": "authorization,content-type,idempotency-key",
  "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
  "content-type": "application/json; charset=utf-8", vary: "origin",
};
export function response(statusCode: number, payload: Envelope, requestId: string): HttpApiResponse {
  return {
    statusCode, headers: { ...corsHeaders, "x-request-id": requestId },
    body: statusCode === 204 ? "" : JSON.stringify({ ...payload, requestId }),
  };
}

export function listResponse(items: unknown[], event: HttpApiEvent, requestId: string) {
  const { limit, offset = "0" } = event.queryStringParameters ?? {};
  if (limit === undefined) return response(200, { data: items }, requestId);
  if (!/^[1-9]\d?$|^100$/.test(limit) || !/^\d{1,9}$/.test(offset)) throw badRequest("Use limit 1–100 and a non-negative offset.");
  const end = Number(offset) + Number(limit);
  const page = { data: items.slice(Number(offset), end), total: items.length, nextOffset: end < items.length ? end : null };
  return response(200, page, requestId);
}

export function errorResponse(error: unknown, requestId: string): HttpApiResponse {
  if (error instanceof ApiError) return response(error.statusCode, {
    error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) },
  }, requestId);
  console.error("Unhandled API error", { requestId, type: error instanceof Error ? error.name : "UnknownError" });
  return response(500, { error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred." } }, requestId);
}
