import { createChallenge, verifySolution } from "altcha-lib";

export function isHoneypotTripped(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export async function createAltchaChallenge(hmacSecret) {
  return createChallenge({
    hmacKey: hmacSecret,
    maxNumber: 100_000,
  });
}

export function normalizeAltchaPayload(payload) {
  if (Array.isArray(payload)) {
    return payload.find((value) => typeof value === "string" && value.trim()) ?? null;
  }

  return typeof payload === "string" && payload.trim() ? payload : null;
}

export async function verifyAltchaPayload(payload, hmacSecret) {
  const normalized = normalizeAltchaPayload(payload);
  if (!normalized) {
    return false;
  }

  try {
    return await verifySolution(normalized, hmacSecret);
  } catch {
    return false;
  }
}

export function normalizeTypeParam(type) {
  if (typeof type !== "string" || !type.trim()) {
    return null;
  }

  const normalized = type.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");

  if (!normalized || normalized.includes("..")) {
    return null;
  }

  return normalized;
}

export const VALID_CATEGORIES = new Set(["sfw", "nsfw", "furry"]);

export function normalizeCategory(category) {
  if (typeof category !== "string") {
    return null;
  }

  const normalized = category.trim().toLowerCase();
  return VALID_CATEGORIES.has(normalized) ? normalized : null;
}
