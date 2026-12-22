import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { accents, defaultTheme, parseThemePreference, resolveMode } from "./theme.ts";

test("theme preference falls back safely for missing, corrupt or unknown values", () => {
  assert.deepEqual(parseThemePreference(null), defaultTheme);
  assert.deepEqual(parseThemePreference("{bozuk"), defaultTheme);
  assert.deepEqual(parseThemePreference("null"), defaultTheme);
  assert.deepEqual(parseThemePreference('{"mode":"neon","accent":"yok"}'), defaultTheme);
  assert.deepEqual(parseThemePreference('{"mode":"dark","accent":"deniz"}'), { mode: "dark", accent: "deniz" });
});

test("system mode follows the device preference", () => {
  assert.equal(resolveMode("system", true), "dark");
  assert.equal(resolveMode("system", false), "light");
  assert.equal(resolveMode("light", true), "light");
});

test("every accent option is styled and known to the pre-render script", async () => {
  const css = await readFile(new URL("./styles.css", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const scriptIds = JSON.parse(html.match(/var accents = (\[[^\]]*\])/)[1]);

  assert.ok(accents.length >= 10);
  assert.deepEqual(scriptIds, accents.map((accent) => accent.id));
  for (const accent of accents.slice(1)) {
    assert.match(css, new RegExp(`:root\\[data-accent="${accent.id}"\\] \\{ --accent: ${accent.color}; \\}`));
  }
  assert.match(css, new RegExp(`:root \\{ --accent: ${accents[0].color}; \\}`));
});
