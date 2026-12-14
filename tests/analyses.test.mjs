// Страница Analyses: числа из web/data/analyses.json сверяются с расчётом на Python, с docs/ANALYSIS_CANDIDATES.md
// и с тем, что посчитает Explorer по ссылке «Open in Explorer».
// Запуск:  node --test tests/analyses.test.mjs
// Нужны данные в web/data и файл analyses.json (node scripts/build_analyses.mjs).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { build } from "../scripts/build_analyses.mjs";
import {
  averageObservations, averageOwnObservations, formatStat, readState, relationCodes, relationStats, singleObservations,
} from "../web/logic.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const json = (path) => JSON.parse(read(path));
const skip = existsSync(new URL("web/data/analyses.json", root)) ? false : "web/data/analyses.json is missing";
const page = skip ? null : json("web/data/analyses.json");
const rows = skip ? [] : page.analyses.flatMap((a) => a.pairs.flatMap((p) => p.rows.map((row) => ({ ...row, x: p.x, y: p.y }))));
const label = (row) => `${row.x} × ${row.y}, ${row.year ?? `${row.start}–${row.end} ${row.avg}`}`;

function close(actual, expected, what) {
  const diff = Math.abs(actual - expected);
  assert.ok(diff <= 1e-9 * Math.max(1, Math.abs(expected)), `${what}: ${actual} vs ${expected}`);
}

test("analyses.json is up to date with the data and the script", { skip }, () => {
  assert.deepEqual(page, JSON.parse(JSON.stringify(build())));
});

test("every number matches the independent Python calculation to 1e-9", { skip }, () => {
  const reference = JSON.parse(execFileSync("python", ["-I", fileURLToPath(new URL("tests/analyses_reference.py", root))],
    { encoding: "utf8" }));
  assert.equal(reference.length, rows.length);
  rows.forEach((row, i) => {
    const expected = reference[i];
    assert.equal(row.n, expected.n, `${label(row)}: n`);
    assert.equal(row.stats === null, expected.stats === null, `${label(row)}: threshold`);
    if (!row.stats) return;
    for (const key of ["r", "rho", "r2", "slope", "intercept"]) close(row.stats[key], expected.stats[key], `${label(row)}: ${key}`);
    assert.deepEqual(row.influential.map((c) => c.iso3), expected.influential.map((c) => c.iso3), `${label(row)}: influential`);
    row.influential.forEach((c, j) => {
      close(c.r, expected.influential[j].r, `${label(row)}: r without ${c.iso3}`);
      close(c.rho, expected.influential[j].rho, `${label(row)}: rho without ${c.iso3}`);
    });
    for (const key of ["r", "rho"]) row.range[key].forEach((v, j) => close(v, expected.range[key][j], `${label(row)}: range ${key}`));
  });
});

/** Строки таблиц документа: ключ «X|Y|вариант» → ячейки. Названия вариантов — как в документе. */
function documented() {
  const coefficients = new Map();
  const influence = new Map();
  for (const line of read("docs/ANALYSIS_CANDIDATES.md").split(/\r?\n/)) {
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    const pair = cells[0]?.match(/^([\w.-]+) × ([\w.-]+)$/);
    if (pair) influence.set(`${pair[1]}|${pair[2]}|${cells[1]}`, cells.slice(2));
    else if (cells.length === 10) coefficients.set(`${cells[0]}|${cells[1]}|${cells[2].replace(/ \(на сайте.*\)$/, "")}`, cells.slice(3));
  }
  return { coefficients, influence };
}

const variant = (row) => (row.year ? `Год ${row.year}`
  : `${row.start}–${row.end}, ${row.avg === "own" ? "по своим годам" : "строгий"}`);

test("pairs listed in ANALYSIS_CANDIDATES.md have the same numbers", { skip }, () => {
  const { coefficients, influence } = documented();
  let compared = 0;
  for (const row of rows) {
    const key = `${row.x}|${row.y}|${variant(row)}`;
    const cells = coefficients.get(key);
    if (!cells) continue;
    compared++;
    const [n, r, rho, r2, slope, intercept] = cells;
    assert.equal(String(row.n), n, `${key}: n`);
    const ours = row.stats ? ["r", "rho", "r2", "slope", "intercept"].map((k) => formatStat(row.stats[k]).replaceAll(",", ""))
      : ["", "", "", "", ""];
    assert.deepEqual(ours, [r, rho, r2, slope, intercept], key);
    if (!row.stats) continue;
    // Таблица влияния: три знака, «Страна: r / ρ без неё».
    const [, ...top] = influence.get(key);
    assert.deepEqual(row.influential.map((c) => `${c.name}: ${c.r.toFixed(3)} / ${c.rho.toFixed(3)}`), top, `${key}: influence`);
  }
  // Все пары разборов 2–4 есть в документе, пары разбора 1 — новые.
  const known = page.analyses.slice(1).flatMap((a) => a.pairs).reduce((sum, p) => sum + p.rows.length, 0);
  assert.equal(compared, known);
});

test("every Open in Explorer link gives the same n and coefficients", { skip }, () => {
  const indicators = json("web/data/indicators.json");
  const countries = json("web/data/countries.json");
  for (const row of rows) {
    assert.ok(existsSync(new URL(`web/${row.href.split("?")[0]}`, root)));
    const state = readState(row.href.slice(row.href.indexOf("?")), indicators.map((i) => i.code),
      countries.map((c) => c.iso3), relationCodes(indicators));
    assert.equal(state.mode, "relation", row.href);
    assert.deepEqual(state.indicators, [row.x, row.y], row.href);
    assert.deepEqual(state.countries, [], row.href);
    const [vx, vy] = state.indicators.map((code) => json(`web/data/values/${code}.json`));
    // Тот же выбор, что в app.mjs (drawRelation).
    const how = state.avg === "own" ? averageOwnObservations : averageObservations;
    const { points } = state.view === "average"
      ? how(vx, vy, countries, state.start, state.end)
      : singleObservations(vx, vy, countries, state.year);
    const shown = relationStats(points);
    assert.equal(shown.n, row.n, row.href);
    assert.deepEqual(shown.stats, row.stats, row.href);
    // Годы из ссылки лежат в пределах рядов, иначе страница заменит их на годы по умолчанию.
    const used = indicators.filter((i) => state.indicators.includes(i.code));
    const [min, max] = [Math.min(...used.map((i) => i.year_min)), Math.max(...used.map((i) => i.year_max))];
    for (const year of [state.year, state.start, state.end].filter((v) => v !== null)) {
      assert.ok(year >= min && year <= max, row.href);
    }
  }
});

test("the page has a text block for every pair, and the unstable example is still unstable", { skip }, () => {
  const html = read("web/analyses.html");
  const blocks = [...html.matchAll(/data-pair="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(blocks, page.analyses.flatMap((a) => a.pairs.map((p) => `${p.x}|${p.y}`)));
  for (const { id } of page.analyses) assert.ok(html.includes(`id="${id}"`), id);
  for (const pair of page.analyses[2].pairs.filter((p) => p.y === "SL.UEM.TOTL.ZS")) {
    const [first, second] = pair.rows.filter((r) => r.avg === "common");
    assert.ok(Math.abs(first.stats.r - second.stats.r) > 0.2, pair.x);
  }
});
