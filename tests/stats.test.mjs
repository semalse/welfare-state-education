// Статистика за период, линия тренда, сводка по странам; сумма по годам — на искусственных данных (в наборе потоков нет).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { describe } from "../web/logic.mjs";
import {
  ADDITIVE_UNITS, chartStats, chartTitle, metricUnit, sampleLine, formatMetric, formatSigned, formatSummary, isAdditive, MIN_TREND_POINTS, metricHeader, metricsFor, observations, periodStats,
  sortStatRows, STAT_METRICS, statsCsv, statsNotes, statsSheetTable, statOptions, summarizeAcross, SUMMARY_ROWS, trendAt, trendFit,
} from "../web/stats.mjs";

const close = (actual, expected, label = "") => {
  if (expected === null) return assert.equal(actual, null, label);
  assert.ok(Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${label}: ${actual} != ${expected}`);
};
const years = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

test("trend: exact line, constant series, gaps in years, and the 5-point minimum", () => {
  assert.equal(MIN_TREND_POINTS, 5);
  const line = [2000, 2001, 2002, 2003, 2004].map((y) => [y, 3 + 2 * (y - 2000)]);
  const fit = trendFit(line);
  close(fit.slope, 2);
  close(fit.intercept, 3);
  close(trendAt(fit, 2010), 23);
  close(trendFit([2000, 2001, 2002, 2003, 2004].map((y) => [y, 7])).slope, 0);
  // пропущенные годы: наклон считается по настоящим годам, а не по номеру точки
  const gaps = trendFit([[2000, 10], [2001, 12], [2003, 11], [2004, 15], [2005, 14]]);
  close(gaps.slope, 13.8 / 17.2);
  assert.equal(gaps.n, 5);
  assert.equal(trendFit(line.slice(0, 4)), null);
  assert.equal(trendFit(line.slice(0, 4), 4) !== null, true);
  assert.deepEqual(observations([1, null, 3, null], [2000, 2001, 2002, 2003]), [[2000, 1], [2002, 3]]);
});

test("period statistics by hand: endpoints, change, percent, average change per year, CAGR, trend", () => {
  const byYear = { 2000: 10, 2001: 12, 2003: 11, 2004: 15, 2005: 14 }; // 2002 пропущен
  const s = periodStats(byYear, years(1998, 2007));
  assert.deepEqual([s.n, s.firstYear, s.firstValue, s.lastYear, s.lastValue], [5, 2000, 10, 2005, 14]);
  close(s.mean, 12.4);
  close(s.median, 12);
  close(s.sd, Math.sqrt(17.2 / 4));
  assert.deepEqual([s.min, s.minYear, s.max, s.maxYear], [10, 2000, 15, 2004]);
  close(s.change, 4);
  close(s.changePct, 40);
  close(s.avgChange, 4 / 5); // делитель — число лет между конечными точками (5), а не число наблюдений
  close(s.cagr, (1.4 ** (1 / 5) - 1) * 100);
  close(s.trend, 13.8 / 17.2);
  assert.equal(s.sum, null); // сумма не считается, если не передан признак additive
});

test("endpoints are taken for each country separately, inside the period only", () => {
  const a = periodStats({ 1999: 1, 2001: 5, 2004: 9, 2010: 100 }, years(2000, 2005));
  assert.deepEqual([a.firstYear, a.lastYear, a.n], [2001, 2004, 2]);
  const b = periodStats({ 2000: 5, 2005: 7 }, years(2000, 2005));
  assert.deepEqual([b.firstYear, b.lastYear], [2000, 2005]);
  close(b.avgChange, 0.4);
});

test("conditions: no data is null not zero; one value has no change; zero start blocks percent and CAGR; last zero blocks CAGR only", () => {
  const none = periodStats({}, years(2000, 2005));
  assert.equal(none.n, 0);
  for (const key of ["mean", "median", "sd", "min", "max", "change", "changePct", "cagr", "trend", "sum", "firstYear"]) assert.equal(none[key], null, key);
  const one = periodStats({ 2003: 4 }, years(2000, 2005));
  assert.deepEqual([one.n, one.firstYear, one.lastYear, one.mean, one.sd, one.change, one.avgChange, one.cagr], [1, 2003, 2003, 4, null, null, null, null]);
  const zeroStart = periodStats({ 2000: 0, 2002: 6 }, years(2000, 2005));
  assert.deepEqual([zeroStart.change, zeroStart.changePct, zeroStart.cagr], [6, null, null]);
  assert.equal(zeroStart.firstValue, 0); // нуль — значение, а не пропуск
  const zeroEnd = periodStats({ 2000: 8, 2002: 0 }, years(2000, 2005));
  assert.deepEqual([zeroEnd.change, zeroEnd.changePct, zeroEnd.cagr], [-8, -100, null]);
  const negative = periodStats({ 2000: -1, 2005: 2 }, years(2000, 2005), { percentOk: false });
  assert.deepEqual([negative.change, negative.changePct, negative.cagr], [3, null, null]);
});

test("ordinal scales: only counts, endpoints, median, min and max", () => {
  const s = periodStats({ 2000: 2, 2001: 3, 2002: 3, 2003: 5, 2004: 4 }, years(2000, 2004), { ordinal: true });
  assert.deepEqual([s.n, s.median, s.min, s.max, s.firstValue, s.lastValue], [5, 3, 2, 5, 2, 4]);
  for (const key of ["mean", "sd", "change", "changePct", "avgChange", "cagr", "trend", "sum"]) assert.equal(s[key], null, key);
  assert.deepEqual(metricsFor({ type: "ordinal", unit: "scale 1-5" }).map((m) => m.key), ["n", "firstYear", "firstValue", "lastYear", "lastValue", "median", "min", "max"]);
});

test("min and max with ties take the earliest year", () => {
  const s = periodStats({ 2000: 5, 2001: 1, 2002: 5, 2003: 1 }, years(2000, 2003));
  assert.deepEqual([s.min, s.minYear, s.max, s.maxYear], [1, 2001, 5, 2000]);
});

// Код суммы проверяется на искусственных данных: в наборе нет показателей-потоков, поэтому список единиц пуст.
const FLOW_UNITS = ["flow unit"];
const flow = { type: "level", unit: "flow unit" };

test("sum over years (artificial flow unit): only for listed units, gaps are not filled and not counted as zero", () => {
  assert.equal(isAdditive(flow, FLOW_UNITS), true);
  const s = periodStats({ 2000: 10, 2001: 0, 2003: 5 }, years(2000, 2003), statOptions(flow, { A: { 2000: 10 } }, FLOW_UNITS));
  assert.equal(s.sum, 15);
  assert.equal(isAdditive({ type: "relative", unit: "% of GDP" }, FLOW_UNITS), false);
  assert.equal(isAdditive({ type: "ordinal", unit: "flow unit" }, FLOW_UNITS), false);
  assert.ok(metricsFor(flow, FLOW_UNITS).some((m) => m.key === "sum"));
  assert.ok(!metricsFor({ type: "relative", unit: "%" }, FLOW_UNITS).some((m) => m.key === "sum"));
  // порядковая шкала суммы не получает даже при единице из списка
  assert.equal(periodStats({ 2000: 1, 2001: 2 }, years(2000, 2001), { ordinal: true, additive: true }).sum, null);
});

const indicatorsPath = new URL("../web/data/indicators.json", import.meta.url);
test("the list of additive units is empty: no real indicator gets a sum column", { skip: !existsSync(indicatorsPath) }, () => {
  const items = JSON.parse(readFileSync(indicatorsPath, "utf8"));
  assert.deepEqual(ADDITIVE_UNITS, []);
  assert.deepEqual(items.filter((item) => isAdditive(item)), []);
  assert.ok(items.every((item) => !metricsFor(item).some((m) => m.key === "sum")));
});

test("summary across countries: mean, median, min, max and sample SD of each metric; gaps skipped; years not summarized", () => {
  const rows = [
    { mean: 2, firstYear: 1990, change: 1 },
    { mean: 4, firstYear: 2000, change: null },
    { mean: 9, firstYear: 1995, change: 3 },
  ];
  const metrics = STAT_METRICS.filter((m) => ["mean", "firstYear", "change"].includes(m.key));
  const summary = summarizeAcross(rows, metrics);
  assert.equal(summary.firstYear, null);
  close(summary.mean.mean, 5);
  close(summary.mean.median, 4);
  close(summary.mean.sd, Math.sqrt(((2 - 5) ** 2 + (4 - 5) ** 2 + (9 - 5) ** 2) / 2));
  assert.deepEqual([summary.change.n, summary.change.mean, summary.change.sd], [2, 2, Math.SQRT2]);
  // одна страна: SD нет
  assert.equal(summarizeAcross([{ mean: 3 }], [STAT_METRICS.find((m) => m.key === "mean")]).mean.sd, null);
  assert.deepEqual(SUMMARY_ROWS.map(([key]) => key), ["mean", "median", "min", "max", "sd"]);
});

test("summary works for 4 and for 70 countries", () => {
  const mean = STAT_METRICS.find((m) => m.key === "mean");
  for (const count of [4, 70]) {
    const rows = Array.from({ length: count }, (_, i) => ({ mean: i + 1 }));
    const { mean: summary } = summarizeAcross(rows, [mean]);
    assert.equal(summary.n, count);
    close(summary.mean, (count + 1) / 2);
    close(summary.median, (count + 1) / 2);
    assert.deepEqual([summary.min, summary.max], [1, count]);
    close(summary.sd, Math.sqrt((count * (count + 1)) / 12));
  }
  assert.equal(describe([]).sd, null);
});

test("cell text: dash for no value, zero stays 0, min and max carry their year, signed slope", () => {
  const find = (key) => STAT_METRICS.find((m) => m.key === key);
  const stats = { n: 5, mean: 0, min: 2.5, minYear: 2001, trend: 0.123456, cagr: null, firstYear: 1999, avgChange: -2.5 };
  assert.equal(formatMetric(find("mean"), stats), "0");
  assert.equal(formatMetric(find("min"), stats), "2.5 (2001)");
  assert.equal(formatMetric(find("trend"), stats), "+0.1235");
  assert.equal(formatMetric(find("avgChange"), stats), "-2.5");
  assert.equal(formatMetric(find("cagr"), stats), "—");
  assert.equal(formatMetric(find("firstYear"), stats), "1999");
  assert.equal(formatSigned(0), "0");
  assert.equal(formatSummary(find("mean"), { mean: 1234.5 }, "mean"), "1,235");
  assert.equal(formatSummary(find("mean"), { sd: null }, "sd"), "—");
  assert.equal(metricHeader(find("trend"), "% of GDP"), "Trend slope per year (linear trend, least squares) (% of GDP per year)");
  assert.equal(metricHeader(find("cagr"), "x"), "CAGR (% per year)");
  assert.equal(metricHeader(find("firstYear"), "x"), "First year with data");
});

test("sheet table: numbers as numbers, min and max split into value and year", () => {
  const item = { unit: "%" };
  const countries = [{ iso3: "DEU", name: "Germany" }, { iso3: "POL", name: "Poland" }];
  const metrics = STAT_METRICS.filter((m) => ["n", "min", "cagr"].includes(m.key));
  const rows = [periodStats({ 2000: 2, 2001: 3 }, years(2000, 2001)), periodStats({}, years(2000, 2001))];
  const table = statsSheetTable(item, countries, rows, metrics, 2000, 2001);
  assert.deepEqual(table.head, ["Country", "ISO3", "Years with data (years)", "Min (%)", "Min, year", "CAGR (% per year)"]);
  assert.deepEqual(table.head2, ["Period", "", "2000–2001", "2000–2001", "2000–2001", "2000–2001"]); // период — в отдельной строке, не в названии
  assert.equal(table.rows[0][0], "Germany");
  assert.deepEqual(table.rows[0].slice(2, 5), [2, 2, 2000]);
  assert.deepEqual(table.rows[1], ["Poland", "POL", 0, null, null, null]);
});

test("sort: by value both ways, countries without a value last, ties and names alphabetical", () => {
  const rows = [
    { name: "Poland", stats: { mean: 3 } }, { name: "Austria", stats: { mean: null } }, { name: "Germany", stats: { mean: 9 } },
    { name: "France", stats: { mean: 3 } },
  ];
  const names = (sort) => sortStatRows(rows, "mean", sort).map((r) => r.name);
  assert.deepEqual(names("desc"), ["Germany", "France", "Poland", "Austria"]);
  assert.deepEqual(names("asc"), ["France", "Poland", "Germany", "Austria"]);
  assert.deepEqual(names("name"), ["Austria", "France", "Germany", "Poland"]);
  assert.equal(rows[0].name, "Poland"); // исходный список не меняется
});

test("chart title drops the explanation in brackets and carries unit and period", () => {
  const find = (key) => STAT_METRICS.find((m) => m.key === key);
  assert.equal(chartTitle(find("trend"), "% of GDP", 2000, 2020), "Trend slope (% of GDP per year), 2000–2020");
  assert.equal(chartTitle(find("min"), "people", 2000, 2020), "Min (people), 2000–2020");
  assert.equal(chartTitle(find("cagr"), "x", 1990, 2000), "CAGR (% per year), 1990–2000");
});

test("CSV of statistics: a row per country, min and max with years, no value is empty", () => {
  const item = { code: "A.1", unit: "%" };
  const metrics = STAT_METRICS.filter((m) => ["n", "min"].includes(m.key));
  const rows = [periodStats({ 2000: 2, 2001: 3 }, years(2000, 2001)), periodStats({}, years(2000, 2001))];
  const csv = statsCsv(item, [{ iso3: "DEU", name: "Germany" }, { iso3: "POL", name: "Poland" }], rows, metrics, 2000, 2001);
  assert.deepEqual(csv.columns, ["country_code", "country", "indicator_code", "period_start", "period_end", "unit", "n", "min", "minYear"]);
  assert.deepEqual(csv.rows[0], { country_code: "DEU", country: "Germany", indicator_code: "A.1", period_start: 2000, period_end: 2001, unit: "%", n: 2, min: 2, minYear: 2000 });
  assert.equal(csv.rows[1].min, null);
});

test("sheet table: the summary is a separate block under the countries, with its own title", () => {
  const countries = [{ iso3: "DEU", name: "Germany" }, { iso3: "POL", name: "Poland" }];
  const metrics = STAT_METRICS.filter((m) => ["min", "firstYear"].includes(m.key));
  const rows = [periodStats({ 2000: 2, 2001: 6 }, years(2000, 2001)), periodStats({ 2000: 4 }, years(2000, 2001))];
  const summary = summarizeAcross(rows, metrics);
  const table = statsSheetTable({ unit: "%" }, countries, rows, metrics, 2000, 2001, summary, 2);
  // страны, пустая строка, название сводки, шапка, строки сводки
  assert.equal(table.rows.length, 2 + 3 + SUMMARY_ROWS.length);
  assert.deepEqual(table.rows[2], []);
  assert.deepEqual(table.rows[3], ["Summary across the selected countries (2 countries, 2000–2001)"]);
  assert.deepEqual(table.rows[4], table.head);
  assert.deepEqual(table.rows[5], ["Mean across countries", "", null, 3, null]); // год не сводится, Min сводится без года
  assert.deepEqual(table.rows[5 + 3].slice(0, 4), ["Max across countries", "", null, 4]);
  assert.equal(statsSheetTable({ unit: "%" }, countries, rows, metrics, 2000, 2001).rows.length, 2);
});

test("CSV of statistics: summary rows carry the title of the summary table", () => {
  const countries = [{ iso3: "DEU", name: "Germany" }, { iso3: "POL", name: "Poland" }];
  const metrics = STAT_METRICS.filter((m) => ["mean", "min"].includes(m.key));
  const rows = [periodStats({ 2000: 2, 2001: 6 }, years(2000, 2001)), periodStats({ 2000: 4 }, years(2000, 2001))];
  const summary = summarizeAcross(rows, metrics);
  const { rows: csv } = statsCsv({ code: "X", unit: "%" }, countries, rows, metrics, 2000, 2001, summary, 2);
  assert.equal(csv.length, 2 + SUMMARY_ROWS.length);
  assert.equal(csv[2].country, "Summary across the selected countries (2 countries, 2000–2001): Mean across countries");
  assert.equal(csv[2].mean, 4);
  assert.equal(csv[2].min_year ?? csv[2].minYear ?? null, null);
});

test("order of statistics in the chart list and the sample line", () => {
  const keys = chartStats(STAT_METRICS.filter((m) => !m.additive)).map((m) => m.key);
  assert.deepEqual(keys, ["mean", "median", "lastValue", "change", "changePct", "avgChange", "cagr", "trend", "sd", "min", "max", "firstValue", "n"]);
  assert.deepEqual(chartStats(STAT_METRICS.filter((m) => m.ordinal)).map((m) => m.key), ["median", "lastValue", "min", "max", "firstValue", "n"]);
  const summary = { mean: 5, median: 4 };
  assert.deepEqual(sampleLine("mean", summary), { label: "Sample mean", value: 5 });
  assert.deepEqual(sampleLine("median", summary), { label: "Sample median", value: 4 });
  assert.deepEqual(sampleLine("change", summary), { label: "Sample mean", value: 5 });
  assert.equal(sampleLine("mean", { mean: null, median: null }), null);
});

test("notes: transformed, ordinal, negative and additive cases are stated", () => {
  const base = { from: 2000, to: 2010 };
  const all = (o) => statsNotes({ ...base, ...o }).join(" ");
  assert.match(all({}), /gaps are not filled and are not zero/);
  assert.match(all({}), /sample standard deviation/);
  assert.doesNotMatch(all({}), /original values, not the transformed/);
  assert.match(all({ transformed: true }), /original values, not the transformed/);
  assert.doesNotMatch(all({}), /Sum over years/);
  assert.match(all({ additive: true }), /Sum over years/);
  assert.match(all({ percentOk: false }), /Change, % and CAGR are not calculated/);
  assert.match(all({ ordinal: true }), /median/);
  assert.doesNotMatch(all({ ordinal: true }), /CAGR/);
  assert.match(all({}), /at least 5 years/);
});

// ---------- Сверка с независимым расчётом на Python по настоящим данным ----------

const dataDir = fileURLToPath(new URL("../web/data", import.meta.url));
const reference = fileURLToPath(new URL("./period_stats_reference.py", import.meta.url));
const hasData = existsSync(`${dataDir}/values/SL.UEM.TOTL.ZS.json`);

test("JS period statistics match the independent Python calculation to 1e-9 on real series", { skip: !hasData }, () => {
  const cases = [
    { indicator: "SL.UEM.TOTL.ZS", country: "DEU", from: 2000, to: 2024 },
    { indicator: "SL.UEM.TOTL.ZS", country: "POL", from: 1995, to: 2010 },
    { indicator: "Pub_SocExP_Total", country: "SWE", from: 1990, to: 2022 },
    { indicator: "Pub_SocExP_Total", country: "LVA", from: 1990, to: 2000 }, // пропуски (нули-заглушки сняты)
    { indicator: "SP.POP.TOTL", country: "FRA", from: 1975, to: 2025 },
    { indicator: "NY.GDP.PCAP.PP.CD", country: "USA", from: 2015, to: 2019 },
    { indicator: "r_loan_new", country: "MLT", from: 2005, to: 2022 },
    { indicator: "ter_attain_25_34", country: "KOR", from: 2000, to: 2023 },
    { indicator: "GOV_WGI_GE_EST", country: "GBR", from: 1996, to: 2025 },
    { indicator: "Tuit_pub_bach", country: "USA", from: 2020, to: 2020 },
    { indicator: "SE.XPD.TOTL.GD.ZS", country: "XKX", from: 2000, to: 2024 },
  ];
  const expected = JSON.parse(execFileSync("python", ["-X", "utf8", "-I", reference, dataDir], { input: JSON.stringify(cases), encoding: "utf8" }));
  const items = JSON.parse(readFileSync(`${dataDir}/indicators.json`, "utf8"));
  cases.forEach((c, i) => {
    const values = JSON.parse(readFileSync(`${dataDir}/values/${c.indicator}.json`, "utf8"));
    const item = items.find((x) => x.code === c.indicator);
    const got = periodStats(values[c.country], years(c.from, c.to), statOptions(item, values));
    const want = expected[i];
    const label = `${c.indicator} ${c.country}`;
    assert.equal(got.n, want.n, label);
    if (!want.n) return;
    for (const key of ["firstYear", "firstValue", "lastYear", "lastValue", "min", "minYear", "max", "maxYear", "mean", "median", "sd"]) close(got[key], want[key] ?? null, `${label} ${key}`);
    for (const key of ["change", "avgChange", "trend"]) close(got[key], want[key] ?? null, `${label} ${key}`);
    // проценты и CAGR: правила «только если конечное значение больше нуля» и «нет отрицательных значений в показателе»
    const percentOk = statOptions(item, values).percentOk;
    close(got.changePct, percentOk ? want.changePct ?? null : null, `${label} changePct`);
    close(got.cagr, percentOk ? want.cagr ?? null : null, `${label} cagr`);
    assert.equal(got.sum, null, `${label}: сумма по настоящим показателям не считается`);
  });
  assert.ok(expected.some((e) => e.n >= 5 && e.trend !== undefined), "в проверке есть ряды с трендом");
  assert.ok(expected.some((e) => e.n > 0 && e.n < 5), "и ряды без тренда");
});

test("Trend slope has a short name on the page and the long one (with “per year”) in the tooltip, CSV and Excel", () => {
  const trend = STAT_METRICS.find((m) => m.key === "trend");
  assert.equal(trend.label, "Trend slope");
  assert.equal(metricUnit(trend, "% of GDP"), "% of GDP per year"); // «per year» стоит в строке единиц под названием
  assert.match(trend.full, /^Trend slope per year/);
  assert.equal(metricHeader(trend, "u"), "Trend slope per year (linear trend, least squares) (u per year)");
  assert.ok(chartStats([trend]).every((m) => m.short === "Trend slope"));
});
