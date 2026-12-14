// Сверка режима «связь» с независимым расчётом на Python (только стандартная библиотека).
// Запуск:  node --test tests/relation_vs_python.test.mjs
// Нужны: python в PATH (3.12+) и данные в web/data (они вне Git: сборка — docs/ARCHITECTURE.md).
// Тест сам вызывает tests/relation_reference.py; если Python или данных нет, он явно пропускается.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { averageObservations, averageOwnObservations, relationStats, singleObservations } from "../web/logic.mjs";

const data = new URL("../web/data/", import.meta.url);
const reference = new URL("./relation_reference.py", import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, data), "utf8"));

// Две пары реальных показателей: один год и среднее за период.
const cases = [
  { x: "NY.GDP.PCAP.PP.CD", y: "SP.DYN.LE00.IN", year: 2019 },
  { x: "GC.TAX.TOTL.GD.ZS", y: "SL.UEM.TOTL.ZS", start: 2014, end: 2019 },
];

// Контрольная пара для способа «по своим годам»: строгий и свой на одном периоде.
const control = { x: "tracking_index", y: "he_odds_18-22", start: 2003, end: 2018 };
cases.push(control, { ...control, avg: "own" }, { ...cases[1], avg: "own" });
// Ничьи в средних: у tracking_index есть страны с одинаковым значением во все годы.
cases.push({ x: "tracking_index", y: "ter_attain_35_44", start: 2003, end: 2018 });

function observe(c, countries) {
  const vx = read(`values/${c.x}.json`);
  const vy = read(`values/${c.y}.json`);
  if (c.year) return singleObservations(vx, vy, countries, c.year).points;
  const how = c.avg === "own" ? averageOwnObservations : averageObservations;
  return how(vx, vy, countries, c.start, c.end).points;
}

function close(actual, expected, what) {
  const diff = Math.abs(actual - expected);
  assert.ok(diff <= 1e-9 * Math.max(1, Math.abs(expected)), `${what} differs by ${diff}`);
}

let python = null;
try {
  python = JSON.parse(execFileSync("python", ["-I", reference.pathname.replace(/^\/(\w:)/, "$1"), JSON.stringify(cases)], { encoding: "utf8" }));
} catch (error) {
  python = error.message.split("\n")[0];
}
const skip = !existsSync(new URL("countries.json", data))
  ? "web/data is missing"
  : typeof python === "string" ? `Python failed: ${python}` : false;

test("JS relation points and statistics match the independent Python calculation to 1e-9", { skip }, () => {
  const countries = read("countries.json");
  cases.forEach((c, i) => {
    const points = observe(c, countries);
    const js = relationStats(points);
    assert.equal(js.n, python[i].n, `case ${i}: n`);
    assert.deepEqual(points.map((p) => p.iso3), python[i].points.map((p) => p[0]), `case ${i}: countries`);
    points.forEach((p, j) => {
      close(p.x, python[i].points[j][1], `case ${i} ${p.iso3}: x`);
      close(p.y, python[i].points[j][2], `case ${i} ${p.iso3}: y`);
    });
    assert.equal(js.stats === null, python[i].stats === null, `case ${i}: 30-country threshold`);
    for (const key of js.stats ? ["r", "rho", "r2", "slope", "intercept"] : []) close(js.stats[key], python[i].stats[key], `case ${i}: ${key}`);
  });
});

// Числа записаны до появления второго способа: способ по умолчанию не должен измениться.
test("the default (common years) way gives the same n and coefficients as before", { skip }, () => {
  const countries = read("countries.json");
  const before = [
    [71, { r: 0.6740944911923517, rho: 0.8312206572769953, r2: 0.45440338305587546, slope: 0.000148078638109972, intercept: 72.56420226051581 }],
    [60, { r: 0.2201215151469548, rho: 0.25979438732981386, r2: 0.04845348143059105, slope: 0.1929709530728361, intercept: 4.450290176855415 }],
    [22, null],
  ];
  before.forEach(([n, stats], i) => {
    const js = relationStats(observe(cases[i], countries));
    assert.equal(js.n, n, `case ${i}: n`);
    if (!stats) return assert.equal(js.stats, null);
    for (const key of Object.keys(stats)) close(js.stats[key], stats[key], `case ${i}: ${key}`);
  });
});
