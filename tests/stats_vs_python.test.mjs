// Сверка таблицы статистики с независимым расчётом на Python (только стандартная библиотека).
// Запуск:  node --test tests/stats_vs_python.test.mjs
// Нужны: python в PATH (3.12+) и данные в web/data (они вне Git). Если их нет, тест явно пропускается.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { describe, seriesData, yearRange } from "../web/logic.mjs";

const data = new URL("../web/data/", import.meta.url);
const reference = new URL("./stats_reference.py", import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, data), "utf8"));

// Три случая на реальных данных: ряд страны без пропусков, ряд страны с пропусками, сравнение стран за год.
const cases = [
  { code: "NY.GDP.PCAP.PP.CD", country: "DEU", from: 2000, to: 2020 },
  { code: "SI.POV.SOPO", country: "ALB", from: 2000, to: 2020 },
  { code: "SL.UEM.TOTL.ZS", year: 2019 },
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

test("JS statistics match the independent Python calculation to 1e-9", { skip }, () => {
  const countries = read("countries.json");
  cases.forEach((c, i) => {
    const values = read(`values/${c.code}.json`);
    const used = c.country
      ? seriesData(values[c.country], yearRange(c.from, c.to))
      : countries.map(({ iso3 }) => values[iso3]?.[c.year] ?? null);
    const js = describe(used);
    for (const key of ["n", "mean", "median", "sd", "min", "max"]) {
      const diff = Math.abs(js[key] - python[i][key]);
      assert.ok(diff <= 1e-9 * Math.max(1, Math.abs(python[i][key])), `case ${i}: ${key} differs by ${diff}`);
    }
  });
  assert.ok(python[1].n < 21 && python[1].n > 1, "the second case must really have gaps");
});
