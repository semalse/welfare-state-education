// Сверка преобразований «Динамики» с независимым расчётом на Python (только стандартная библиотека).
// Запуск:  node --test tests/transform_vs_python.test.mjs
// Нужны: python в PATH (3.12+) и данные в web/data (они вне Git). Если их нет, тест явно пропускается.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { transformedSeries, yearRange } from "../web/logic.mjs";

const data = new URL("../web/data/", import.meta.url);
const reference = new URL("./transform_reference.py", import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, data), "utf8"));

// Реальные ряды: ВВП на душу (Германия), безработица (Польша; ряд с пропусками), налоги (Албания).
const cases = [
  { code: "NY.GDP.PCAP.PP.CD", country: "DEU", from: 2000, to: 2020, transform: "index", base: 2005 },
  { code: "NY.GDP.PCAP.PP.CD", country: "DEU", from: 2000, to: 2020, transform: "change" },
  { code: "SL.UEM.TOTL.ZS", country: "POL", from: 1995, to: 2022, transform: "index", base: 2000 },
  { code: "SL.UEM.TOTL.ZS", country: "POL", from: 1995, to: 2022, transform: "change" },
  { code: "SI.POV.SOPO", country: "ALB", from: 2000, to: 2020, transform: "change" },
  { code: "SE.XPD.TOTL.GD.ZS", country: "DEU", from: 1990, to: 2023, transform: "change" },
];

let python = null;
try {
  python = JSON.parse(execFileSync("python", ["-I", reference.pathname.replace(/^\/(\w:)/, "$1"), JSON.stringify(cases)], { encoding: "utf8" }));
} catch (error) {
  python = error.message.split("\n")[0];
}
const skip = !existsSync(new URL("countries.json", data))
  ? "web/data is missing"
  : typeof python === "string" ? `Python failed: ${python}` : false;

test("JS index and annual change match the independent Python calculation to 1e-9", { skip }, () => {
  cases.forEach((c, i) => {
    const values = read(`values/${c.code}.json`);
    const js = transformedSeries(values[c.country], yearRange(c.from, c.to), c.transform, c.base ?? null).data;
    assert.equal(js.length, python[i].length, `case ${i}: length`);
    assert.ok(js.some((v) => v !== null), `case ${i}: the series must have some values to compare`);
    js.forEach((v, k) => {
      const expected = python[i][k];
      if (expected === null) return assert.equal(v, null, `case ${i}, position ${k}: gap`);
      assert.ok(v !== null && Math.abs(v - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `case ${i}, position ${k}: ${v} vs ${expected}`);
    });
  });
});

test("the checked series contain real gaps, so gap handling is compared too", { skip }, () => {
  const gaps = cases.filter((c, i) => python[i].some((v) => v === null)).length;
  assert.ok(gaps >= 2, `only ${gaps} cases have gaps`);
});
