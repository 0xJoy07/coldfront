import { badRequest } from "./http/errors.js";

export type Address = { line1: string; line2?: string; city: string; state: string; postalCode: string };
export type Location = { lat: number; lng: number };
export function text(value: unknown, field: string, max = 120): string {
  if (typeof value !== "string" || value.trim().length < 1 || value.trim().length > max) {
    throw badRequest(`${field} is required and must be at most ${max} characters.`);
  }
  return value.trim();
}
export function addressValue(value: unknown): Address {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw badRequest("A complete organization address is required.");
  const address = value as Record<string, unknown>;
  return {
    line1: text(address.line1, "address.line1", 120),
    ...(typeof address.line2 === "string" && address.line2.trim() ? { line2: address.line2.trim().slice(0, 120) } : {}),
    city: text(address.city, "address.city", 80), state: text(address.state, "address.state", 80),
    postalCode: text(address.postalCode, "address.postalCode", 12),
  };
}
export function locationValue(value: unknown): Location {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw badRequest("A valid map location is required.");
  const location = value as Record<string, unknown>;
  const lat = location.lat; const lng = location.lng;
  if (typeof lat !== "number" || typeof lng !== "number" ||
      !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw badRequest("Location must contain valid latitude and longitude coordinates.");
  }
  return { lat, lng };
}
