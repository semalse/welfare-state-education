// Флаги стран: соответствие ISO3 → файл, состав web/vendor/flags, лицензия и подписи.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { FLAG_CODES, flagAlt, flagPath } from "../web/flags.mjs";

const root = new URL("../", import.meta.url);
const countries = JSON.parse(readFileSync(new URL("web/data/countries.json", root), "utf8"));
const files = readdirSync(new URL("web/vendor/flags/", root)).sort();

test("every country of the site has a flag code and a flag file", () => {
  assert.equal(countries.length, 72);
  for (const { iso3, name } of countries) {
    assert.ok(FLAG_CODES[iso3], `${iso3} ${name}: no flag code`);
    assert.ok(existsSync(new URL(`web/${flagPath(iso3)}`, root)), `${iso3} ${name}: no file`);
  }
});

test("vendor/flags holds exactly the 72 flags of the site, nothing else", () => {
  const codes = Object.values(FLAG_CODES);
  assert.equal(new Set(codes).size, codes.length, "two countries share one flag file");
  assert.deepEqual(files, codes.map((code) => `${code}.svg`).sort());
  assert.deepEqual(Object.keys(FLAG_CODES), countries.map((c) => c.iso3), "the order follows countries.json");
});

test("flag files are plain SVG: no scripts, no outside links, no embedded raster images", () => {
  for (const file of files) {
    const text = readFileSync(new URL(`web/vendor/flags/${file}`, root), "utf8");
    assert.match(text, /^<svg\b/, file);
    assert.doesNotMatch(text, /<script|javascript:|on\w+\s*=|href=["']https?:|data:image\/(png|jpe?g|gif)/i, file);
  }
});

test("license and notice of the flag set are shipped next to it (MIT, with the copyright line)", () => {
  const license = readFileSync(new URL("web/vendor/FLAGS-LICENSE", root), "utf8");
  assert.match(license, /MIT License/);
  assert.match(license, /Copyright \(c\) 2013 Panayiotis Lipiridis/);
  const notice = readFileSync(new URL("web/vendor/FLAGS-NOTICE", root), "utf8");
  assert.match(notice, /flag-icons/);
  assert.match(notice, /MIT/);
});

test("flag path: file for known countries, null for unknown", () => {
  assert.equal(flagPath("XXX"), null);
  assert.equal(flagPath("DEU"), "vendor/flags/de.svg");
});

test("every flag image gets a text alternative", () => {
  assert.equal(flagAlt("Germany"), "Flag of Germany");
  assert.ok(countries.every((c) => flagAlt(c.name).length > "Flag of ".length));
});
