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
