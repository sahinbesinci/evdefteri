import assert from "node:assert/strict";
import test from "node:test";
import { mergeMembers } from "./members.js";

test("household members come from the allowlist, enriched with stored profiles", () => {
  const allowed = new Set(["sahin@example.com", "kubra@example.com"]);
  const rows = [
    { email: "kubra@example.com", name: "Kübra Beşinci", picture: "https://lh3.googleusercontent.com/k" },
    { email: "eski@example.com", name: "Listeden çıkarılan", picture: null },
  ];

  assert.deepEqual(mergeMembers(allowed, rows), [
    { email: "sahin@example.com", name: null, picture: null },
    { email: "kubra@example.com", name: "Kübra Beşinci", picture: "https://lh3.googleusercontent.com/k" },
  ]);
});
