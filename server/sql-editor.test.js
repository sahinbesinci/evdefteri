import assert from "node:assert/strict";
import test from "node:test";
import { neonConfig } from "@neondatabase/serverless";
import { handleApiRequest } from "./api.js";
import { executeReadQuery, prepareReadQuery } from "./sql-editor.js";
import { withTestAuth } from "./auth-fixtures.js";

test("SQL endpoint fails closed without a configured admin key and rejects unauthorized requests", async () => {
  const previous = process.env.SQL_ADMIN_TOKEN;
  await withTestAuth(async (cookie) => {
    const request = (authorization, query = "SELECT 1") => new Request("http://localhost/api/admin/sql", {
      method: "POST",
      headers: authorization ? { authorization, cookie } : { cookie },
      body: JSON.stringify({ query }),
    });
    try {
      delete process.env.SQL_ADMIN_TOKEN;
      let response = await handleApiRequest(request());
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("cache-control"), "no-store");
      process.env.SQL_ADMIN_TOKEN = "test-only-admin-key-not-a-secret-123456";
      response = await handleApiRequest(request());
      assert.equal(response.status, 401);
      response = await handleApiRequest(request("Bearer wrong-key"));
      assert.equal(response.status, 401);
      response = await handleApiRequest(request(`Bearer ${process.env.SQL_ADMIN_TOKEN}`, "DELETE FROM tasks"));
      assert.equal(response.status, 400);
      assert.match((await response.json()).error, /SELECT/);
    } finally {
      if (previous === undefined) delete process.env.SQL_ADMIN_TOKEN;
      else process.env.SQL_ADMIN_TOKEN = previous;
    }
  });
});

test("read query preparation allows SELECT/WITH and rejects write commands, batches and excessive input", () => {
  assert.match(prepareReadQuery("SELECT 1;"), /SELECT 1\n\) AS editor_result LIMIT 201$/);
  assert.match(prepareReadQuery("WITH sample AS (SELECT 1) SELECT * FROM sample"), /WITH sample/);
  for (const query of ["", "DROP TABLE tasks", "DELETE FROM tasks", "SELECT 1; DELETE FROM tasks", "x".repeat(10001)]) {
    assert.throws(() => prepareReadQuery(query), (error) => error.status === 400);
  }
});

test("authorized editor uses a read-only Neon transaction with timeouts, metadata and row cap", async () => {
  const previousFetch = neonConfig.fetchFunction;
  const previousUrl = process.env.DATABASE_URL;
  let batch;
  const empty = { fields: [], rows: [], rowCount: 0, command: "SET" };
  neonConfig.fetchFunction = async (_url, options) => {
    const body = JSON.parse(options.body);
    if (body.queries) {
      batch = { body, headers: new Headers(options.headers) };
      return Response.json({ results: [empty, empty, {
        fields: [{ name: "value", dataTypeID: 23 }],
        rows: Array.from({ length: 201 }, (_, index) => [String(index)]),
        rowCount: 201,
        command: "SELECT",
      }] });
    }
    return Response.json(empty);
  };
  process.env.DATABASE_URL = "postgresql://test:test@sql-editor-test.neon.tech/test";
  try {
    const result = await executeReadQuery("SELECT 1 AS value;");
    assert.equal(batch.headers.get("Neon-Batch-Read-Only"), "true");
    assert.match(batch.body.queries[0].query, /statement_timeout = '5s'/);
    assert.match(batch.body.queries[1].query, /lock_timeout = '1s'/);
    assert.match(batch.body.queries[2].query, /LIMIT 201$/);
    assert.deepEqual(result.columns, ["value"]);
    assert.equal(result.rows.length, 200);
    assert.equal(result.truncated, true);
    assert.deepEqual(result.rows[0], [0]);
  } finally {
    neonConfig.fetchFunction = previousFetch;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
});
