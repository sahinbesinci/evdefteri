import assert from "node:assert/strict";
import test from "node:test";
import { addDays, dueGroup, formatDue, relativeTime } from "./dates.ts";

test("due dates are grouped relative to today, including month and year boundaries", () => {
  const today = "2026-12-30";
  assert.equal(addDays(today, 2), "2027-01-01");
  assert.equal(dueGroup(null, today), "none");
  assert.equal(dueGroup("2026-12-29", today), "overdue");
  assert.equal(dueGroup(today, today), "today");
  assert.equal(dueGroup("2026-12-31", today), "tomorrow");
  assert.equal(dueGroup("2027-01-06", today), "week");
  assert.equal(dueGroup("2027-01-07", today), "later");

  assert.equal(formatDue(today, today), "Bugün");
  assert.equal(formatDue("2026-12-31", today), "Yarın");
  assert.equal(formatDue("2026-12-29", today), "Dün");
  assert.equal(formatDue(null, today), "Tarihsiz");
});

test("creation times read naturally in Turkish", () => {
  const now = new Date("2026-12-23T12:00:00");
  assert.equal(relativeTime(new Date("2026-12-23T11:59:30").toISOString(), now), "az önce");
  assert.equal(relativeTime(new Date("2026-12-23T11:15:00").toISOString(), now), "45 dk önce");
  assert.equal(relativeTime(new Date("2026-12-23T09:00:00").toISOString(), now), "3 saat önce");
  assert.equal(relativeTime(new Date("2026-12-22T08:00:00").toISOString(), now), "dün");
  assert.equal(relativeTime(new Date("2026-12-19T08:00:00").toISOString(), now), "4 gün önce");
});
