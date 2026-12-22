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

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function parseDueDate(value) {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) throw new ApiError(400, "Tarih YYYY-AA-GG biçiminde olmalı.");
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new ApiError(400, "Geçersiz tarih.");
  return value;
}

export function parseNotes(value) {
  if (value === null) return null;
  if (typeof value !== "string") throw new ApiError(400, "Not metin olmalı.");
  const notes = value.trim();
  if (notes.length > 1000) throw new ApiError(400, "Not en fazla 1000 karakter olabilir.");
  return notes || null;
}

export function parseTitle(value) {
  if (typeof value !== "string") throw new ApiError(400, "Görev alanı zorunludur.");
  const title = value.trim();
  if (title.length === 0 || title.length > 160) throw new ApiError(400, "Görev 1-160 karakter arasında olmalı.");
  return title;
}

// Only the person who created the task or the person responsible for it may change or delete it.
export function ensureCanModify(task, user) {
  const creator = task.createdBy ?? task.created_by;
  if (creator && creator !== user.email && task.assignee !== user.email) {
    throw new ApiError(403, "Bu görevi yalnızca ekleyen veya sorumlusu değiştirebilir.");
  }
}

export function parseTaskChanges(body, user, allowedEmails) {
  const changes = {};
  if (body.title !== undefined) changes.title = parseTitle(body.title);
  if (body.notes !== undefined) changes.notes = parseNotes(body.notes);
  if (body.dueDate !== undefined) changes.dueDate = parseDueDate(body.dueDate);
  if (body.assignee !== undefined) changes.assignee = resolveAssignee(body.assignee, user, allowedEmails);
  if (body.done !== undefined) {
    if (typeof body.done !== "boolean") throw new ApiError(400, "done alanı true veya false olmalı.");
    if (changes.assignee !== undefined) throw new ApiError(400, "Sorumlu değişirken görev tamamlanamaz.");
    changes.done = body.done;
  }
  if (Object.keys(changes).length === 0) throw new ApiError(400, "Değiştirilecek bir alan gönderilmedi.");
  return changes;
}
