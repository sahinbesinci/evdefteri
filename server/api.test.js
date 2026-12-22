import assert from "node:assert/strict";
import test from "node:test";
import { handleApiRequest } from "./api.js";
import { withTestAuth } from "./auth-fixtures.js";

test("reports a missing Neon connection instead of serving mock data", async () => {
  const previousUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;

  try {
    const response = await withTestAuth((cookie) => handleApiRequest(new Request("http://localhost/api/tasks", { headers: { cookie } })));
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /DATABASE_URL/);
  } finally {
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
});

test("rejects invalid task input before accessing the database", async () => {
  const response = await withTestAuth((cookie) => handleApiRequest(new Request("http://localhost/api/tasks", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ title: "   " }),
  })));

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /1-160/);
});

test("routes Vercel rewrites to the shared API handler", async () => {
  const response = await withTestAuth((cookie) => handleApiRequest(new Request("http://localhost/api/router?path=unknown", { headers: { cookie } })));

  assert.equal(response.status, 404);
});

test("deletions are also accepted as POST requests for networks that interfere with DELETE", async () => {
  const previousUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    await withTestAuth(async (cookie) => {
      const id = "11111111-1111-1111-1111-111111111111";
      for (const [method, path] of [["POST", `/api/tasks/${id}/delete`], ["DELETE", `/api/tasks/${id}`], ["POST", "/api/push/subscriptions/delete"]]) {
        const response = await handleApiRequest(new Request(`http://localhost${path}`, {
          method,
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify({ endpoint: "https://fcm.googleapis.com/x" }),
        }));
        // 503 means the route was matched and only the (absent) database stopped it.
        assert.equal(response.status, 503, `${method} ${path}`);
      }
    });
  } finally {
    if (previousUrl !== undefined) process.env.DATABASE_URL = previousUrl;
  }
});

test("the change fingerprint requires a session", async () => {
  await withTestAuth(async () => {
    const response = await handleApiRequest(new Request("http://localhost/api/version"));
    assert.equal(response.status, 401);
  });
});

test("marking notifications read validates the ids before touching the database", async () => {
  await withTestAuth(async (cookie) => {
    const response = await handleApiRequest(new Request("http://localhost/api/notifications/read", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ ids: ["'; DROP TABLE notifications; --"] }),
    }));
    assert.equal(response.status, 400);
  });
});
