import crypto from "node:crypto";

export const ROOM_CODE_RE = /^[A-Z2-9]{6,12}$/;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function generateRoomCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function generateInviteToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function generateMemberToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

export function safeTokenEqual(a: string, b: string): boolean {
  if (!a || !b) {
    return false;
  }
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getRoomCookieName(code: string): string {
  return `videok_rm_${code.toLowerCase()}`;
}

export function parseCookieHeader(
  cookieHeader: string | null,
  name: string,
): string | null {
  if (!cookieHeader) {
    return null;
  }
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    const key = part.slice(0, eq).trim();
    if (key === name) {
      const value = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function isSecureRequest(request: Request): boolean {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export function buildRoomCookie(
  code: string,
  token: string,
  isSecure: boolean,
): string {
  const attrs = [
    `${getRoomCookieName(code)}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=86400",
  ];
  if (isSecure) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

export function buildClearRoomCookie(code: string, isSecure: boolean): string {
  const attrs = [
    `${getRoomCookieName(code)}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isSecure) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

export function sanitizeDisplayName(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") {
    return fallback;
  }
  const cleaned = raw.replace(/\s+/g, " ").trim().slice(0, 32);
  return cleaned || fallback;
}

export function sanitizeRoomName(raw: unknown): string {
  if (typeof raw !== "string") {
    return "Karaoke Room";
  }
  const cleaned = raw.replace(/\s+/g, " ").trim().slice(0, 60);
  return cleaned || "Karaoke Room";
}
