import { ApiError, notFound } from "../../shared/http/errors.js";
import { requireAuth } from "../../shared/http/auth.js";
import type { HttpApiEvent, HttpApiResponse } from "../../shared/http/types.js";

const corsHeaders: Record<string, string> = {
  "access-control-allow-origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:5173",
  "access-control-allow-headers": "authorization,content-type,idempotency-key",
  "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "content-type": "application/json; charset=utf-8",
  vary: "origin",
};

function response(statusCode: number, payload: unknown, requestId?: string): HttpApiResponse {
  return {
    statusCode,
    headers: corsHeaders,
    body: JSON.stringify({
      ...((payload && typeof payload === "object") ? payload : { data: payload }),
      requestId,
    }),
  };
}

function errorResponse(error: unknown, requestId?: string): HttpApiResponse {
  if (error instanceof ApiError) {
    return response(error.statusCode, {
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    }, requestId);
  }

  if (
    error instanceof Error &&
    "statusCode" in error &&
    typeof error.statusCode === "number" &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return response(error.statusCode, {
      error: { code: error.code, message: error.message },
    }, requestId);
  }

  console.error("Unhandled API error", {
    requestId,
    error: error instanceof Error ? error.message : "Unknown error",
  });
  return response(500, {
    error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred." },
  }, requestId);
}

export async function handler(event: HttpApiEvent): Promise<HttpApiResponse> {
  const requestId = event.requestContext.requestId;
  const method = event.requestContext.http.method.toUpperCase();
  const path = event.rawPath ?? event.requestContext.http.path;

  try {
    if (method === "OPTIONS") return { statusCode: 204, headers: corsHeaders, body: "" };

    if (method === "GET" && path === "/health") {
      return response(200, {
        data: { status: "ok", service: "blanket-run-api", timestamp: new Date().toISOString() },
      }, requestId);
    }

    if (method === "GET" && path === "/v1/me") {
      const user = requireAuth(event);
      return response(200, {
        data: {
          userId: user.userId,
          username: user.username,
          email: user.email,
          roles: user.roles,
        },
      }, requestId);
    }

    throw notFound("No API route matches this request.");
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
