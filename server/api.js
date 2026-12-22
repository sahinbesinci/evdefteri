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
import { listNotifications, markNotificationsRead, notify } from "./notifications.js";
import { deletePushSubscription, parseSubscription, requirePushConfig, savePushSubscription } from "./push.js";
import {
  decideApproval,
  ensureCanComplete,
  ensureCanModify,
  initialApproval,
  parseDueDate,
  parseNotes,
  parseTaskChanges,
  parseTitle,
  resolveAssignee,
} from "./tasks.js";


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

async function selectTasks(sql, householdId, id = null) {
  return sql`
    SELECT id, title, notes, to_char(due_date, 'YYYY-MM-DD') AS "dueDate", owner AS assignee,
      created_by AS "createdBy", approval, done, created_at AS "createdAt", completed_at AS "completedAt"
    FROM tasks
    WHERE household_id = ${householdId} AND (${id}::uuid IS NULL OR id = ${id}::uuid)
    ORDER BY created_at DESC
  `;
}

async function currentTask(sql, householdId, id) {
  const [task] = await sql`
    SELECT owner AS assignee, created_by AS "createdBy", approval
    FROM tasks WHERE id = ${id} AND household_id = ${householdId}
  `;
  if (!task) throw new ApiError(404, "Görev bulunamadı.");
  return task;
}

function firstNameOf(user) {
  return user.name.split(" ")[0] || user.email;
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

    if (route === "/push/config" && request.method === "GET") {
      return jsonResponse({ publicKey: requirePushConfig().publicKey });
    }

    if (route === "/push/subscriptions" && request.method === "POST") {
      requirePushConfig();
      const subscription = parseSubscription(objectBody(await readJson(request)).subscription);
      const { sql, householdId } = await ensureDatabase();
      await savePushSubscription(sql, householdId, user.email, subscription);
      return jsonResponse({ ok: true }, 201);
    }

    // POST aliases exist because some corporate proxies rewrite responses to DELETE requests.
    if ((route === "/push/subscriptions" && request.method === "DELETE") || (route === "/push/subscriptions/delete" && request.method === "POST")) {
      const endpoint = objectBody(await readJson(request)).endpoint;
      if (typeof endpoint !== "string") throw new ApiError(400, "endpoint alanı zorunludur.");
      const { sql, householdId } = await ensureDatabase();
      await deletePushSubscription(sql, householdId, user.email, endpoint);
      return jsonResponse({ ok: true });
    }

    if (route === "/notifications" && request.method === "GET") {
      const { sql, householdId } = await ensureDatabase();
      return jsonResponse(await listNotifications(sql, householdId, user.email));
    }

    if (route === "/notifications/read" && request.method === "POST") {
      const body = objectBody(await readJson(request));
      const ids = body.ids;
      if (ids !== undefined && (!Array.isArray(ids) || ids.length > 100 || !ids.every((id) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)))) {
        throw new ApiError(400, "ids geçerli bildirim kimliklerinden oluşmalı.");
      }
      const { sql, householdId } = await ensureDatabase();
      await markNotificationsRead(sql, householdId, user.email, ids);
      return jsonResponse(await listNotifications(sql, householdId, user.email));
    }

    // A cheap fingerprint of everything the UI shows; clients poll it and reload only when it changes.
    if (route === "/version" && request.method === "GET") {
      const { sql, householdId } = await ensureDatabase();
      const [{ version }] = await sql`
        SELECT md5(
          coalesce((SELECT string_agg(t::text, ',' ORDER BY t.id) FROM tasks t WHERE t.household_id = ${householdId}), '') || '|' ||
          coalesce((SELECT string_agg(s::text, ',' ORDER BY s.id) FROM shopping_items s WHERE s.household_id = ${householdId}), '') || '|' ||
          coalesce((SELECT string_agg(m.email || m.name || coalesce(m.picture, ''), ',' ORDER BY m.email) FROM household_members m WHERE m.household_id = ${householdId}), '') || '|' ||
          coalesce((SELECT string_agg(n.id::text || coalesce(n.read_at::text, ''), ',' ORDER BY n.id) FROM notifications n WHERE n.household_id = ${householdId} AND n.recipient = ${user.email}), '')
        ) AS version
      `;
      return jsonResponse({ version });
    }

    if (route === "/members" && request.method === "GET") {
      const { sql, householdId } = await ensureDatabase();
      return jsonResponse(await listMembers(sql, householdId, authConfig().allowedEmails));
    }

    if (route === "/tasks" && request.method === "GET") {
      const { sql, householdId } = await ensureDatabase();
      return jsonResponse(await selectTasks(sql, householdId));
    }

    if (route === "/tasks" && request.method === "POST") {
      const body = objectBody(await readJson(request));
      const title = parseTitle(body.title);
      const notes = body.notes === undefined ? null : parseNotes(body.notes);
      const dueDate = body.dueDate === undefined ? null : parseDueDate(body.dueDate);
      const assignee = resolveAssignee(body.assignee, user, authConfig().allowedEmails);

      const { sql, householdId } = await ensureDatabase();
      const id = randomUUID();
      await sql`
        INSERT INTO tasks (id, household_id, title, notes, due, due_date, owner, created_by, approval)
        VALUES (${id}::uuid, ${householdId}, ${title}, ${notes}::text, '', ${dueDate}::date, ${assignee}, ${user.email}, ${initialApproval(assignee, user)})
      `;
      const [task] = await selectTasks(sql, householdId, id);
      if (assignee !== user.email) {
        await notify(sql, householdId, assignee, {
          title: `${firstNameOf(user)} sana bir görev atadı`,
          body: title,
          taskId: id,
        });
      }
      return jsonResponse(task, 201);
    }

    const taskApprovalMatch = route.match(/^\/tasks\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/approval$/i);
    if (taskApprovalMatch && request.method === "POST") {
      const id = taskApprovalMatch[1];
      const body = objectBody(await readJson(request));
      const { sql, householdId } = await ensureDatabase();
      const decision = decideApproval(await currentTask(sql, householdId, id), user, body.decision);
      const updated = await sql`
        UPDATE tasks SET approval = ${decision}
        WHERE id = ${id} AND household_id = ${householdId} AND approval = 'pending'
        RETURNING id
      `;
      if (updated.length === 0) throw new ApiError(409, "Bu görev için onay beklenmiyor.");
      const [task] = await selectTasks(sql, householdId, id);
      if (task.createdBy && task.createdBy !== user.email) {
        await notify(sql, householdId, task.createdBy, {
          title: `${firstNameOf(user)} görevi ${decision === "accepted" ? "kabul etti ✓" : "reddetti"}`,
          body: task.title,
          taskId: id,
        });
      }
      return jsonResponse(task);
    }

    const taskMatch = route.match(/^\/tasks\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i);
    if (taskMatch && request.method === "PATCH") {
      const id = taskMatch[1];
      const changes = parseTaskChanges(objectBody(await readJson(request)), user, authConfig().allowedEmails);
      const { sql, householdId } = await ensureDatabase();
      const current = await currentTask(sql, householdId, id);
      ensureCanModify(current, user);
      if (changes.done !== undefined) ensureCanComplete(current);

      const assigneeChanged = changes.assignee !== undefined && changes.assignee !== current.assignee;
      const approval = assigneeChanged ? initialApproval(changes.assignee, user) : null;
      const done = changes.done ?? null;
      const updated = await sql`
        UPDATE tasks SET
          title = COALESCE(${changes.title ?? null}::text, title),
          notes = CASE WHEN ${"notes" in changes}::boolean THEN ${changes.notes ?? null}::text ELSE notes END,
          due_date = CASE WHEN ${"dueDate" in changes}::boolean THEN ${changes.dueDate ?? null}::date ELSE due_date END,
          owner = COALESCE(${changes.assignee ?? null}::text, owner),
          approval = COALESCE(${approval}::text, approval),
          done = CASE WHEN ${assigneeChanged}::boolean THEN FALSE ELSE COALESCE(${done}::boolean, done) END,
          completed_at = CASE
            WHEN ${assigneeChanged}::boolean THEN NULL
            WHEN ${done}::boolean IS NULL THEN completed_at
            WHEN ${done}::boolean THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
            ELSE NULL
          END
        WHERE id = ${id} AND household_id = ${householdId} AND (${done}::boolean IS NULL OR approval = 'accepted')
        RETURNING id
      `;
      if (updated.length === 0) throw new ApiError(409, "Görev tamamlanmadan önce kabul edilmeli.");
      const [task] = await selectTasks(sql, householdId, id);
      if (assigneeChanged && changes.assignee !== user.email) {
        await notify(sql, householdId, changes.assignee, {
          title: `${firstNameOf(user)} sana bir görev atadı`,
          body: task.title,
          taskId: id,
        });
      }
      if (done === true && current.createdBy && current.createdBy !== user.email) {
        await notify(sql, householdId, current.createdBy, {
          title: `${firstNameOf(user)} bir görevi tamamladı ✓`,
          body: task.title,
          taskId: id,
        });
      }
      return jsonResponse(task);
    }

    const taskDeleteMatch = route.match(/^\/tasks\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/delete$/i);
    if ((taskMatch && request.method === "DELETE") || (taskDeleteMatch && request.method === "POST")) {
      const id = (taskMatch ?? taskDeleteMatch)[1];
      const { sql, householdId } = await ensureDatabase();
      ensureCanModify(await currentTask(sql, householdId, id), user);
      await sql`DELETE FROM tasks WHERE id = ${id} AND household_id = ${householdId}`;
      return jsonResponse({ ok: true });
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
    if (error instanceof ApiError) return jsonResponse({ error: error.message }, error.status);
    if (error instanceof DatabaseConfigurationError) return jsonResponse({ error: error.message }, 503);
    console.error("API isteği işlenemedi:", error);
    return jsonResponse({ error: "Sunucu hatası oluştu." }, 500);
  }
}
