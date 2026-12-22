import { randomUUID } from "node:crypto";
import { notifyMember } from "./push.js";

// Stores the notification for the in-app inbox, then tries to deliver it as a push message.
export async function notify(sql, householdId, recipient, { title, body, taskId = null }) {
  if (!recipient) return;
  try {
    await sql`
      INSERT INTO notifications (id, household_id, recipient, title, body, task_id)
      VALUES (${randomUUID()}::uuid, ${householdId}, ${recipient}, ${title}, ${body}, ${taskId}::uuid)
    `;
    await sql`
      DELETE FROM notifications
      WHERE household_id = ${householdId} AND recipient = ${recipient} AND created_at < CURRENT_TIMESTAMP - INTERVAL '60 days'
    `;
  } catch (error) {
    console.error("Bildirim kaydedilemedi:", error?.code ?? error?.name);
  }
  await notifyMember(sql, householdId, recipient, { title, body, tag: taskId ? `task-${taskId}` : "evdefteri" });
}

export async function listNotifications(sql, householdId, recipient) {
  const items = await sql`
    SELECT id, title, body, task_id AS "taskId", created_at AS "createdAt", read_at IS NOT NULL AS read
    FROM notifications
    WHERE household_id = ${householdId} AND recipient = ${recipient}
    ORDER BY created_at DESC
    LIMIT 30
  `;
  const [{ unread }] = await sql`
    SELECT count(*)::int AS unread FROM notifications
    WHERE household_id = ${householdId} AND recipient = ${recipient} AND read_at IS NULL
  `;
  return { items, unread };
}

export async function markNotificationsRead(sql, householdId, recipient, ids) {
  if (ids === undefined) {
    await sql`
      UPDATE notifications SET read_at = CURRENT_TIMESTAMP
      WHERE household_id = ${householdId} AND recipient = ${recipient} AND read_at IS NULL
    `;
    return;
  }
  await sql`
    UPDATE notifications SET read_at = CURRENT_TIMESTAMP
    WHERE household_id = ${householdId} AND recipient = ${recipient} AND read_at IS NULL AND id = ANY(${ids}::uuid[])
  `;
}
