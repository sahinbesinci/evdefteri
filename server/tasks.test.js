import assert from "node:assert/strict";
import test from "node:test";
import { decideApproval, ensureCanComplete, initialApproval, resolveAssignee } from "./tasks.js";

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
