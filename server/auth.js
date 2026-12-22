import { createHmac, createPublicKey, timingSafeEqual, verify as verifySignature } from "node:crypto";

export class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const SESSION_COOKIE = "evdefteri_session";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const CLOCK_SKEW_SECONDS = 60;
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const MIN_KEY_REFRESH_MS = 60 * 1000;

let keyCache = { keys: new Map(), expiresAt: 0, fetchedAt: 0 };

export function resetGoogleKeyCache() {
  keyCache = { keys: new Map(), expiresAt: 0, fetchedAt: 0 };
}

export function authConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const sessionSecret = process.env.SESSION_SECRET ?? "";
  const allowedEmails = new Set(
    (process.env.ALLOWED_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
  if (!clientId || sessionSecret.length < 32 || allowedEmails.size === 0) {
    throw new AuthError(503, "Google girişi yapılandırılmamış. GOOGLE_CLIENT_ID, ALLOWED_EMAILS ve en az 32 karakterlik SESSION_SECRET gerekli.");
  }
  return { clientId, sessionSecret, allowedEmails };
}

function decodeJsonSegment(segment) {
  try {
    const value = JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
    if (typeof value !== "object" || value === null) throw new Error("not an object");
    return value;
  } catch {
    throw new AuthError(401, "Google oturumu doğrulanamadı.");
  }
}

async function googleKey(kid) {
  const now = Date.now();
  const stale = now >= keyCache.expiresAt;
  const unknownKid = !keyCache.keys.has(kid) && now - keyCache.fetchedAt >= MIN_KEY_REFRESH_MS;
  if (stale || unknownKid) {
    let response;
    try {
      response = await fetch(GOOGLE_JWKS_URL);
    } catch {
      throw new AuthError(502, "Google anahtarlarına ulaşılamadı.");
    }
    if (!response.ok) throw new AuthError(502, "Google anahtarlarına ulaşılamadı.");
    const body = await response.json();
    const keys = new Map();
    for (const jwk of Array.isArray(body?.keys) ? body.keys : []) {
      if (typeof jwk?.kid === "string" && jwk.kty === "RSA") keys.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
    }
    const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1] ?? 3600);
    keyCache = { keys, fetchedAt: now, expiresAt: now + Math.min(maxAge, 24 * 3600) * 1000 };
  }
  const key = keyCache.keys.get(kid);
  if (!key) throw new AuthError(401, "Google oturumu doğrulanamadı.");
  return key;
}

function profileFromClaims(claims) {
  const email = claims.email.toLowerCase();
  const name = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim().slice(0, 80) : email;
  const picture = typeof claims.picture === "string" && claims.picture.startsWith("https://") && claims.picture.length <= 500
    ? claims.picture
    : null;
  return { email, name, picture };
}

export async function verifyGoogleCredential(credential, config, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof credential !== "string" || credential.length > 4096) throw new AuthError(400, "Google kimlik bilgisi eksik.");
  const parts = credential.split(".");
  if (parts.length !== 3) throw new AuthError(401, "Google oturumu doğrulanamadı.");
  const [encodedHeader, encodedPayload, encodedSignature] = parts;

  const header = decodeJsonSegment(encodedHeader);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new AuthError(401, "Google oturumu doğrulanamadı.");
  const key = await googleKey(header.kid);
  const signatureValid = verifySignature(
    "RSA-SHA256",
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    key,
    Buffer.from(encodedSignature, "base64url"),
  );
  if (!signatureValid) throw new AuthError(401, "Google oturumu doğrulanamadı.");

  const claims = decodeJsonSegment(encodedPayload);
  const audienceValid = Array.isArray(claims.aud) ? claims.aud.includes(config.clientId) : claims.aud === config.clientId;
  if (!GOOGLE_ISSUERS.has(claims.iss) || !audienceValid) throw new AuthError(401, "Google oturumu doğrulanamadı.");
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_SECONDS < nowSeconds) {
    throw new AuthError(401, "Google oturumunun süresi dolmuş. Lütfen tekrar deneyin.");
  }
  if (typeof claims.iat === "number" && claims.iat - CLOCK_SKEW_SECONDS > nowSeconds) {
    throw new AuthError(401, "Google oturumu doğrulanamadı.");
  }
  if (typeof claims.email !== "string" || (claims.email_verified !== true && claims.email_verified !== "true")) {
    throw new AuthError(403, "Google hesabının e-posta adresi doğrulanmamış.");
  }
  if (!config.allowedEmails.has(claims.email.toLowerCase())) {
    throw new AuthError(403, "Bu Google hesabının Ev Defteri'ne erişim izni yok.");
  }
  return profileFromClaims(claims);
}

function sign(value, secret) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

export function createSessionToken(user, config, nowSeconds = Math.floor(Date.now() / 1000)) {
  const payload = Buffer.from(JSON.stringify({ ...user, exp: nowSeconds + SESSION_TTL_SECONDS })).toString("base64url");
  return `${payload}.${sign(payload, config.sessionSecret)}`;
}

export function readSessionToken(token, config, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string") return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, config.sessionSecret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  let session;
  try {
    session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof session?.email !== "string" || typeof session.exp !== "number" || session.exp < nowSeconds) return null;
  if (!config.allowedEmails.has(session.email)) return null;
  return { email: session.email, name: session.name, picture: session.picture ?? null };
}

function cookieValue(request, name) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return undefined;
}

export function currentUser(request) {
  const config = authConfig();
  return readSessionToken(cookieValue(request, SESSION_COOKIE), config);
}

export function requireUser(request) {
  const user = currentUser(request);
  if (!user) throw new AuthError(401, "Giriş yapmanız gerekiyor.");
  return user;
}

function isSecure(request) {
  return new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
}

export function sessionCookie(request, token) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${isSecure(request) ? "; Secure" : ""}`;
}

export function clearedSessionCookie(request) {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecure(request) ? "; Secure" : ""}`;
}
