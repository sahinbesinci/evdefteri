import assert from "node:assert/strict";
import test from "node:test";
import { possessive } from "./text.ts";

test("Turkish possessive suffix follows vowel harmony and buffer letter", () => {
  assert.equal(possessive("Kübra"), "Kübra'nın");
  assert.equal(possessive("Şahin"), "Şahin'in");
  assert.equal(possessive("Ufuk"), "Ufuk'un");
  assert.equal(possessive("Gül"), "Gül'ün");
  assert.equal(possessive("Ece"), "Ece'nin");
});
