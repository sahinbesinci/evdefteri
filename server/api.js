import { randomUUID } from "node:crypto";
import {
  AuthError,
  authConfig,
  clearedSessionCookie,
  createSessionToken,
  currentUser,
  requireUser,
  sessionCookie,
  verifyGoogleCredential,
} from "./auth.js";
import { DatabaseConfigurationError, ensureDatabase } from "./database.js";
import { ApiError } from "./errors.js";
import { listMembers, upsertMember } from "./members.js";
import { executeReadQuery, requireSqlAdmin, SqlEditorError } from "./sql-editor.js";
import { decideApproval, ensureCanComplete, initialApproval, resolveAssignee } from "./tasks.js";


function jsonResponse(body, status = 200, extraHeaders = {}) {
  return Response.json(body, { status, headers: { "cache-control": "no-store", ...extraHeaders } });
}

function routeFromUrl(url) {
  const forwardedPath = url.searchParams.get("path");
  const path = forwardedPath ?? url.pathname.replace(/^\/api(?=\/|$)/, "");
  return `/${path.replace(/^\/+/, "")}`;
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "Geçerli bir JSON gövdesi gerekli.");
  }
}

function objectBody(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, "İstek gövdesi bir JSON nesnesi olmalı.");
  }
  return value;
}

function requiredText(value, field, maxLength) {
  if (typeof value !== "string") throw new ApiError(400, `${field} alanı zorunludur.`);
  const text = value.trim();
  if (text.length === 0 || text.length > maxLength) {
    throw new ApiError(400, `${field} 1-${maxLength} karakter arasında olmalı.`);
  }
  return text;
}

async function rememberMember(user) {
  try {
    const { sql, householdId } = await ensureDatabase();
    await upsertMember(sql, householdId, user);
  } catch (error) {
    console.error("Ev halkı profili kaydedilemedi:", error?.code ?? error?.name);
  }
}

export async function handleApiRequest(request) {
  try {
    const url = new URL(request.url);
    const route = routeFromUrl(url);

    if (route === "/auth/config" && request.method === "GET") {
      return jsonResponse({ clientId: authConfig().clientId });
    }

    if (route === "/auth/me" && request.method === "GET") {
      const user = currentUser(request);
      if (!user) return jsonResponse({ error: "Giriş yapmanız gerekiyor." }, 401);
      await rememberMember(user);
      return jsonResponse({ user });
    }

    if (route === "/auth/google" && request.method === "POST") {
      const config = authConfig();
      const body = objectBody(await readJson(request));
      const user = await verifyGoogleCredential(body.credential, config);
      await rememberMember(user);
      return jsonResponse({ user }, 200, { "set-cookie": sessionCookie(request, createSessionToken(user, config)) });
    }

    if (route === "/auth/logout" && request.method === "POST") {
      return jsonResponse({ ok: true }, 200, { "set-cookie": clearedSessionCookie(request) });
    }

    if (route === "/health" && request.method === "GET") {
      await ensureDatabase();
      return jsonResponse({ status: "ok", database: "neon-postgres" });
    }

    const user = requireUser(request);

    if (route === "/admin/sql" && request.method === "POST") {
      requireSqlAdmin(request);
      const body = objectBody(await readJson(request));
      return jsonResponse(await executeReadQuery(body.query));
    }

    if (route === "/members" && request.method === "GET") {
      const { sql, householdId } = await ensureDatabase();
      return jsonResponse(await listMembers(sql, householdId, authConfig().allowedEmails));
    }

    if (route === "/tasks" && request.method === "GET") {
      const { sql, householdId } = await ensureDatabase();
      const tasks = await sql`
        SELECT id, title, due, owner AS assignee, created_by AS "createdBy", approval, done
        FROM tasks
        WHERE household_id = ${householdId}
        ORDER BY created_at DESC
      `;
      return jsonResponse(tasks);
    }

    if (route === "/tasks" && request.method === "POST") {
      const body = objectBody(await readJson(request));
      const title = requiredText(body.title, "Görev", 160);
      const due = body.due === undefined ? "Bugün" : requiredText(body.due, "Tarih", 80);
      const assignee = resolveAssignee(body.assignee, user, authConfig().allowedEmails);

      const { sql, householdId } = await ensureDatabase();
      const [task] = await sql`
        INSERT INTO tasks (id, household_id, title, due, owner, created_by, approval)
        VALUES (${randomUUID()}, ${householdId}, ${title}, ${due}, ${assignee}, ${user.email}, ${initialApproval(assignee, user)})
        RETURNING id, title, due, owner AS assignee, created_by AS "createdBy", approval, done
      `;
      return jsonResponse(task, 201);
    }

    const taskApprovalMatch = route.match(/^\/tasks\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/approval$/i);
    if (taskApprovalMatch && request.method === "POST") {
      const body = objectBody(await readJson(request));
      const { sql, householdId } = await ensureDatabase();
      const [current] = await sql`
        SELECT owner AS assignee, approval FROM tasks
        WHERE id = ${taskApprovalMatch[1]} AND household_id = ${householdId}
      `;
      if (!current) throw new ApiError(404, "Görev bulunamadı.");
      const decision = decideApproval(current, user, body.decision);
      const [task] = await sql`
        UPDATE tasks SET approval = ${decision}
        WHERE id = ${taskApprovalMatch[1]} AND household_id = ${householdId} AND approval = 'pending'
        RETURNING id, title, due, owner AS assignee, created_by AS "createdBy", approval, done
      `;
      if (!task) throw new ApiError(409, "Bu görev için onay beklenmiyor.");
      return jsonResponse(task);
    }

    const taskMatch = route.match(/^\/tasks\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i);
    if (taskMatch && request.method === "PATCH") {
      const body = objectBody(await readJson(request));
      const { sql, householdId } = await ensureDatabase();

      if (body.assignee !== undefined) {
        const assignee = resolveAssignee(body.assignee, user, authConfig().allowedEmails);
        const [task] = await sql`
          UPDATE tasks SET owner = ${assignee}, approval = ${initialApproval(assignee, user)}, done = FALSE
          WHERE id = ${taskMatch[1]} AND household_id = ${householdId}
          RETURNING id, title, due, owner AS assignee, created_by AS "createdBy", approval, done
        `;
        if (!task) throw new ApiError(404, "Görev bulunamadı.");
        return jsonResponse(task);
      }

      if (typeof body.done !== "boolean") throw new ApiError(400, "done alanı true veya false olmalı.");
      const [current] = await sql`
        SELECT approval FROM tasks WHERE id = ${taskMatch[1]} AND household_id = ${householdId}
      `;
      if (!current) throw new ApiError(404, "Görev bulunamadı.");
      ensureCanComplete(current);
      const [task] = await sql`
        UPDATE tasks SET done = ${body.done}
        WHERE id = ${taskMatch[1]} AND household_id = ${householdId} AND approval = 'accepted'
        RETURNING id, title, due, owner AS assignee, created_by AS "createdBy", approval, done
      `;
      if (!task) throw new ApiError(409, "Görev tamamlanmadan önce kabul edilmeli.");
      return jsonResponse(task);
    }

    if (route === "/shopping-items" && request.method === "GET") {
      const { sql, householdId } = await ensureDatabase();
      const items = await sql`
        SELECT id, name, done
        FROM shopping_items
        WHERE household_id = ${householdId}
        ORDER BY created_at ASC
      `;
      return jsonResponse(items);
    }

    if (route === "/shopping-items" && request.method === "POST") {
      const body = objectBody(await readJson(request));
      const name = requiredText(body.name, "Ürün", 120);
      const { sql, householdId } = await ensureDatabase();
      const [item] = await sql`
        INSERT INTO shopping_items (id, household_id, name)
        VALUES (${randomUUID()}, ${householdId}, ${name})
        RETURNING id, name, done
      `;
      return jsonResponse(item, 201);
    }

    const itemMatch = route.match(/^\/shopping-items\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i);
    if (itemMatch && request.method === "PATCH") {
      const body = objectBody(await readJson(request));
      if (typeof body.done !== "boolean") throw new ApiError(400, "done alanı true veya false olmalı.");
      const { sql, householdId } = await ensureDatabase();
      const [item] = await sql`
        UPDATE shopping_items SET done = ${body.done}
        WHERE id = ${itemMatch[1]} AND household_id = ${householdId}
        RETURNING id, name, done
      `;
      if (!item) throw new ApiError(404, "Ürün bulunamadı.");
      return jsonResponse(item);
    }

    return jsonResponse({ error: "API uç noktası bulunamadı." }, 404);
  } catch (error) {
    if (error instanceof AuthError) return jsonResponse({ error: error.message }, error.status);
    if (error instanceof SqlEditorError) return jsonResponse({ error: error.message }, error.status);
    if (error instanceof ApiError) return jsonResponse({ error: error.message }, error.status);
    if (error instanceof DatabaseConfigurationError) return jsonResponse({ error: error.message }, 503);
    console.error("API isteği işlenemedi:", error);
    return jsonResponse({ error: "Sunucu hatası oluştu." }, 500);
  }
}
