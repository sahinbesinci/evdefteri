import { ApiError } from "./errors.js";

export const APPROVALS = ["pending", "accepted", "declined"];

export function resolveAssignee(value, user, allowedEmails) {
  if (value === undefined) return user.email;
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!allowedEmails.has(email)) throw new ApiError(400, "Görev yalnızca ev halkından birine atanabilir.");
  return email;
}

// Tasks you give yourself start active; tasks given to someone else wait for their answer.
export function initialApproval(assignee, user) {
  return assignee === user.email ? "accepted" : "pending";
}

export function decideApproval(task, user, decision) {
  if (decision !== "accepted" && decision !== "declined") throw new ApiError(400, "Karar 'accepted' veya 'declined' olmalı.");
  if (task.assignee !== user.email) throw new ApiError(403, "Bu görevi yalnızca atanan kişi onaylayabilir.");
  if (task.approval !== "pending") throw new ApiError(409, "Bu görev için onay beklenmiyor.");
  return decision;
}

export function ensureCanComplete(task) {
  if (task.approval !== "accepted") throw new ApiError(409, "Görev tamamlanmadan önce kabul edilmeli.");
}
