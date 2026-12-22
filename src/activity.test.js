import assert from "node:assert/strict";
import test from "node:test";
import { detectActivity } from "./activity.ts";

const me = "sahin@example.com";
const kubra = "kubra@example.com";
const nameOf = (email) => (email === kubra ? "Kübra" : "Şahin");
const task = (overrides) => ({
  id: "t1",
  title: "Faturaları öde",
  notes: null,
  dueDate: null,
  assignee: me,
  createdBy: kubra,
  approval: "pending",
  done: false,
  createdAt: "2026-12-23T10:00:00Z",
  completedAt: null,
  ...overrides,
});

test("new tasks assigned to me by someone else are reported, my own changes are not", () => {
  assert.deepEqual(detectActivity([], [task({})], me, nameOf), [
    { title: "Kübra sana bir görev atadı", body: "Faturaları öde", tag: "task-t1" },
  ]);
  assert.deepEqual(detectActivity([], [task({ createdBy: me, approval: "accepted" })], me, nameOf), []);
  assert.deepEqual(detectActivity([], [task({ assignee: kubra, createdBy: me })], me, nameOf), []);
});

test("answers and completions of tasks I gave to someone else are reported once", () => {
  const mine = task({ assignee: kubra, createdBy: me });
  assert.equal(detectActivity([mine], [{ ...mine, approval: "accepted" }], me, nameOf)[0].title, "Kübra görevi kabul etti ✓");
  assert.equal(detectActivity([mine], [{ ...mine, approval: "declined" }], me, nameOf)[0].title, "Kübra görevi reddetti");

  const accepted = { ...mine, approval: "accepted" };
  assert.equal(detectActivity([accepted], [{ ...accepted, done: true }], me, nameOf)[0].title, "Kübra bir görevi tamamladı ✓");
  assert.deepEqual(detectActivity([accepted], [accepted], me, nameOf), []);
});
