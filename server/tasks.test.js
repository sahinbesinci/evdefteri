import assert from "node:assert/strict";
import test from "node:test";
import { decideApproval, ensureCanComplete, ensureCanModify, initialApproval, parseDueDate, parseTaskChanges, resolveAssignee } from "./tasks.js";

const sahin = { email: "sahin@example.com" };
const kubra = { email: "kubra@example.com" };
const household = new Set([sahin.email, kubra.email]);

test("tasks can only be assigned within the household and need approval when given to someone else", () => {
  assert.equal(resolveAssignee(undefined, sahin, household), sahin.email);
  assert.equal(resolveAssignee(" Kubra@Example.com ", sahin, household), kubra.email);
  assert.throws(() => resolveAssignee("yabanci@example.com", sahin, household), { status: 400 });
  assert.throws(() => resolveAssignee(42, sahin, household), { status: 400 });

  assert.equal(initialApproval(sahin.email, sahin), "accepted");
  assert.equal(initialApproval(kubra.email, sahin), "pending");
});

test("only the assignee can answer a pending task, and only accepted tasks can be completed", () => {
  const pending = { assignee: kubra.email, approval: "pending" };

  assert.equal(decideApproval(pending, kubra, "accepted"), "accepted");
  assert.equal(decideApproval(pending, kubra, "declined"), "declined");
  assert.throws(() => decideApproval(pending, sahin, "accepted"), { status: 403 });
  assert.throws(() => decideApproval(pending, kubra, "maybe"), { status: 400 });
  assert.throws(() => decideApproval({ ...pending, approval: "accepted" }, kubra, "declined"), { status: 409 });

  assert.throws(() => ensureCanComplete(pending), { status: 409 });
  assert.throws(() => ensureCanComplete({ approval: "declined" }), { status: 409 });
  assert.doesNotThrow(() => ensureCanComplete({ approval: "accepted" }));
});

test("task edits validate dates, notes and titles, and keep reassignment separate from completion", () => {
  assert.equal(parseDueDate("2026-12-31"), "2026-12-31");
  assert.equal(parseDueDate(""), null);
  assert.equal(parseDueDate(null), null);
  assert.throws(() => parseDueDate("2026-02-30"), { status: 400 });
  assert.throws(() => parseDueDate("31.12.2026"), { status: 400 });

  assert.deepEqual(parseTaskChanges({ title: "  Bulaşık  ", notes: "   ", dueDate: "" }, sahin, household), { title: "Bulaşık", notes: null, dueDate: null });
  assert.throws(() => parseTaskChanges({ notes: "x".repeat(1001) }, sahin, household), { status: 400 });
  assert.throws(() => parseTaskChanges({ title: "" }, sahin, household), { status: 400 });
  assert.throws(() => parseTaskChanges({}, sahin, household), { status: 400 });
  assert.throws(() => parseTaskChanges({ assignee: kubra.email, done: true }, sahin, household), { status: 400 });
});

test("only the creator or the assignee can modify or delete a task", () => {
  const task = { createdBy: sahin.email, assignee: sahin.email };
  assert.doesNotThrow(() => ensureCanModify(task, sahin));
  assert.throws(() => ensureCanModify(task, kubra), { status: 403 });
  assert.doesNotThrow(() => ensureCanModify({ createdBy: sahin.email, assignee: kubra.email }, kubra));
  assert.doesNotThrow(() => ensureCanModify({ createdBy: null, assignee: "S" }, kubra));
});
