// Запуск:  node --test tests/logic.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  NAME_LIMIT, COMPARE_NAME_LIMIT, foldName, CSV_COLUMNS, csvField, csvRowsCompare, csvRowsRelation, csvRowsTimeSeries, describe, statCell, statColumns, statHeader, statsFor, toCsv,
  alignedRows, availability, averageObservations, defaultRelationYear, formatCoordinate, formatStat, isOrdinal, jointCounts,
  pearson, ranks, regression, relationCodes, relationPair, relationStats, singleObservations, spearman, MIN_COUNTRIES, MIN_YEARS, averageRows, axisLabel, commonYear, comparisonRows, defaultPeriod, defaultYear, fitYears, formatValue, groupIndicators, readState, seriesData, writeState, yearRange,
  diffStatus, METRIC_KEYS, relationCountries, relationTitle, timeTableRows, averageOwnObservations, formatYears, MIN_OWN_YEARS, averageStatus, defaultBaseYear, effectiveSettings, hasNegative, hideNonPositive, transformCode, transformLabel, transformStatus, transformedSeries,
} from "../web/logic.mjs";

test("year range includes both ends", () => {
  assert.deepEqual(yearRange(2000, 2002), [2000, 2001, 2002]);
  assert.deepEqual(yearRange(2000, 2000), [2000]);
});

test("missing year is a gap, real zero stays zero", () => {
  assert.deepEqual(seriesData({ 2000: 0, 2002: 5 }, [2000, 2001, 2002]), [0, null, 5]);
  assert.deepEqual(seriesData(undefined, [2000]), [null]);
});

test("search matches name, code and block and keeps groups", () => {
  const list = [
    { code: "A.1", name: "Unemployment", block: "Labour" },
    { code: "B.2", name: "Population", block: "Economy" },
  ];
  assert.deepEqual([...groupIndicators(list, "").keys()], ["Labour", "Economy"]);
  assert.deepEqual([...groupIndicators(list, " unEMP ").keys()], ["Labour"]);
  assert.deepEqual([...groupIndicators(list, "b.2").keys()], ["Economy"]);
  assert.equal(groupIndicators(list, "zzz").size, 0);
});

test("availability shows years, coverage and countries", () => {
  const item = { year_min: 1991, year_max: 2025, coverage: 0.985, coverage_period: [2000, 2023], countries: 71 };
  assert.equal(
    availability(item),
    "Data years: 1991–2025. Coverage 2000–2023: 99% of country-years, 71 countries with data.",
  );
});

const read = (search) => readState(search, ["A.1", "B"], ["DEU", "FRA"]);
const PLAIN = { transform: "none", base: null, scale: "linear" };

test("address round trip keeps the same chart", () => {
  const state = { mode: "time", indicators: ["A.1"], countries: ["DEU", "FRA"], from: 2001, to: 2010, year: null, sort: null, view: null, start: null, end: null, ...PLAIN };
  assert.deepEqual(read(writeState(state)), state);
  assert.deepEqual(read(writeState({ ...state, countries: [] })).countries, []);
});

test("bad address values are ignored", () => {
  const empty = {
    mode: "time", indicators: null, countries: null, from: null, to: null, year: null, sort: null, view: null, start: null, end: null, ...PLAIN,
  };
  assert.deepEqual(read(""), empty);
  assert.deepEqual(read("?mode=zzz&indicator=<x>&countries=XXX&from=abc&to=20.5&year=x&sort=up&view=max&start=1&end="), empty);
  assert.deepEqual(read("?countries=XXX,FRA,FRA,%E0%A4").countries, ["FRA"]);
});

test("years are clamped and ordered", () => {
  assert.deepEqual(fitYears(1000, 9999, 1991, 2025), [1991, 2025]);
  assert.deepEqual(fitYears(2020, 2000, 1991, 2025), [2000, 2020]);
});

test("neighbouring axis labels differ and big numbers stay compact", () => {
  assert.deepEqual([10.6, 10.8, 11, 11.2].map(axisLabel), ["10.6", "10.8", "11", "11.2"]);
  assert.deepEqual([-0.2, 0, 0.05].map(axisLabel), ["-0.2", "0", "0.05"]);
  assert.deepEqual([45000, 45500].map(axisLabel), ["45K", "45.5K"]);
  assert.deepEqual([83200000, 83400000].map(axisLabel), ["83.2M", "83.4M"]);
  assert.deepEqual([1400000000, 1405000000].map(axisLabel), ["1.4B", "1.405B"]);
});

test("comparison address keeps mode, year and sort", () => {
  const state = { mode: "compare", indicators: ["B"], countries: ["DEU"], from: null, to: null, year: 2019, sort: "name", view: null, start: null, end: null, ...PLAIN };
  assert.deepEqual(read(writeState(state)), state);
});

test("default year is the latest with at least 80% of the best coverage", () => {
  const row = (...years) => Object.fromEntries(years.map((y) => [y, 1]));
  const values = {
    A: row(2020, 2021, 2022), B: row(2020, 2021, 2022), C: row(2020, 2021, 2022),
    D: row(2020, 2021, 2022), E: row(2020),
  };
  assert.equal(defaultYear(values), 2022); // 4 из 5 = ровно 80%
  delete values.D[2022];
  assert.equal(defaultYear(values), 2021); // 3 из 5 мало
  assert.equal(defaultYear({ A: { 2001: 0 } }), 2001); // ноль — это данные
  assert.equal(defaultYear({}), null);
});

test("comparison keeps real zero and negatives, lists countries without data", () => {
  const countries = [{ iso3: "A", name: "Austria" }, { iso3: "B", name: "Belgium" }, { iso3: "C", name: "Chile" }, { iso3: "D", name: "Denmark" }];
  const values = { A: { 2020: 0 }, B: { 2020: -1.5 }, C: { 2019: 7 }, D: { 2020: 2 } };
  const names = (sort) => comparisonRows(values, countries, 2020, sort).rows.map((r) => r.name);
  assert.deepEqual(names("desc"), ["Denmark", "Austria", "Belgium"]);
  assert.deepEqual(names("asc"), ["Belgium", "Austria", "Denmark"]);
  assert.deepEqual(names("name"), ["Austria", "Belgium", "Denmark"]);
  const result = comparisonRows(values, countries, 2020, "desc");
  assert.deepEqual(result.empty, ["Chile"]);
  assert.equal(result.rows[1].value, 0);
});

test("bar labels: zero is 0, tiny values are not shown as zero, big ones are compact", () => {
  assert.deepEqual([0, -1.234, 45123.456].map(formatValue), ["0", "-1.23", "45,123.46"]);
  assert.deepEqual([0.0012, -0.0012].map(formatValue), ["0.0012", "-0.0012"]);
  assert.equal(formatValue(83200000), "83.2M");
});

test("year, view and period are written to the address only when chosen", () => {
  const base = { mode: "compare", indicators: ["B"], countries: ["DEU"], year: null, sort: "desc", view: null, start: null, end: null };
  assert.equal(writeState(base), "?mode=compare&indicator=B&countries=DEU&sort=desc");
  const chosen = { ...base, view: "average", start: 2015, end: 2020 };
  assert.equal(writeState(chosen), "?mode=compare&indicator=B&countries=DEU&sort=desc&view=average&start=2015&end=2020");
  assert.deepEqual(read(writeState(chosen)), { ...chosen, from: null, to: null, ...PLAIN });
});

test("default period is six years ending in the default year, within the series", () => {
  assert.deepEqual(defaultPeriod(2022, 1990), [2017, 2022]);
  assert.deepEqual(defaultPeriod(2022, 2020), [2020, 2022]);
});

test("average uses available years only and needs at least half of the period", () => {
  const countries = [{ iso3: "A", name: "Austria" }, { iso3: "B", name: "Belgium" }, { iso3: "C", name: "Chile" }, { iso3: "D", name: "Denmark" }];
  const values = { A: { 2000: 0, 2001: 0, 2002: 0, 2003: 0 }, B: { 2000: 2, 2003: 4, 1999: 100 }, C: { 2001: 9 } };
  const result = averageRows(values, countries, 2000, 2003, "desc");
  assert.deepEqual(result.rows, [{ name: "Belgium", value: 3, years: 2 }, { name: "Austria", value: 0, years: 4 }]);
  assert.deepEqual(result.empty, ["Chile (1/4)", "Denmark (0/4)"]);
  assert.deepEqual(averageRows(values, countries, 2000, 2002, "name").rows.map((r) => r.name), ["Austria"]); // 1 из 3 мало
});

test("address holds any number of indicators; bad and repeated codes are dropped", () => {
  const codes = ["A", "B", "C", "D", "E"];
  const at = (search) => readState(search, codes, []).indicators;
  assert.deepEqual(at("?indicator=B"), ["B"]); // старая ссылка
  assert.deepEqual(at("?indicator=C,x,A,C,B,D,E"), ["C", "A", "B", "D", "E"]); // в таблице «Сравнения» число показателей не ограничено
  assert.match(writeState({ mode: "time", indicators: ["C", "A"], countries: [], from: 1, to: 2 }), /indicator=C,A&/);
});

test("common year is the latest with enough data in every indicator", () => {
  const a = { X: { 2020: 1, 2021: 1 }, Y: { 2020: 1, 2021: 1 } };
  const b = { X: { 2020: 1 }, Y: { 2020: 1, 2021: 1 } };
  assert.equal(commonYear([a, b]), 2020);
  assert.equal(commonYear([a]), 2021);
  assert.equal(commonYear([a, { X: { 1990: 1 } }]), null);
});

test("panels share the order of the first indicator and keep rows without data", () => {
  const countries = ["Austria", "Belgium", "Chile", "Denmark"].map((name) => ({ iso3: name[0], name }));
  const first = { A: { 2020: 1 }, C: { 2020: 5 } };
  const second = { A: { 2020: 0 }, B: { 2020: 3 } };
  const panels = alignedRows([first, second], countries, 2020, 2020, "desc");
  assert.deepEqual(panels[0].map((r) => r.name), ["Chile", "Austria", "Belgium", "Denmark"]);
  assert.deepEqual(panels[1].map((r) => [r.name, r.value]), [["Chile", null], ["Austria", 0], ["Belgium", 3], ["Denmark", null]]);
  assert.deepEqual(alignedRows([first], countries, 2020, 2020, "name")[0].map((r) => r.name[0]), ["A", "B", "C", "D"]);
});

test("in a panel, too few years give no value but keep the count", () => {
  const countries = [{ iso3: "A", name: "Austria" }];
  const [rows] = alignedRows([{ A: { 2001: 4 } }], countries, 2000, 2003, "desc");
  assert.deepEqual(rows, [{ name: "Austria", value: null, years: 1 }]);
});

// ---------- Режим «связь» ----------

const named = (n) => Array.from({ length: n }, (_, i) => ({ iso3: `C${i}`, name: `Country ${i}` }));
// Значения одного года для n стран: f(i) — значение страны i.
const oneYear = (n, f, year = 2020) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`C${i}`, { [year]: f(i) }]));
const near = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test("perfect line: r = 1, rho = 1, R² = 1, known slope and intercept", () => {
  const xs = [1, 2, 3, 4, 5];
  const ys = xs.map((x) => 3 * x + 2);
  near(pearson(xs, ys), 1);
  near(spearman(xs, ys), 1);
  const line = regression(xs, ys);
  near(line.slope, 3);
  near(line.intercept, 2);
  near(pearson(xs, ys.map((y) => -y)), -1);
});

test("no relation gives r = 0; no spread gives null, not zero", () => {
  near(pearson([1, 2, 3, 4], [1, -1, -1, 1]), 0);
  assert.equal(pearson([1, 2, 3], [5, 5, 5]), null);
  assert.equal(regression([2, 2, 2], [1, 2, 3]), null);
  assert.equal(pearson([1], [1]), null);
});

test("ranks use the average rank for equal values", () => {
  assert.deepEqual(ranks([10, 20, 20, 30]), [1, 2.5, 2.5, 4]);
  assert.deepEqual(ranks([5, 5, 5]), [2, 2, 2]);
  assert.deepEqual(ranks([3, 1, 2]), [3, 1, 2]);
});

test("spearman with ties matches a hand calculation; monotone curve gives rho = 1 but r < 1", () => {
  // ранги x: 1, 2.5, 2.5, 4; ранги y: 1, 2, 3, 4 → r = 0.9486832980505138
  near(spearman([10, 20, 20, 30], [1, 2, 3, 4]), 3 / Math.sqrt(10), 1e-12);
  const xs = [1, 2, 3, 4, 5, 6];
  const ys = xs.map((x) => x ** 3);
  near(spearman(xs, ys), 1);
  assert.ok(pearson(xs, ys) < 0.99);
});

test("relationStats: the line and coefficients appear only from 25 countries", () => {
  const line = (n) => Array.from({ length: n }, (_, i) => ({ x: i, y: 2 * i + 1 }));
  const small = relationStats(line(MIN_COUNTRIES - 1));
  assert.deepEqual([small.n, small.enough, small.stats], [24, false, null]);
  const big = relationStats(line(MIN_COUNTRIES));
  assert.equal(big.enough, true);
  near(big.stats.r, 1);
  near(big.stats.r2, 1);
  near(big.stats.slope, 2);
  near(big.stats.intercept, 1);
  // Нет разброса по Y: корреляция не определена и остаётся null.
  const flat = relationStats(Array.from({ length: MIN_COUNTRIES }, (_, i) => ({ x: i, y: 7 })));
  assert.deepEqual([flat.stats.r, flat.stats.rho, flat.stats.r2], [null, null, null]);
  near(flat.stats.slope, 0);
  assert.equal(formatStat(null), "n/a");
});

test("single year: a missing value is a missing country, a real zero is a point", () => {
  const countries = named(4);
  const vx = { C0: { 2020: 0 }, C1: { 2020: 5 }, C2: { 2020: 6 }, C3: { 2019: 1 } };
  const vy = { C0: { 2020: 0 }, C1: { 2020: 1 }, C3: { 2020: 1 } };
  const { points, missing } = singleObservations(vx, vy, countries, 2020);
  assert.deepEqual(points.map((p) => [p.iso3, p.x, p.y]), [["C0", 0, 0], ["C1", 5, 1]]);
  // C2 — нет Y, C3 — у X нет этого года.
  assert.deepEqual(missing, ["Country 2", "Country 3"]);
});

test("average: needs 5 common years, averages X and Y over the same years only", () => {
  const countries = named(3);
  const years = [2010, 2011, 2012, 2013, 2014, 2015];
  const series = (f) => Object.fromEntries(years.map((y) => [y, f(y)]));
  // C0: у X нет 2012, у Y нет 2013 → общих лет 4 (2010, 2011, 2014, 2015) → меньше 5, страна исключена.
  const x0 = series((y) => y); delete x0[2012];
  const y0 = series((y) => y * 2); delete y0[2013];
  // C1: у Y нет 2010, у X есть всё → общих лет 5 (2011–2015). Среднее X считается без 2010.
  const x1 = series((y) => y - 2000);
  const y1 = series((y) => 100); delete y1[2010];
  // C2: нули остаются данными, общих лет 6.
  const vx = { C0: x0, C1: x1, C2: series(() => 0) };
  const vy = { C0: y0, C1: y1, C2: series(() => 0) };
  const { points, missing } = averageObservations(vx, vy, countries, 2010, 2015);
  assert.deepEqual(missing, ["Country 0 (4 common years)"]);
  assert.deepEqual(points.map((p) => [p.iso3, p.years]), [["C1", 5], ["C2", 6]]);
  near(points[0].x, (11 + 12 + 13 + 14 + 15) / 5);
  near(points[0].y, 100);
  assert.deepEqual([points[1].x, points[1].y], [0, 0]);
  assert.equal(MIN_YEARS, 5);
});

test("average over a period shorter than 5 years includes nobody", () => {
  const countries = named(1);
  const v = { C0: { 2010: 1, 2011: 1, 2012: 1, 2013: 1 } };
  assert.equal(averageObservations(v, v, countries, 2010, 2013).points.length, 0);
});

test("default year: latest with at least 25 countries, else the fullest, ties go to the later year", () => {
  const countries = named(40);
  const both = (counts) => {
    // counts: год → сколько стран имеют значение
    const make = () => Object.fromEntries(countries.map(({ iso3 }, i) => [iso3,
      Object.fromEntries(Object.entries(counts).filter(([, n]) => i < n).map(([y]) => [y, i]))]));
    return [make(), make()];
  };
  const [x1, y1] = both({ 2018: 35, 2019: 26, 2020: 24 });
  assert.deepEqual(defaultRelationYear(x1, y1, countries), { year: 2019, n: 26, enough: true });
  const [x2, y2] = both({ 2018: 20, 2019: 22, 2020: 22, 2021: 10 });
  assert.deepEqual(defaultRelationYear(x2, y2, countries), { year: 2020, n: 22, enough: false });
  assert.deepEqual(defaultRelationYear({}, {}, countries), { year: null, n: 0, enough: false });
  // Нужны оба значения: X есть у 40, Y у 20 стран → в год попадают только 20.
  const onlyX = oneYear(40, () => 1);
  assert.equal(jointCounts(onlyX, oneYear(20, () => 1), countries).get(2020), 20);
});

test("exactly 25 countries is enough, 24 is not (through the real observation chain)", () => {
  assert.equal(MIN_COUNTRIES, 25);
  for (const [n, enough] of [[24, false], [25, true]]) {
    const countries = named(40);
    const { points } = singleObservations(oneYear(n, (i) => i), oneYear(n, (i) => i * 2), countries, 2020);
    assert.equal(relationStats(points).enough, enough);
  }
});

test("threshold 24 / 25 holds in both scopes (All / Selected) and for both period variants", () => {
  const years = [2010, 2011, 2012, 2013, 2014, 2015];
  const countries = named(40);
  const series = (n, factor, only = years) => Object.fromEntries(countries.slice(0, n).map(({ iso3 }, i) => [iso3,
    Object.fromEntries(only.map((year) => [year, (i + 1) * factor + year % 7]))]));
  for (const [n, enough] of [[24, false], [25, true]]) {
    const [vx, vy] = [series(n, 1), series(n, 3)];
    // «All countries with data»: пул — все страны; «Selected»: пул — выбранные (здесь столько же, сколько стран с данными)
    const chosen = new Set(countries.slice(0, n).map((c) => c.iso3));
    for (const scope of ["all", "selected"]) {
      const pool = relationCountries(countries, chosen, scope);
      const single = singleObservations(vx, vy, pool, 2012).points;
      assert.equal(single.length, n, scope);
      assert.equal(relationStats(single).enough, enough, `single ${scope} ${n}`);
      for (const fn of [averageObservations, averageOwnObservations]) {
        const avg = fn(vx, vy, pool, 2010, 2015).points;
        assert.equal(avg.length, n, `${fn.name} ${scope}`);
        assert.equal(relationStats(avg).enough, enough, `${fn.name} ${scope} ${n}`);
      }
    }
    // «Selected» с меньшим выбором: данные есть у n стран, но выбрано на одну меньше → порог не достигнут
    const fewer = new Set([...chosen].slice(0, n - 1));
    const poolFewer = relationCountries(countries, fewer, "selected");
    assert.equal(relationStats(singleObservations(vx, vy, poolFewer, 2012).points).enough, n - 1 >= 25);
  }
});

test("ordinal scales are taken from indicator metadata, not from a name list", () => {
  const list = [
    { code: "A", type: "relative" },
    { code: "Level", type: "ordinal" },
    { code: "B", type: "index" },
    { code: "Anything", type: "ordinal" },
  ];
  assert.equal(isOrdinal(list[1]), true);
  assert.deepEqual(relationCodes(list), ["A", "B"]);
});

test("axes pair: never the same indicator twice, ordinal ones are skipped, gaps are filled", () => {
  const allowed = ["A", "B", "C"];
  assert.deepEqual(relationPair(["B", "A", "C"], allowed, ["C", "A"]), ["B", "A"]);
  assert.deepEqual(relationPair(["B"], allowed, ["B", "C"]), ["B", "C"]);
  assert.deepEqual(relationPair(["Level", "B", "B"], allowed, ["A"]), ["B", "A"]);
  assert.deepEqual(relationPair(["Level"], allowed, ["Z"]), ["A", "B"]);
});

test("relation address: x, y, view, year and period; only user choices are written", () => {
  const codes = ["A.1", "B", "C"];
  const readRel = (search) => readState(search, codes, ["DEU", "FRA"], ["A.1", "B"]);
  const base = { mode: "relation", indicators: ["A.1", "B"], countries: ["DEU"], from: null, to: null, sort: null,
    view: null, year: null, start: null, end: null, ...PLAIN };
  assert.equal(writeState(base), "?mode=relation&x=A.1&y=B&countries=DEU");
  assert.deepEqual(readRel(writeState(base)), base);
  const chosen = { ...base, view: "average", start: 2012, end: 2018, countries: [] };
  assert.equal(writeState(chosen), "?mode=relation&x=A.1&y=B&countries=&view=average&start=2012&end=2018");
  assert.deepEqual(readRel(writeState(chosen)), chosen);
  assert.equal(readRel(writeState({ ...base, view: "single", year: 2020 })).year, 2020);
  // Нельзя один показатель в обеих осях; нельзя показатель, не пригодный для связи.
  assert.deepEqual(readRel("?mode=relation&x=B&y=B").indicators, ["B"]);
  assert.deepEqual(readRel("?mode=relation&x=C&y=B").indicators, ["B"]);
  assert.equal(readRel("?mode=relation&x=C&y=zzz").indicators, null);
  // В других режимах параметр indicator работает как раньше.
  assert.deepEqual(readRel("?mode=compare&indicator=C,B&x=A.1").indicators, ["C", "B"]);
});

test("coordinate and coefficient formatting: big values have no fraction, n/a is not zero", () => {
  assert.equal(formatCoordinate(45123.678), "45,124");
  assert.equal(formatCoordinate(83196078), "83,196,078");
  assert.equal(formatCoordinate(7.456), "7.46");
  assert.equal(formatCoordinate(0), "0");
  assert.equal(formatStat(0.81234), "0.8123");
  assert.equal(formatStat(0.00031014), "0.0003101");
  assert.equal(formatStat(1234.5678), "1,235");
});

// ---------- Таблица со статистикой и CSV ----------

test("statistics: odd and even count, median of two middle values", () => {
  const odd = describe([5, 1, 3]);
  assert.deepEqual([odd.n, odd.mean, odd.median, odd.min, odd.max], [3, 3, 3, 1, 5]);
  near(odd.sd, 2);
  const even = describe([4, 1, 3, 2]);
  assert.deepEqual([even.n, even.mean, even.median, even.min, even.max], [4, 2.5, 2.5, 1, 4]);
  near(even.sd, Math.sqrt(5 / 3)); // делитель n − 1
});

test("statistics: n = 1 has no SD, n = 2 has one, empty has nothing", () => {
  assert.deepEqual(describe([7]), { n: 1, mean: 7, median: 7, sd: null, min: 7, max: 7 });
  near(describe([1, 3]).sd, Math.SQRT2);
  assert.deepEqual(describe([]), { n: 0, mean: null, median: null, sd: null, min: null, max: null });
  assert.deepEqual(describe([null, undefined]).n, 0);
});

test("statistics: gaps are skipped, a real zero counts", () => {
  const s = describe([0, null, 2, undefined, 4]);
  assert.deepEqual([s.n, s.mean, s.median, s.min], [3, 2, 2, 0]);
});

test("ordinal scale keeps only n, median, min, max", () => {
  const s = statsFor([1, 2, 2, 5], true);
  assert.deepEqual([s.n, s.mean, s.sd, s.median, s.min, s.max], [4, null, null, 2, 1, 5]);
  assert.deepEqual(statColumns(true), ["n", "median", "min", "max"]);
  assert.deepEqual(statColumns(false), ["n", "mean", "median", "sd", "min", "max"]);
  assert.equal(statsFor([1, 2, 4], false).mean, 7 / 3);
});

test("statistics cells: unit in header, no unit for n, big numbers whole, missing is a dash", () => {
  assert.equal(statHeader("n", "% of GDP"), "n");
  assert.equal(statHeader("sd", "% of GDP"), "SD (% of GDP)");
  const s = describe([40000.4, 50000.6]);
  assert.equal(statCell("mean", s), "45,001");
  assert.equal(statCell("n", s), "2");
  assert.equal(statCell("sd", describe([1])), "–");
});

test("csv field quoting: comma, quote and line break; empty for missing", () => {
  assert.equal(csvField(null), "");
  assert.equal(csvField(undefined), "");
  assert.equal(csvField(0), "0");
  assert.equal(csvField("a,b"), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField("two\nlines"), '"two\nlines"');
  assert.equal(csvField("plain"), "plain");
  assert.equal(csvField(0.1 + 0.2), "0.30000000000000004"); // полная точность, точка
});

const item = (code, name = code, unit = "u") => ({ code, name, unit, source: "Src", license: "Lic" });

test("csv file: BOM, header, CRLF, empty cell for a gap and a real zero stays 0", () => {
  const countries = [{ iso3: "AAA", name: "Aland, Isles" }];
  const rows = csvRowsTimeSeries(item("X", 'Rate, "total"'), { AAA: { 2000: 0, 2002: 1.5 } }, countries, [2000, 2001, 2002]);
  const text = toCsv(rows);
  assert.equal(text.charCodeAt(0), 0xfeff);
  const lines = text.slice(1).split("\r\n");
  assert.equal(lines[0], CSV_COLUMNS.join(","));
  assert.equal(lines[1], 'AAA,"Aland, Isles",2000,X,"Rate, ""total""",0,none,,u,Src,Lic,');
  assert.equal(lines[2], 'AAA,"Aland, Isles",2001,X,"Rate, ""total""",,none,,u,Src,Lic,'); // пропуск — пусто
  assert.equal(lines[4], ""); // файл кончается CRLF
  assert.equal(lines.length, 5);
});

test("csv compare: single year has empty years_used; period shows 2014–2019 and 5/6, mean is not rounded", () => {
  const countries = [{ iso3: "AAA", name: "A" }, { iso3: "BBB", name: "B" }];
  const years = [2014, 2015, 2016, 2017, 2018, 2019];
  const aaa = Object.fromEntries(years.slice(0, 5).map((y, i) => [y, i + 0.1]));
  const values = { AAA: aaa, BBB: { 2019: 3 } };
  const one = csvRowsCompare([item("X")], [values], countries, 2019, 2019, "name", false);
  assert.deepEqual(one.map((r) => [r.country_code, r.year, r.value, r.years_used]), [["AAA", 2019, null, ""], ["BBB", 2019, 3, ""]]);
  const avg = csvRowsCompare([item("X")], [values], countries, 2014, 2019, "name", true);
  assert.deepEqual(avg.map((r) => [r.year, r.years_used]), [["2014–2019", "5/6"], ["2014–2019", "1/6"]]);
  assert.equal(avg[0].value, (0.1 + 1.1 + 2.1 + 3.1 + 4.1) / 5);
  assert.equal(avg[1].value, null); // меньше половины лет — пропуск, не ноль
  // Несколько показателей: строка на страну и показатель.
  const multi = csvRowsCompare([item("X"), item("Z")], [values, values], countries, 2019, 2019, "name", false);
  assert.deepEqual(multi.map((r) => r.indicator_code), ["X", "X", "Z", "Z"]);
});

test("csv relation: two rows per country, X then Y, shared year or period", () => {
  const points = [{ iso3: "AAA", name: "A", x: 1, y: 2, years: 5 }, { iso3: "BBB", name: "B", x: 3, y: 0, years: 6 }];
  const single = csvRowsRelation([item("X"), item("Y")], points, 2020);
  assert.deepEqual(single.map((r) => [r.country_code, r.indicator_code, r.year, r.value, r.years_used]), [
    ["AAA", "X", 2020, 1, ""], ["AAA", "Y", 2020, 2, ""], ["BBB", "X", 2020, 3, ""], ["BBB", "Y", 2020, 0, ""],
  ]);
  const avg = csvRowsRelation([item("X"), item("Y")], points, 2019, 2014, 2019);
  assert.deepEqual(avg.map((r) => [r.year, r.years_used]).slice(0, 2), [["2014–2019", "5/6"], ["2014–2019", "5/6"]]);
});

// ---------- Преобразования ----------

const nations = [{ iso3: "A", name: "Austria" }, { iso3: "B", name: "Belgium" }, { iso3: "C", name: "Chile" }];

test("index: base year is 100, others are value / base × 100, a gap stays a gap", () => {
  const r = transformedSeries({ 2000: 50, 2001: 75, 2003: 100 }, [2000, 2001, 2002, 2003], "index", 2000);
  assert.deepEqual(r.data, [100, 150, null, 200]);
  assert.equal(r.excluded, null);
});

test("index: a country without the base value or with zero base is excluded, not turned into zeros", () => {
  const years = [2000, 2001];
  const noBase = transformedSeries({ 2001: 5 }, years, "index", 2000);
  assert.deepEqual(noBase.data, [null, null]);
  assert.equal(noBase.excluded, "no value in the base year");
  const zero = transformedSeries({ 2000: 0, 2001: 5 }, years, "index", 2000);
  assert.deepEqual(zero.data, [null, null]);
  assert.equal(zero.excluded, "base value is 0");
  assert.equal(transformedSeries({ 2000: -1, 2001: 5 }, years, "index", 2000).excluded, "base value is negative");
  // Нулевое значение не в базе — обычное значение: индекс 0.
  assert.deepEqual(transformedSeries({ 2000: 4, 2001: 0 }, years, "index", 2000).data, [100, 0]);
});

test("default base year: first year where everyone has data, else the year with most countries", () => {
  const values = { A: { 2000: 1, 2001: 1, 2002: 1 }, B: { 2001: 1, 2002: 1 }, C: { 2002: 1 } };
  assert.equal(defaultBaseYear(values, nations, [2000, 2001, 2002]), 2002);
  // Все три вместе нигде не встречаются: берётся год, где больше всего стран (при равенстве ранний).
  const apart = { A: { 2000: 1, 2001: 1 }, B: { 2001: 1 }, C: { 2002: 1 } };
  assert.equal(defaultBaseYear(apart, nations, [2000, 2001, 2002]), 2001);
  assert.equal(defaultBaseYear({}, nations, [2000, 2001]), null);
  assert.equal(defaultBaseYear({ A: { 1999: 3 } }, [nations[0]], [2000, 2001]), null); // данные вне диапазона не считаются
  assert.equal(defaultBaseYear({ A: { 2000: 0 } }, [nations[0]], [2000]), 2000); // ноль — значение
});

test("annual change: neighbouring years only, relative percent", () => {
  const r = transformedSeries({ 2000: 100, 2001: 110, 2002: 99 }, [2000, 2001, 2002], "change");
  assert.equal(r.data[0], null); // первый год ряда значения не имеет
  assert.ok(Math.abs(r.data[1] - 10) < 1e-12);
  assert.ok(Math.abs(r.data[2] - -10) < 1e-12);
  // Доля 2% → 3% — это +50% относительно, а не +1 п.п.
  assert.ok(Math.abs(transformedSeries({ 1: 2, 2: 3 }, [2], "change").data[0] - 50) < 1e-12);
});

test("annual change: a missing year makes gaps on both sides, nothing is interpolated", () => {
  const r = transformedSeries({ 2000: 10, 2002: 20, 2003: 30 }, [2000, 2001, 2002, 2003], "change");
  assert.deepEqual(r.data, [null, null, null, 50]);
});

test("annual change: zero previous value gives a gap, negative previous too; zero current is -100%", () => {
  assert.deepEqual(transformedSeries({ 2000: 0, 2001: 5 }, [2001], "change").data, [null]);
  assert.deepEqual(transformedSeries({ 2000: -2, 2001: 5 }, [2001], "change").data, [null]);
  assert.deepEqual(transformedSeries({ 2000: 5, 2001: 0 }, [2001], "change").data, [-100]);
  // Предыдущий год может лежать до начала показанного диапазона.
  assert.deepEqual(transformedSeries({ 1999: 50, 2000: 100 }, [2000], "change").data, [100]);
});

test("no transform returns the values as they are, gaps stay null", () => {
  assert.deepEqual(transformedSeries({ 2000: 0, 2002: 5 }, [2000, 2001, 2002], "none").data, [0, null, 5]);
});

test("transformations are off for ordinal scales and for indicators with negative values", () => {
  const values = { A: { 2000: 1, 2001: 2 } };
  assert.equal(transformStatus({ type: "relative" }, values).ok, true);
  const ordinal = transformStatus({ type: "ordinal" }, values);
  assert.equal(ordinal.ok, false);
  assert.match(ordinal.reason, /ordinal/);
  const negative = transformStatus({ type: "index" }, { A: { 2000: -0.1 } });
  assert.equal(negative.ok, false);
  assert.match(negative.reason, /negative/);
  // Нулевые значения показатель не отключают.
  assert.equal(transformStatus({ type: "relative" }, { A: { 2000: 0 } }).ok, true);
  assert.equal(hasNegative({ A: { 2000: 0 }, B: {} }), false);
  // Недоступное превращается в none / linear.
  assert.deepEqual(effectiveSettings("index", "log", negative), { transform: "none", scale: "linear" });
});

test("log scale: values ≤ 0 are hidden and counted; not allowed together with annual change", () => {
  const r = hideNonPositive([5, 0, null, -3, 2]);
  assert.deepEqual(r.data, [5, null, null, null, 2]);
  assert.equal(r.hidden, 2); // null — не скрытая точка, а пропуск
  const ok = { ok: true, reason: "" };
  assert.deepEqual(effectiveSettings("none", "log", ok), { transform: "none", scale: "log" });
  assert.deepEqual(effectiveSettings("index", "log", ok), { transform: "index", scale: "log" });
  assert.deepEqual(effectiveSettings("change", "log", ok), { transform: "change", scale: "linear" });
  // Нулевое значение индекса (ряд упал до нуля) на лог-шкале скрывается.
  assert.equal(hideNonPositive(transformedSeries({ 2000: 4, 2001: 0 }, [2000, 2001], "index", 2000).data).hidden, 1);
});

test("axis labels and CSV transform codes", () => {
  assert.equal(transformLabel("index", 2005, "%"), "Index (2005 = 100)");
  assert.equal(transformLabel("change", null, "%"), "Change vs previous year, %");
  assert.equal(transformLabel("diff", null, "% of GDP"), "Change vs previous year (% of GDP)");
  assert.equal(transformLabel("none", null, "% of GDP"), "% of GDP");
  assert.deepEqual([["none", null], ["index", 2005], ["change", null], ["diff", null]].map((a) => transformCode(...a)),
    ["none", "index_base_2005", "annual_change_pct", "annual_change_abs"]);
});

test("address: transform, base and scale round trip; defaults are not written", () => {
  const time = { mode: "time", indicators: ["A.1"], countries: ["DEU"], from: 2000, to: 2010, year: null, sort: null, view: null, start: null, end: null };
  assert.equal(writeState({ ...time, ...PLAIN }), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010");
  const index = { ...time, transform: "index", base: 2005, scale: "log" };
  assert.equal(writeState(index), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&transform=index&base=2005&scale=log");
  assert.deepEqual(read(writeState(index)), index);
  // База не выбрана пользователем — в адрес не пишется.
  assert.equal(writeState({ ...index, base: null }), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&transform=index&scale=log");
  const change = { ...time, transform: "change", base: null, scale: "linear" };
  assert.equal(writeState(change), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&transform=change");
  assert.deepEqual(read(writeState(change)), change);
  // Годовое изменение и лог-шкала вместе невозможны; base без index и мусор отбрасываются.
  assert.equal(read("?transform=change&scale=log").scale, "linear");
  assert.equal(writeState({ ...change, scale: "log" }).includes("scale"), false);
  assert.equal(read("?transform=change&base=2000").base, null);
  assert.equal(read("?transform=index&base=abc").base, null);
  assert.equal(read("?transform=zzz&scale=lin").transform, "none");
});

test("address: transform parameters do not break other modes", () => {
  const stale = "&transform=index&base=2000&scale=log";
  for (const search of [`?mode=compare&indicator=B&countries=DEU&sort=desc${stale}`, `?mode=relation&x=A.1&y=B&countries=DEU${stale}`]) {
    const state = readState(search, ["A.1", "B"], ["DEU"], ["A.1", "B"]);
    assert.deepEqual([state.transform, state.base, state.scale], ["none", null, "linear"]);
  }
  const compare = { mode: "compare", indicators: ["B"], countries: ["DEU"], sort: "desc", transform: "index", base: 2000, scale: "log" };
  assert.equal(writeState(compare), "?mode=compare&indicator=B&countries=DEU&sort=desc");
  const relation = { mode: "relation", indicators: ["A.1", "B"], countries: ["DEU"], transform: "change", scale: "log" };
  assert.equal(writeState(relation), "?mode=relation&x=A.1&y=B&countries=DEU");
});

test("csv time series with a transform: value stays original, new columns are filled", () => {
  const country = [{ iso3: "AAA", name: "A" }];
  const values = { AAA: { 2000: 50, 2001: 100 } };
  const years = [2000, 2001, 2002];
  const cols = (rows) => rows.map((r) => [r.year, r.value, r.transform, r.value_transformed]);
  assert.deepEqual(cols(csvRowsTimeSeries(item("X"), values, country, years)),
    [[2000, 50, "none", null], [2001, 100, "none", null], [2002, null, "none", null]]);
  assert.deepEqual(cols(csvRowsTimeSeries(item("X"), values, country, years, "index", 2000)),
    [[2000, 50, "index_base_2000", 100], [2001, 100, "index_base_2000", 200], [2002, null, "index_base_2000", null]]);
  assert.deepEqual(cols(csvRowsTimeSeries(item("X"), values, country, years, "change")),
    [[2000, 50, "annual_change_pct", null], [2001, 100, "annual_change_pct", 100], [2002, null, "annual_change_pct", null]]);
  // Страна без базы: исходные значения остаются, преобразованных нет.
  const lost = csvRowsTimeSeries(item("X"), { AAA: { 2001: 100 } }, country, years, "index", 2000);
  assert.deepEqual(lost.map((r) => [r.value, r.value_transformed]), [[null, null], [100, null], [null, null]]);
  // Новые колонки есть в заголовке файла и в строках режимов без преобразований.
  const header = toCsv([]).slice(1).split("\r\n")[0].split(",");
  assert.deepEqual(header.slice(5, 8), ["value", "transform", "value_transformed"]);
  assert.deepEqual(csvRowsRelation([item("X"), item("Y")], [{ iso3: "A", name: "A", x: 1, y: 2, years: 1 }], 2020).map((r) => [r.transform, r.value_transformed]),
    [["none", null], ["none", null]]);
  // В файле пустая ячейка для value_transformed при transform = none.
  const line = toCsv(csvRowsTimeSeries(item("X"), values, country, [2000])).slice(1).split("\r\n")[1];
  assert.equal(line, "AAA,A,2000,X,X,50,none,,u,Src,Lic,");
});

test("period average is off when any selected indicator is an ordinal scale", () => {
  assert.equal(averageStatus([{ type: "relative" }, { type: "index" }]).ok, true);
  assert.equal(averageStatus([]).ok, true);
  const off = averageStatus([{ type: "relative" }, { type: "ordinal" }]);
  assert.equal(off.ok, false);
  assert.match(off.reason, /ordinal/);
});

// ---------- «Связь»: среднее по своим годам ----------

const two = [{ iso3: "AAA", name: "A" }, { iso3: "BBB", name: "B" }, { iso3: "CCC", name: "C" }];

test("own years: X and Y are averaged each over its own years inside the period", () => {
  const x = { AAA: { 2000: 100, 2001: 1, 2002: 2, 2003: 3 } };
  const y = { AAA: { 2003: 10, 2004: 20, 2005: 30, 2006: 40, 2010: 999 } };
  const { points, missing } = averageOwnObservations(x, y, two.slice(0, 1), 2001, 2006);
  assert.deepEqual(points, [{ iso3: "AAA", name: "A", x: 2, y: 25, yearsX: [2001, 2002, 2003], yearsY: [2003, 2004, 2005, 2006] }]);
  assert.deepEqual(missing, []);
});

test("own years: each indicator needs at least 3 years; zero counts, missing years do not", () => {
  assert.equal(MIN_OWN_YEARS, 3);
  const x = { AAA: { 2000: 0, 2001: 0, 2002: 0 }, BBB: { 2000: 1, 2001: 1 } };
  const y = { AAA: { 2003: 5, 2004: 5, 2005: 5 }, BBB: { 2000: 1, 2001: 1, 2002: 1 } };
  const { points, missing } = averageOwnObservations(x, y, two, 2000, 2005);
  assert.deepEqual(points.map((p) => [p.iso3, p.x, p.y]), [["AAA", 0, 5]]);
  assert.deepEqual(missing, ["B (X: 2, Y: 3 years)", "C"]);
});

test("years are shown as ranges", () => {
  assert.equal(formatYears([2003, 2004, 2005, 2007, 2009, 2010]), "2003–2005, 2007, 2009–2010");
  assert.equal(formatYears([2012]), "2012");
});

test("own years in the address: only relation with period average; strict adds nothing", () => {
  const readRel = (s) => readState(s, ["A.1", "B"], ["DEU"], ["A.1", "B"]);
  const state = { mode: "relation", indicators: ["A.1", "B"], countries: ["DEU"], view: "average", start: 2003, end: 2018 };
  const strict = "?mode=relation&x=A.1&y=B&countries=DEU&view=average&start=2003&end=2018";
  assert.equal(writeState(state), strict);
  assert.equal(writeState({ ...state, avg: "common" }), strict);
  assert.equal(writeState({ ...state, avg: "own" }), `${strict}&avg=own`);
  assert.equal(readRel(`${strict}&avg=own`).avg, "own");
  assert.equal("avg" in readRel(strict), false);
  assert.equal("avg" in readRel(`${strict}&avg=zzz`), false);
  assert.equal("avg" in readRel("?mode=relation&x=A.1&y=B&avg=own"), false); // один год
  assert.equal("avg" in readRel("?mode=compare&indicator=B&view=average&avg=own"), false);
  assert.equal(writeState({ ...state, view: null, start: null, end: null, avg: "own" }), "?mode=relation&x=A.1&y=B&countries=DEU");
});

test("csv relation with own years: each row lists its own years and the averaging method", () => {
  const item = (code) => ({ code, name: code, unit: "u", source: "s", license: "l" });
  const points = [{ iso3: "AAA", name: "A", x: 1, y: 2, yearsX: [2003, 2004, 2005], yearsY: [2006, 2009, 2012] }];
  const rows = csvRowsRelation([item("X"), item("Y")], points, null, 2003, 2018, "own");
  assert.deepEqual(rows.map((r) => [r.year, r.years_used, r.averaging]),
    [["2003–2018", "2003–2005", "own_years"], ["2003–2018", "2006, 2009, 2012", "own_years"]]);
  const text = toCsv(rows, [...CSV_COLUMNS, "averaging"]);
  assert.ok(text.split("\r\n")[0].endsWith(",years_used,averaging"));
  assert.ok(text.includes('"2006, 2009, 2012",own_years'));
  // Строгий способ: колонки и значения прежние.
  const strict = csvRowsRelation([item("X"), item("Y")], [{ iso3: "AAA", name: "A", x: 1, y: 2, years: 5 }], null, 2014, 2019);
  assert.equal("averaging" in strict[0], false);
  assert.equal(toCsv(strict).split("\r\n")[0], `﻿${CSV_COLUMNS.join(",")}`);
});

test("own years: countries with the same constant value share one rank, whatever the number of years", () => {
  const v = 0.16083953579797275;
  const flat = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [2000 + i, v]));
  const countries = Array.from({ length: 14 }, (_, i) => ({ iso3: `C${i}`, name: `C${i}` }));
  const x = Object.fromEntries(countries.map((c, i) => [c.iso3, flat(i + 3)]));
  const { points } = averageOwnObservations(x, x, countries, 2000, 2020);
  assert.deepEqual(ranks(points.map((p) => p.x)), countries.map(() => 7.5));
});

test("Spearman: values equal up to rounding share one rank", () => {
  // 0.1 + 0.2 = 0.30000000000000004, то есть по сути 0.3.
  assert.deepEqual(ranks([0.1 + 0.2, 1, 0.3]), [1.5, 3, 1.5]);
  assert.deepEqual(ranks([0.3, 1, 0.1 + 0.2]), [1.5, 3, 1.5]);
  assert.equal(spearman([0.1 + 0.2, 0.3, 1], [1, 2, 3]), spearman([0.3, 0.3, 1], [1, 2, 3]));
  // Около нуля допуск абсолютный; настоящие различия, даже маленькие, остаются.
  assert.deepEqual(ranks([0.1 + 0.2 - 0.3, 0]), [1.5, 1.5]);
  assert.deepEqual(ranks([1e-12, 0, 2e-12]), [2, 1, 3]);
  assert.deepEqual(ranks([1000000.001, 1000000]), [2, 1]);
});

test("compare without an indicator in the address works: no indicator, empty list written and read back", () => {
  const state = read("?mode=compare");
  assert.equal(state.mode, "compare");
  assert.equal(state.indicators, null);
  const search = writeState({ mode: "compare", indicators: [], countries: ["DEU"], from: 2000, to: 2010, sort: "desc" });
  assert.equal(search, "?mode=compare&indicator=&countries=DEU&sort=desc");
  assert.equal(read(search).indicators, null);
  assert.deepEqual(read(search).countries, ["DEU"]);
  // неизвестный код тоже даёт пустой выбор, а не ошибку
  assert.equal(read("?mode=compare&indicator=ZZZ").indicators, null);
});

test("time series display (chart or table) is kept in the address; the default chart is not written", () => {
  const time = { mode: "time", indicators: ["A.1"], countries: ["DEU"], from: 2000, to: 2010, year: null, sort: null, start: null, end: null, ...PLAIN };
  assert.equal(writeState({ ...time, view: null }), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010");
  assert.equal(writeState({ ...time, view: "chart" }), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010");
  assert.equal(writeState({ ...time, view: "table" }), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&view=table");
  assert.deepEqual(read(writeState({ ...time, view: "table" })), { ...time, view: "table" });
  assert.equal(read("?mode=time&view=chart").view, "chart");
  // «single» и «average» — для сравнения и связи; в динамике они не нужны, а «table» не нужен им
  assert.equal(read("?mode=time&view=average").view, null);
  assert.equal(read("?mode=compare&view=table").view, null);
  assert.equal(read("?mode=compare&view=average").view, "average");
});

test("time table: year rows, country columns, gaps stay null, transformed values like the chart", () => {
  const countries = [{ iso3: "DEU" }, { iso3: "POL" }];
  const values = { DEU: { 2000: 2, 2001: 4, 2003: 8 }, POL: { 2001: 5 } };
  assert.deepEqual(timeTableRows(values, countries, [2000, 2001, 2002, 2003]), [[2000, 2, null], [2001, 4, 5], [2002, null, null], [2003, 8, null]]);
  assert.deepEqual(timeTableRows(values, countries, [2000, 2001, 2002, 2003], "change"), [[2000, null, null], [2001, 100, null], [2002, null, null], [2003, null, null]]);
  assert.deepEqual(timeTableRows(values, [], [2000]), [[2000]]);
});

// Страны с данными по обоим показателям: x от 0 до 39, y = 2x (линия точная) у первых 20, у остальных y = 100 − x (другая зависимость)
const world = Array.from({ length: 40 }, (_, i) => ({ iso3: `C${i}`, name: `Country ${i}` }));
const worldX = Object.fromEntries(world.map(({ iso3 }, i) => [iso3, { 2020: i }]));
const worldY = Object.fromEntries(world.map(({ iso3 }, i) => [iso3, { 2020: i < 20 ? 2 * i : 100 - i }]));

test("Relationship scope: all countries with data, or only the selected ones; the selection changes points and statistics", () => {
  const all = relationCountries(world, new Set(["C1", "C2"]), "all");
  assert.equal(all.length, 40);
  const picked = new Set(world.slice(0, 35).map((c) => c.iso3));
  const some = relationCountries(world, picked, "selected");
  assert.equal(some.length, 35);
  assert.deepEqual(some.map((c) => c.iso3), world.slice(0, 35).map((c) => c.iso3));
  const statsAll = relationStats(singleObservations(worldX, worldY, all, 2020).points);
  const statsSome = relationStats(singleObservations(worldX, worldY, some, 2020).points);
  assert.equal(statsAll.n, 40);
  assert.equal(statsSome.n, 35);
  assert.ok(statsAll.enough && statsSome.enough);
  assert.notEqual(statsAll.stats.slope, statsSome.stats.slope); // выбор меняет линию
  assert.notEqual(statsAll.stats.r, statsSome.stats.r);
});

test("Relationship scope: fewer selected countries than the threshold give points without statistics", () => {
  const few = relationCountries(world, new Set(["C0", "C5", "C9"]), "selected");
  const { points, missing } = singleObservations(worldX, worldY, few, 2020);
  assert.equal(points.length, 3);
  assert.deepEqual(missing, []);
  const { n, enough, stats } = relationStats(points);
  assert.deepEqual([n, enough, stats], [3, false, null]);
  assert.equal(relationCountries(world, new Set(), "selected").length, 0);
  // страна без данных среди выбранных попадает в missing, а не в точки
  const gap = singleObservations({ ...worldX, C0: {} }, worldY, few, 2020);
  assert.deepEqual([gap.points.length, gap.missing], [2, ["Country 0"]]);
});

test("Relationship address: scope=selected is written and read back; all is the default and is not written", () => {
  const codes = ["A.1", "B"];
  const base = { mode: "relation", indicators: ["A.1", "B"], countries: ["DEU"], from: null, to: null, sort: null, view: null, year: null, start: null, end: null, ...PLAIN };
  const readRel = (search) => readState(search, codes, ["DEU", "FRA"], codes);
  assert.equal(writeState({ ...base, scope: "all" }), "?mode=relation&x=A.1&y=B&countries=DEU");
  assert.equal(writeState({ ...base, scope: "selected" }), "?mode=relation&x=A.1&y=B&countries=DEU&scope=selected");
  assert.deepEqual(readRel(writeState({ ...base, scope: "selected" })), { ...base, scope: "selected" });
  assert.deepEqual(readRel(writeState(base)), base);
  assert.equal(readRel("?mode=relation&x=A.1&y=B&scope=zzz").scope, undefined);
  assert.equal(readState("?mode=compare&indicator=A.1&scope=selected", codes, []).scope, undefined);
});

test("Relationship title names both indicators and the year or period", () => {
  const x = { name: "GDP per capita" };
  const y = { name: "Life expectancy" };
  assert.equal(relationTitle(x, y, "2019"), "Life expectancy vs GDP per capita, 2019");
  assert.equal(relationTitle(x, y, "2012–2018, period average"), "Life expectancy vs GDP per capita, 2012–2018, period average");
});

test("change vs previous year, absolute: only neighbouring years with both values, otherwise a gap", () => {
  const years = [2000, 2001, 2002, 2003, 2004];
  // 2002 пропущен: разность за 2002 и 2003 не считается (нельзя перешагнуть пропуск); ноль — это значение
  const data = transformedSeries({ 2000: 10, 2001: 12, 2003: 0, 2004: 3 }, years, "diff").data;
  assert.deepEqual(data, [null, 2, null, null, 3]);
  assert.deepEqual(transformedSeries({ 2000: 0, 2001: -1.5 }, [2000, 2001], "diff").data, [null, -1.5]);
  assert.deepEqual(transformedSeries(undefined, years, "diff").data, [null, null, null, null, null]);
  // процент по тому же ряду: нулевое предыдущее значение даёт пропуск
  assert.deepEqual(transformedSeries({ 2000: 0, 2001: 5 }, [2000, 2001], "change").data, [null, null]);
});

test("change vs previous year is available for negative indicators in absolute form only; ordinal scales have none", () => {
  const negative = transformStatus({ type: "index" }, { A: { 2000: -0.1 } });
  const ok = { ok: true, reason: "" };
  assert.equal(diffStatus({ type: "index" }).ok, true);
  assert.equal(diffStatus({ type: "ordinal" }).ok, false);
  const diff = diffStatus({ type: "index" });
  assert.deepEqual(effectiveSettings("diff", "log", negative, diff), { transform: "diff", scale: "linear" });
  assert.deepEqual(effectiveSettings("change", "linear", negative, diff), { transform: "none", scale: "linear" });
  assert.deepEqual(effectiveSettings("diff", "log", ok, diffStatus({ type: "relative" })), { transform: "diff", scale: "linear" });
  assert.deepEqual(effectiveSettings("diff", "linear", ok, diffStatus({ type: "ordinal" })), { transform: "none", scale: "linear" });
});

test("address: diff transform, trend, statistics view, metric and chart view round trip; defaults are not written", () => {
  const time = { mode: "time", indicators: ["A.1"], countries: ["DEU"], from: 2000, to: 2010, year: null, sort: null, start: null, end: null, view: null };
  const diff = { ...time, transform: "diff", base: null, scale: "linear" };
  assert.equal(writeState(diff), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&transform=diff");
  assert.deepEqual(read(writeState(diff)), diff);
  assert.equal(read("?transform=diff&scale=log").scale, "linear");
  assert.equal(writeState({ ...diff, scale: "log" }).includes("scale"), false);
  const trend = { ...time, ...PLAIN, trend: true };
  assert.equal(writeState(trend), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&trend=1");
  assert.deepEqual(read(writeState(trend)), trend);
  assert.equal(read("?mode=compare&indicator=A.1&trend=1").trend, undefined);
  // Mean и Median — отдельные флажки, в адресе mean=1 и median=1, только в «динамике»
  const centre = { ...time, ...PLAIN, mean: true, median: true };
  assert.equal(writeState(centre), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&mean=1&median=1");
  assert.deepEqual(read(writeState(centre)), centre);
  assert.equal(writeState({ ...time, ...PLAIN, mean: true }).includes("median"), false);
  assert.equal(read("?mode=compare&indicator=A.1&mean=1").mean, undefined);
  const stats = { ...time, ...PLAIN, view: "stats", metric: "cagr", statview: "chart" };
  assert.equal(writeState(stats), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&view=stats&metric=cagr&statview=chart");
  assert.deepEqual(read(writeState(stats)), stats);
  assert.equal(writeState({ ...stats, metric: null, statview: "table" }), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&view=stats");
  assert.equal(read("?mode=time&view=stats&metric=zzz").metric, undefined);
  // «+»: дополнительные колонки статистики — extra=1, только в режиме статистики
  const extra = { ...time, ...PLAIN, view: "stats", extra: true };
  assert.equal(writeState(extra), "?mode=time&indicator=A.1&countries=DEU&from=2000&to=2010&view=stats&extra=1");
  assert.deepEqual(read(writeState(extra)), extra);
  assert.equal(writeState({ ...time, ...PLAIN, extra: true }).includes("extra"), false);
  assert.equal(read("?mode=time&extra=1").extra, undefined);
  // метрика без режима статистики и в «связи» игнорируется
  assert.equal(read("?mode=time&metric=mean").metric, undefined);
  assert.equal(read("?mode=relation&x=A.1&y=B&view=stats").view, null);
  // сравнение: статистика — вкладка form=stats (view остаётся single или average), период берётся из start и end
  const compare = { mode: "compare", indicators: ["B"], countries: ["DEU"], from: null, to: null, year: null, sort: "desc", view: "average", form: "stats", start: 2010, end: 2020, metric: "mean", ...PLAIN };
  const back = read(writeState(compare));
  assert.deepEqual([back.view, back.form, back.start, back.end, back.metric], ["average", "stats", 2010, 2020, "mean"]);
  // старый адрес view=stats открывает вкладку Statistics за период; form=bars — это Chart
  const old = read("?mode=compare&indicator=B&view=stats&metric=cagr");
  assert.deepEqual([old.view, old.form, old.metric], ["average", "stats", "cagr"]);
  assert.equal(read("?mode=compare&indicator=B&form=bars").form, "chart");
  // сортировка таблицы статистики: страна или показатель (код), направление; метрика и сортировка только на вкладке Statistics
  const sorted = read("?mode=compare&indicator=B&form=stats&sortcol=B&sortdir=desc");
  assert.deepEqual([sorted.sortcol, sorted.sortdir], ["B", "desc"]);
  assert.equal(read("?mode=compare&indicator=B&form=table&sortcol=B").sortcol, undefined);
  assert.equal(read("?mode=compare&indicator=B&form=stats&sortcol=zzz").sortcol, undefined);
  assert.match(writeState({ ...compare, sortcol: "B", sortdir: "desc" }), /&sortcol=B&sortdir=desc/);
  assert.ok(!writeState({ ...compare, form: "table", sortcol: "B" }).includes("sortcol"));
  assert.match(writeState(compare), /^\?mode=compare&indicator=B&countries=DEU&sort=desc&view=average&start=2010&end=2020&metric=mean&form=stats$/);
});

test("metric keys in the address match the statistics table", async () => {
  const { STAT_METRICS } = await import("../web/stats.mjs");
  assert.deepEqual(METRIC_KEYS, STAT_METRICS.map((m) => m.key));
});

test("long names: first words up to the limit, the full name is kept, short names are untouched", () => {
  assert.equal(NAME_LIMIT, 90);
  assert.equal(COMPARE_NAME_LIMIT, 160); // в «Сравнении» сокращения почти нет
  const short = foldName("Gini index");
  assert.deepEqual(short, { full: "Gini index", short: "Gini index", folded: false });
  const full = "Unemployment, total (% of total labor force) (modeled ILO estimate) for the population aged fifteen and older, by sex";
  assert.equal(foldName("Unemployment, total (% of total labor force) (modeled ILO estimate)").folded, false); // обычное название целиком
  const folded = foldName(full);
  assert.equal(folded.folded, true);
  assert.equal(folded.full, full);
  assert.ok(folded.short.length <= NAME_LIMIT);
  assert.ok(full.startsWith(folded.short));
  assert.ok(!/[\s,;:(-]$/.test(folded.short));
  assert.equal(foldName("x".repeat(120)).short, "x".repeat(90)); // без пробелов режем по лимиту
  assert.equal(foldName("a".repeat(90)).folded, false); // ровно по лимиту — не сворачивается
});

test("Statistics sort state in the address: column and direction, only for the table of Time series", () => {
  const codes = ["SL.UEM.TOTL.ZS"];
  const base = { mode: "time", indicators: codes, countries: ["DEU"], from: 2000, to: 2020, view: "stats" };
  assert.ok(!writeState(base).includes("sortcol")); // по умолчанию не пишется
  const url = writeState({ ...base, sortcol: "mean", sortdir: "desc" });
  assert.match(url, /&sortcol=mean&sortdir=desc/);
  const back = readState(url, codes, ["DEU"]);
  assert.equal(back.sortcol, "mean");
  assert.equal(back.sortdir, "desc");
  assert.ok(!writeState({ ...base, sortcol: "mean", statview: "chart" }).includes("sortcol")); // у диаграммы сортировки нет
  assert.equal(readState("?view=stats&sortcol=nonsense", codes, ["DEU"]).sortcol, undefined);
  assert.equal(readState("?view=chart&sortcol=mean", codes, ["DEU"]).sortcol, undefined);
});
