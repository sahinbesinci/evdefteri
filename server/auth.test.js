import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { handleApiRequest } from "./api.js";
import { authConfig, createSessionToken, resetGoogleKeyCache, SESSION_COOKIE, verifyGoogleCredential } from "./auth.js";
import { testAuthEnv, withTestAuth } from "./auth-fixtures.js";

const googleKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otherKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
const kid = "test-google-key";

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function googleToken(overrides = {}, { privateKey = googleKey.privateKey, header = { alg: "RS256", kid } } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: "https://accounts.google.com",
    aud: testAuthEnv.GOOGLE_CLIENT_ID,
    exp: now + 600,
    iat: now,
    email: "ES@example.com",
    email_verified: true,
    name: "Eş",
    picture: "https://lh3.googleusercontent.com/test",
    ...overrides,
  };
  const unsigned = `${encode(header)}.${encode(claims)}`;
  return `${unsigned}.${sign("RSA-SHA256", Buffer.from(unsigned), privateKey).toString("base64url")}`;
}

async function withGoogleKeys(run) {
  const previousFetch = globalThis.fetch;
  const jwk = { ...googleKey.publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  globalThis.fetch = async (url) => {
    assert.equal(String(url), "https://www.googleapis.com/oauth2/v3/certs");
    return Response.json({ keys: [jwk] }, { headers: { "cache-control": "public, max-age=3600" } });
  };
  resetGoogleKeyCache();
  try {
    return await run();
  } finally {
    globalThis.fetch = previousFetch;
    resetGoogleKeyCache();
  }
}

test("data endpoints fail closed without auth config and reject missing, forged or revoked sessions", async () => {
  const response = await handleApiRequest(new Request("http://localhost/api/tasks"));
  assert.equal(response.status, 503);

  await withTestAuth(async (validCookie) => {
    const tasks = (cookie) => handleApiRequest(new Request("http://localhost/api/tasks", cookie ? { headers: { cookie } } : {}));
    assert.equal((await tasks()).status, 401);
    assert.equal((await tasks(`${validCookie}x`)).status, 401);

    const outsider = createSessionToken({ email: "baska@example.com", name: "Başka", picture: null }, authConfig());
    assert.equal((await tasks(`${SESSION_COOKIE}=${outsider}`)).status, 401);

    const me = await handleApiRequest(new Request("http://localhost/api/auth/me", { headers: { cookie: validCookie } }));
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.email, "ev@example.com");
  });
});

test("Google sign-in verifies the ID token and sets a secure HttpOnly session cookie", async () => {
  await withTestAuth(() => withGoogleKeys(async () => {
    const login = await handleApiRequest(new Request("https://evdefteri.example/api/auth/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential: googleToken() }),
    }));
    assert.equal(login.status, 200);
    assert.deepEqual((await login.json()).user, { email: "es@example.com", name: "Eş", picture: "https://lh3.googleusercontent.com/test" });

    const cookie = login.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Secure/);

    const me = await handleApiRequest(new Request("https://evdefteri.example/api/auth/me", { headers: { cookie: cookie.split(";")[0] } }));
    assert.equal((await me.json()).user.email, "es@example.com");

    const logout = await handleApiRequest(new Request("https://evdefteri.example/api/auth/logout", { method: "POST" }));
    assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  }));
});

test("Google tokens with wrong audience, issuer, signature, expiry, algorithm or email are rejected", async () => {
  await withTestAuth(() => withGoogleKeys(async () => {
    const config = authConfig();
    const now = Math.floor(Date.now() / 1000);
    const rejected = async (token, status) => {
      await assert.rejects(verifyGoogleCredential(token, config), (error) => error.status === status);
    };

    await rejected(googleToken({ aud: "baska-uygulama.apps.googleusercontent.com" }), 401);
    await rejected(googleToken({ iss: "https://evil.example" }), 401);
    await rejected(googleToken({ exp: now - 3600 }), 401);
    await rejected(googleToken({}, { privateKey: otherKey.privateKey }), 401);
    await rejected(googleToken({}, { header: { alg: "none", kid } }), 401);
    await rejected(googleToken({ email_verified: false }), 403);
    await rejected(googleToken({ email: "baska@example.com" }), 403);
    await rejected("not-a-token", 401);
  }));
});
