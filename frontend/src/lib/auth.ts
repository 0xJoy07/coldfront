const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const ID_TOKEN_KEY = "blanket-run.id-token";
const ACCESS_TOKEN_KEY = "blanket-run.access-token";
const REFRESH_TOKEN_KEY = "blanket-run.refresh-token";

type ApiEnvelope<T> = { data: T; error?: { code: string; message: string } };
export type UserRole = "VOLUNTEER" | "SHELTER_MANAGER" | "COLLECTION_MANAGER" | "ADMIN" | "DONOR";
export type UserProfile = {
  userId: string; email: string; displayName: string; phone?: string; role: UserRole;
  organizationId?: string; accountStatus: "ACTIVE" | "PENDING_REVIEW" | "DISABLED";
  onboardingStatus: "NOT_STARTED" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  serviceRegionId?: string; createdAt: string; updatedAt: string;
};
export type IdentityResponse = {
  identity: { userId: string; username?: string; email?: string };
  profile: UserProfile | null;
};
type Tokens = { idToken: string; accessToken: string; refreshToken?: string; expiresIn?: number };

function saveTokens(tokens: Tokens) {
  sessionStorage.setItem(ID_TOKEN_KEY, tokens.idToken);
  sessionStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
  if (tokens.refreshToken) sessionStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
}
function clearTokens() {
  sessionStorage.removeItem(ID_TOKEN_KEY);
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_TOKEN_KEY);
}
export function hasSession() {
  return Boolean(sessionStorage.getItem(ID_TOKEN_KEY));
}

async function rawRequest<T>(path: string, init: RequestInit, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  const payload = await response.json().catch(() => ({})) as ApiEnvelope<T>;
  if (!response.ok) throw new Error(payload.error?.message || `Request failed (${response.status}).`);
  return payload.data;
}
async function request<T>(path: string, init: RequestInit = {}, authenticated = true): Promise<T> {
  const token = authenticated ? sessionStorage.getItem(ID_TOKEN_KEY) ?? undefined : undefined;
  try {
    return await rawRequest<T>(path, init, token);
  } catch (error) {
    if (!(error instanceof Error) || !authenticated || !token || !error.message) throw error;
    const refreshToken = sessionStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) throw error;
    try {
      const refreshed = await rawRequest<Tokens>("/v1/auth/refresh", {
        method: "POST", body: JSON.stringify({ refreshToken }),
      });
      saveTokens({ ...refreshed, refreshToken });
      return await rawRequest<T>(path, init, refreshed.idToken);
    } catch {
      clearTokens();
      throw error;
    }
  }
}
export async function registerAccount(input: { email: string; password: string; displayName: string; phone?: string }) {
  return request<{ userSub: string; userConfirmed: boolean; delivery?: unknown }>(
    "/v1/auth/register", { method: "POST", body: JSON.stringify(input) }, false,
  );
}
export async function confirmAccount(email: string, code: string) {
  return request<{ confirmed: boolean }>("/v1/auth/confirm", {
    method: "POST", body: JSON.stringify({ email, code }),
  }, false);
}
export async function resendConfirmation(email: string) {
  return request<{ sent: boolean }>("/v1/auth/resend-code", {
    method: "POST", body: JSON.stringify({ email }),
  }, false);
}
export async function login(email: string, password: string) {
  const tokens = await request<Tokens>("/v1/auth/login", {
    method: "POST", body: JSON.stringify({ email, password }),
  }, false);
  saveTokens(tokens);
  return tokens;
}
export async function getMe() {
  return request<IdentityResponse>("/v1/me");
}
export async function submitOnboarding(input: Record<string, unknown>) {
  return request<UserProfile>("/v1/onboarding", { method: "POST", body: JSON.stringify(input) });
}
export async function updateMyProfile(input: { displayName?: string; phone?: string }) {
  return request<UserProfile>("/v1/me", { method: "PATCH", body: JSON.stringify(input) });
}
export async function logout() {
  const accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY);
  try {
    if (accessToken) await request<{ signedOut: boolean }>("/v1/auth/logout", { method: "POST" });
  } finally {
    clearTokens();
  }
}
