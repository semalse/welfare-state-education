// Считает числа для страницы Analyses функциями из web/logic.mjs и пишет web/data/analyses.json.
// Запуск (из корня проекта, после build_web_data.py):  node scripts/build_analyses.mjs
// Тексты разборов написаны в web/analyses.html; здесь только пары, окна лет и расчёты.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  averageObservations, averageOwnObservations, jointCounts, MIN_COUNTRIES, pearson, relationStats, singleObservations, spearman,
  writeState,
} from "../web/logic.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const json = (path) => JSON.parse(read(path));

const SPENDING = [[2009, 2014], [2015, 2020]];
const LABOUR = [[2007, 2012], [2013, 2018]];
const TRACKING = [[2003, 2015], [2006, 2018]];
const TOTAL = "Pub_SocExP_Total";
const CASH = "Pub_SocExP_Cash";

export const ANALYSES = [
  { id: "spending-attainment", windows: SPENDING, singleYear: true,
    pairs: [[TOTAL, "ter_attain_25_34"], [TOTAL, "ter_attain_35_44"], [CASH, "ter_attain_25_34"]] },
  { id: "spending-inequality", windows: SPENDING,
    pairs: [[TOTAL, "gini_disp"], [TOTAL, "rel_red"], [CASH, "gini_disp"]] },
  { id: "labour-inequality", windows: LABOUR,
    pairs: [["coordination_index_LCT", "gini_disp"], ["tu_dens", "gini_disp"],
      ["coordination_index_LCT", "SL.UEM.TOTL.ZS"], ["strict_v5", "SL.UEM.TOTL.ZS"]] },
  { id: "tracking-attainment", windows: TRACKING,
    pairs: [["age_sel", "ter_attain_35_44"], ["tracking_index", "ter_attain_35_44"]] },
];

// Показатель, не взятый в разбор 3: на странице пишется, сколько стран у него набирается.
const LEFT_OUT = { x: "barg", ys: ["gini_disp", "SL.UEM.TOTL.ZS"], windows: LABOUR };

const TOP = 3;
const METHODS = ["common", "own"];

/** Год с наибольшим числом стран у пары; при равенстве поздний. */
function widestYear(valuesX, valuesY, countries) {
  return [...jointCounts(valuesX, valuesY, countries)]
    .reduce((best, item) => (item[1] > best[1] || (item[1] === best[1] && item[0] > best[0]) ? item : best))[0];
}

/** Страны по одной убираются; первыми идут те, без которых r или ρ меняется сильнее всего. */
function influence(points, stats) {
  const all = points.map((left, i) => {
    const rest = points.filter((_, j) => j !== i);
    const xs = rest.map((p) => p.x);
    const ys = rest.map((p) => p.y);
    const r = pearson(xs, ys);
    const rho = spearman(xs, ys);
    const shift = Math.max(Math.abs(r - stats.r), Math.abs(rho - stats.rho));
    // Округление, чтобы одинаковые по сути сдвиги не менялись местами из-за последнего знака.
    return { iso3: left.iso3, name: left.name, r, rho, order: Math.round(shift * 1e9), i };
  });
  return all.sort((a, b) => b.order - a.order || a.i - b.i).slice(0, TOP).map(({ iso3, name, r, rho }) => ({ iso3, name, r, rho }));
}

const span = (values) => [Math.min(...values), Math.max(...values)];

function row(x, y, valuesX, valuesY, countries, variant) {
  const { start, end, avg, year } = variant;
  const { points } = year
    ? singleObservations(valuesX, valuesY, countries, year)
    : (avg === "own" ? averageOwnObservations : averageObservations)(valuesX, valuesY, countries, start, end);
  const { n, stats } = relationStats(points);
  const influential = stats ? influence(points, stats) : [];
  const state = year
    ? { view: "single", year, start: null, end: null }
    : { view: "average", year: null, start, end, avg };
  return {
    ...variant,
    n,
    stats,
    influential,
    range: stats ? { r: span(influential.map((c) => c.r)), rho: span(influential.map((c) => c.rho)) } : null,
    href: `explorer.html${writeState({ mode: "relation", indicators: [x, y], countries: [], ...state })}`,
  };
}

/** Кто чаще всего попадает в тройку самых влиятельных стран разбора. */
function frequent(pairs) {
  const rows = pairs.flatMap((p) => p.rows).filter((r) => r.stats);
  const counts = new Map();
  for (const { name } of rows.flatMap((r) => r.influential)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return {
    calculations: rows.length,
    countries: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))
      .map(([name, times]) => ({ name, times })),
  };
}

/** Сколько пар и расчётов было в docs/ANALYSIS_CANDIDATES.md и сколько на странице новых. */
function considered(analyses) {
  const doc = read("docs/ANALYSIS_CANDIDATES.md");
  const [, pairs, calculations] = doc.match(/Пар: (\d+)\. Расчётов \(пара × вариант\): (\d+)/).map(Number);
  const known = new Set([...doc.matchAll(/^\| ([\w.-]+) \| ([\w.-]+) \|/gm)].map((m) => `${m[1]}|${m[2]}`));
  const added = analyses.flatMap((a) => a.pairs).filter((p) => !known.has(`${p.x}|${p.y}`));
  const newPairs = added.length;
  const newCalculations = added.reduce((sum, p) => sum + p.rows.length, 0);
  return {
    earlierPairs: pairs, earlierCalculations: calculations, newPairs, newCalculations,
    pairs: pairs + newPairs, calculations: calculations + newCalculations,
  };
}

export function build() {
  const countries = json("web/data/countries.json");
  const values = (code) => json(`web/data/values/${code}.json`);
  const analyses = ANALYSES.map(({ id, windows, singleYear, pairs }) => {
    const built = pairs.map(([x, y]) => {
      const [vx, vy] = [values(x), values(y)];
      const variants = windows.flatMap(([start, end]) => METHODS.map((avg) => ({ start, end, avg })));
      if (singleYear) variants.push({ year: widestYear(vx, vy, countries) });
      return { x, y, rows: variants.map((v) => row(x, y, vx, vy, countries, v)) };
    });
    return { id, pairs: built, frequent: frequent(built) };
  });
  const leftOut = LEFT_OUT.ys.flatMap((y) => LEFT_OUT.windows.flatMap(([start, end]) => METHODS.map((avg) => {
    const observe = avg === "own" ? averageOwnObservations : averageObservations;
    return observe(values(LEFT_OUT.x), values(y), countries, start, end).points.length;
  })));
  return {
    minCountries: MIN_COUNTRIES,
    considered: considered(analyses),
    leftOut: { code: LEFT_OUT.x, n: span(leftOut) },
    analyses,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = new URL("web/data/analyses.json", root);
  writeFileSync(target, `${JSON.stringify(build(), null, 1)}\n`);
  console.log(`written: ${fileURLToPath(target)}`);
}
