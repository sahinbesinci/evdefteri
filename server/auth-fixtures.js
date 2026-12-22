import { authConfig, createSessionToken, SESSION_COOKIE } from "./auth.js";

export const testAuthEnv = {
  GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
  ALLOWED_EMAILS: "ev@example.com, Es@Example.com",
  SESSION_SECRET: "test-only-session-secret-not-a-real-secret-0123",
};

export async function withTestAuth(run) {
  const previous = Object.fromEntries(Object.keys(testAuthEnv).map((key) => [key, process.env[key]]));
  Object.assign(process.env, testAuthEnv);
  try {
    const token = createSessionToken({ email: "ev@example.com", name: "Ev", picture: null }, authConfig());
    return await run(`${SESSION_COOKIE}=${token}`);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
