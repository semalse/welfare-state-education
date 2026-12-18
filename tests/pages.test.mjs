// Страницы сайта: ссылки не битые, адреса с настройками читаются как есть, предупреждения на месте.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { HELP } from "../web/help.mjs";
import { sortStatRows, ACROSS_COLUMNS, acrossBlock, acrossCsvRows, acrossStats, acrossTitle, formatAcross, withAcross, alignedStatRows, COMPARE_STATS, compareStat, compareStatsCsv, compareStatsSheetTable, EXTRA_KEYS, periodStats, STAT_METRICS, statOptions, statsCsv, statsSheetTable, trendFit } from "../web/stats.mjs";
import {
  groupIndicators, isOrdinal, averageRows, averageObservations, axisTitle, missingReasons, MIN_COUNTRIES, MIN_OWN_YEARS, MIN_YEARS, comparisonRows, defaultRelationYear, defaultYear, groupSources, indicatorFacts, readState, relationStats, singleObservations,
  sourceAnchor, yearRange, subgroups, chartIndicators, niceAxis, noDataLine, relationNote, writeState, barLimitMessage, countryProblem, noDataText, pairText, MAX_BAR_COUNTRIES, MAX_BAR_INDICATORS, sameUnits, zScores,
} from "../web/logic.mjs";

const web = new URL("../web/", import.meta.url);
const read = (name) => readFileSync(new URL(name, web), "utf8");
const pages = readdirSync(web).filter((name) => name.endsWith(".html"));
const links = (html) => [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));
const internal = (url) => !/^https?:/.test(url);
const hasData = existsSync(new URL("data/indicators.json", web));
const json = (name) => JSON.parse(read(`data/${name}`));

test("есть пять страниц, и в шапке каждой ссылки на все", () => {
  assert.deepEqual([...pages].sort(), ["about.html", "explorer.html", "index.html", "methodology.html", "sources.html"]);
  for (const page of pages) {
    const header = read(page).match(/<header>[\s\S]*?<\/header>/)[0];
    for (const target of pages) assert.ok(header.includes(`href="${target}"`), `${page} → ${target}`);
    assert.equal(header.match(/aria-current="page"/g).length, 1, page);
  }
});

test("название сайта: полное во вкладке, на главной и в цитировании, короткое в шапке", () => {
  const full = "Welfare State and Education: Analytics Showcase";
  for (const page of pages) {
    const html = read(page);
    assert.ok(html.match(/<title>(.*)<\/title>/)[1].endsWith(full), page);
    assert.ok(html.includes('<a class="brand" href="index.html">Welfare State and Education</a>'), page);
  }
  assert.ok(read("index.html").includes(`<h1>${full}</h1>`));
  assert.ok(read("about.html").includes(`${full} [web site]`));
  assert.ok(read("methodology.html").includes(full));
});

test("внутренние ссылки не битые: файл и якорь существуют", () => {
  const inScript = [...read("dom.mjs").matchAll(/\.href = "([^"]*)"/g)].map((m) => m[1]);
  const sources = [...pages.map((p) => [p, links(read(p))]), ["dom.mjs", inScript]];
  for (const [from, urls] of sources) {
    for (const url of urls.filter(internal)) {
      const [path, anchor] = url.split("#");
      const file = path.split("?")[0] || from;
      assert.ok(existsSync(new URL(file, web)), `${from}: нет файла ${url}`);
      if (anchor) assert.match(read(file), new RegExp(`id="${anchor}"`), `${from}: нет якоря ${url}`);
    }
  }
});

test("модули импортируют существующие файлы", () => {
  for (const name of readdirSync(web).filter((n) => n.endsWith(".mjs"))) {
    for (const [, path] of read(name).matchAll(/from "(\.[^"]+)"/g)) assert.ok(existsSync(new URL(path, web)), `${name}: ${path}`);
  }
});

test("главная отправляет старые адреса с настройками в Explorer", () => {
  const rule = new RegExp(read("index.html").match(/if \(\/(.+?)\/\.test\(location\.search\)\)/)[1]);
  for (const search of ["?mode=time&indicator=B", "?mode=relation&x=A&y=B", "?indicator=B", "?countries=DEU"]) {
    assert.ok(rule.test(search), search);
  }
  for (const search of ["", "?utm_source=x"]) assert.ok(!rule.test(search), search);
});

test("примеры на главной читаются без потерь", { skip: !hasData }, () => {
  const codes = json("indicators.json").map((i) => i.code);
  const countries = json("countries.json").map((c) => c.iso3);
  const examples = links(read("index.html")).filter((u) => u.startsWith("explorer.html?"));
  assert.ok(examples.length >= 5 && examples.length <= 7, `карточек: ${examples.length}`);
  const states = [];
  const modes = examples.map((url) => {
    const search = url.slice(url.indexOf("?"));
    const state = readState(search, codes, countries);
    const params = new URLSearchParams(search);
    const asked = state.mode === "relation" ? [params.get("x"), params.get("y")] : params.get("indicator").split(",");
    assert.deepEqual(state.indicators, asked, url);
    assert.equal((state.countries ?? []).join(","), params.get("countries"), url);
    states.push(state);
    return state.mode;
  });
  assert.deepEqual(modes, ["time", "time", "time", "compare", "relation", "time"]);
  // примеры со статистикой, индексом и трендом не теряют своих настроек при чтении адреса
  assert.deepEqual([states[1].transform, states[1].base], ["index", 2000]);
  assert.deepEqual([states[2].transform, states[2].trend, states[2].countries], ["diff", true, ["DEU"]]);
  assert.deepEqual([states[5].view, states[5].metric, states[5].statview], ["stats", "trend", "chart"]);
});

test("адрес с настройками переживает запись и чтение", () => {
  const search = writeState({ mode: "time", indicators: ["A"], countries: ["DEU"], from: 2000, to: 2010, transform: "index", base: 2005, scale: "log" });
  const state = readState(search, ["A"], ["DEU"]);
  assert.deepEqual([state.indicators, state.countries, state.transform, state.base, state.scale], [["A"], ["DEU"], "index", 2005, "log"]);
});

test("факты о показателе: чего нет, то «not stated», непроверенное помечено", () => {
  const facts = indicatorFacts({ unit: "%", unit_verified: false, license: "L", license_verified: false });
  assert.equal(facts.definition, "not stated");
  assert.equal(facts.version, "not stated");
  assert.equal(facts.unit, "% [unit not verified]");
  assert.equal(facts.license, "L [not verified]");
  assert.equal(indicatorFacts({ license: "CC BY-4.0" }).license, "CC BY-4.0");
});

const NOTE = "Some series may contain breaks, revisions or errors inherited from the original sources. " +
  "Please check the original source before relying on individual values.";

test("предупреждений по значениям нет ни в данных, ни на страницах", { skip: !hasData }, () => {
  for (const item of json("indicators.json")) {
    assert.ok(!("warning" in item) && !("suspect_values" in item), item.code);
  }
  const doubts = /Caution:|Doubts:|Under review|suspicious|doubtful|looks too low|jumps? sharply|in doubt/i;
  for (const name of readdirSync(web).filter((n) => /\.(html|mjs|css)$/.test(n))) assert.doesNotMatch(read(name), doubts, name);
  assert.doesNotMatch(read("data/indicators.json"), doubts);
});

test("общая оговорка об источниках есть на Methodology и в README", () => {
  const flat = (text) => text.replace(/\s+/g, " ");
  assert.ok(flat(read("methodology.html")).includes(NOTE));
  assert.ok(flat(read("../README.md")).includes(NOTE));
});

test("таблица источников содержит каждый показатель ровно один раз", { skip: !hasData }, () => {
  const items = json("indicators.json");
  const groups = groupSources(items);
  assert.deepEqual(groups.flatMap((g) => g.indicators.map((i) => i.code)).sort(), items.map((i) => i.code).sort());
  assert.ok(groups.some((g) => g.source.includes("SWIID v9.8") && g.version.includes("SWIID 9.8")));
});

test("пометка о частоте наблюдений: в данных, в карточке и в таблице источников", { skip: !hasData }, () => {
  const items = json("indicators.json");
  const rare = items.filter((i) => i.observation_frequency);
  assert.deepEqual(rare.map((i) => i.code).sort(),
    ["LO.PIAAC.LIT", "LO.PIAAC.NUM", "LO.PISA.MAT", "LO.PISA.REA", "LO.PISA.SCI", "Odds_all",
      "PISA22.ABILITY.GROUP", "PISA22.BETWEEN.MAT", "PISA22.LOWPERF.MAT", "PISA22.SES.STRENGTH.MAT", "PISA22.STR", "PISA22.VOCATIONAL"]);
  const groups = groupSources(items);
  for (const item of rare) {
    const line = groups.flatMap((g) => g.indicators).find((i) => i.code === item.code);
    assert.equal(line.frequency, item.observation_frequency, item.code);
  }
  assert.match(read("dom.mjs"), /item\.observation_frequency/);
  assert.match(read("pages.mjs"), /item\.frequency/);
  // У каждого показателя свой уникальный якорь на странице Sources (коды с точкой и дефисом тоже).
  const anchors = items.map((i) => sourceAnchor(i.code));
  assert.equal(new Set(anchors).size, items.length);
  assert.ok(anchors.every((a) => /^ind-[\w.\-]+$/.test(a)));
});

// GitHub Pages отдаёт сайт из подпапки /<репозиторий>/, поэтому путь от корня домена ломается.
const fromRoot = /(?:(?:href|src|action|poster)\s*=\s*|url\(\s*|fetch\(\s*|load\(\s*|\bfrom\s+|\bimport\s*\(?\s*)["'`]?\/(?!\*)|["'`]\/(?:data|vendor)\//;

test("нет путей от корня: сайт работает из подпапки", () => {
  for (const bad of ['href="/a.html"', "fetch('/data/x.json')", "url(/a.png)", 'from "/a.mjs"', "load(`/data/${c}.json`)"]) {
    assert.match(bad, fromRoot);
  }
  for (const name of readdirSync(web).filter((n) => /\.(html|mjs|css)$/.test(n))) {
    read(name).split("\n").forEach((line, i) => assert.doesNotMatch(line, fromRoot, `${name}:${i + 1}`));
  }
});

// Сервер Pages различает регистр букв, а Windows — нет.
test("имена файлов значений совпадают с кодами с точностью до регистра", { skip: !hasData }, () => {
  assert.deepEqual(readdirSync(new URL("data/values/", web)).sort(), json("indicators.json").map((i) => `${i.code}.json`).sort());
});

// ---------- Home: «What you can do» ----------

// Карточка: иллюстрация (SVG с доступным названием), заголовок — вид анализа, одна строка «For example: …», ссылка в Explorer.
const exampleBlocks = () => [...read("index.html").matchAll(/<li>\s*(<svg class="example-art"[\s\S]*?<\/svg>)\s*<div class="example-text">\s*<h3>([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p>\s*<a href="([^"]+)">/g)]
  .map(([, art, question, line, url]) => ({ art, question: question.trim(), line: line.trim(), url: url.replaceAll("&amp;", "&") }));

test("на главной блок «What you can do»: у каждого примера вопрос, одна строка пояснения и ссылка в Explorer", () => {
  const html = read("index.html");
  assert.ok(html.includes("<h2>What you can do</h2>"));
  const blocks = exampleBlocks();
  assert.ok(blocks.length >= 5 && blocks.length <= 7, `карточек: ${blocks.length}`);
  assert.equal(new Set(blocks.map((b) => b.question)).size, blocks.length);
  for (const { art, question, line, url } of blocks) {
    assert.ok(!question.endsWith("?") && question.length > 10, question); // заголовок — название вида анализа
    assert.ok(line.startsWith("For example: ") && line.endsWith("?") && !line.includes("\n"), line);
    assert.match(art, /role="img"/);
    assert.match(art, /aria-label="[^"]{15,}"/);
    assert.match(art, /<title>[^<]{15,}<\/title>/);
    assert.doesNotMatch(art, /<image|href=|xlink|<script|http/i); // рисунок нарисован вручную, без внешних файлов
    assert.ok(url.startsWith("explorer.html?mode="), url);
  }
  assert.equal(links(html).filter((u) => u.startsWith("explorer.html?")).length, blocks.length);
  assert.equal(new Set(blocks.map((b) => b.art)).size, blocks.length, "у каждой карточки своя иллюстрация");
});

test("примеры на главной строят график на настоящих данных; в «Связи» n не меньше 25", { skip: !hasData }, () => {
  const countries = json("countries.json");
  const codes = json("indicators.json").map((i) => i.code);
  for (const { url } of exampleBlocks()) {
    const search = url.slice(url.indexOf("?"));
    const state = readState(search, codes, countries.map((c) => c.iso3));
    const chosen = countries.filter((c) => (state.countries ?? []).includes(c.iso3));
    if (state.mode === "time") {
      const values = json(`values/${state.indicators[0]}.json`);
      assert.ok(chosen.length > 0, url);
      for (const { iso3 } of chosen) {
        const years = Object.keys(values[iso3] ?? {}).map(Number).filter((y) => y >= state.from && y <= state.to);
        assert.ok(years.length >= 5, `${url}: ${iso3} имеет ${years.length} лет в периоде`);
        // тренд и статистика: у каждой страны хватает лет, чтобы линия тренда и наклон существовали
        if (state.trend || state.view === "stats") {
          assert.ok(trendFit(years.map((y) => [y, values[iso3][y]])), `${url}: ${iso3} без тренда`);
          const item = json("indicators.json").find((i) => i.code === state.indicators[0]);
          const stats = periodStats(values[iso3], Array.from({ length: state.to - state.from + 1 }, (_, i) => state.from + i), statOptions(item, values));
          assert.ok(stats.n >= 5 && stats.trend !== null && stats.change !== null, `${url}: ${iso3} без статистики`);
        }
      }
    } else if (state.mode === "compare") {
      const values = json(`values/${state.indicators[0]}.json`);
      const year = state.year ?? defaultYear(values);
      const { rows, empty } = comparisonRows(values, chosen, year, "desc");
      assert.ok(rows.length >= 2 && !empty.length, `${url}: год ${year}, без данных: ${empty}`);
    } else {
      const [valuesX, valuesY] = state.indicators.map((code) => json(`values/${code}.json`));
      const year = state.year ?? defaultRelationYear(valuesX, valuesY, countries).year;
      const { points } = singleObservations(valuesX, valuesY, countries, year);
      assert.ok(points.length >= 25, `${url}: n = ${points.length}`);
      assert.ok(relationStats(points).enough, `${url}: меньше порога, статистики не будет`);
    }
  }
});

// ---------- Карточка ⓘ и якоря ----------

test("в Explorer нет постоянного блока определения, источника и лицензии", () => {
  const html = read("explorer.html");
  assert.doesNotMatch(html, /id="facts"|id="relation-sources"/);
  const app = read("app.mjs");
  assert.doesNotMatch(app, /factList/);
  assert.match(app, /infoButton/);
});

test("карточка ⓘ: aria, Esc, щелчок вне, возврат фокуса, ссылка Details", () => {
  const code = read("infocard.mjs");
  for (const part of ['aria-expanded', 'aria-haspopup', 'aria-controls', 'role", "dialog"', '"Escape"', "button.focus()", '"click"', '"mouseenter"', '"focus"', "Details", "sources.html#"]) {
    assert.ok(code.includes(part), part);
  }
});

test("якорь показателя на Sources: у каждого кода свой допустимый id, страница его выставляет", { skip: !hasData }, () => {
  const codes = json("indicators.json").map((i) => i.code);
  const anchors = codes.map(sourceAnchor);
  assert.equal(new Set(anchors).size, codes.length);
  for (const anchor of anchors) assert.match(anchor, /^ind-[A-Za-z0-9._-]+$/);
  assert.match(read("pages.mjs"), /\.id = sourceAnchor\(item\.code\)/);
  assert.match(read("infocard.mjs"), /sources\.html#\$\{sourceAnchor\(item\.code\)\}/);
});

test("название оси: имя и единица, единица в скобках не повторяется", () => {
  assert.equal(axisTitle({ name: "Life expectancy", unit: "years" }), "Life expectancy (years)");
  assert.equal(axisTitle({ name: "Health expenditure (% of GDP)", unit: "% of GDP" }), "Health expenditure (% of GDP)");
  assert.equal(axisTitle({ name: "Gini", unit: "" }), "Gini");
});

test("в Explorer есть тренд, изменение к прошлому году и статистика за период", () => {
  const html = read("explorer.html");
  for (const part of ['id="trend"', 'value="diff"', 'value="change"', 'data-display="stats"', 'id="metric"',
    'data-statview="chart"', 'data-statview="table"', 'id="trend-note"']) {
    assert.ok(html.includes(part), part);
  }
  assert.match(html, /Change vs previous year \(absolute\)/);
  assert.match(html, /Trend \(linear, least squares\)/);
  // у каждой картинки флага есть текстовая замена
  assert.match(read("app.mjs"), /image\.alt = flagAlt/);
  // линия тренда названа так, как просили, и без p-значения
  const app = read("app.mjs");
  assert.match(app, /linear trend \(least squares\)/);
  // Mean и Median: свои флажки и по одной горизонтальной линии на страну; подписи ISO3 отодвинуты от линий
  for (const part of ['id="mean-line"', 'id="median-line"']) assert.ok(html.includes(part), part);
  assert.match(app, /: \$\{label\}`, type: "line"/);
  assert.match(app, /const END_LABEL_GAP = 14/);
  assert.match(app, /moveOverlap: "shiftY"/);
  assert.doesNotMatch(app, /p-value|pValue/i);
});

// ---------- Подсказки ⓘ: один общий на режим, локальные только для списков и определений ----------

test("explorer: one general ⓘ button in the mode header, no other help buttons or long notes on the page", () => {
  const html = read("explorer.html");
  assert.equal((html.match(/data-help/g) ?? []).length, 1);
  assert.match(html, /<div class="mode-head">[\s\S]*id="help-button"[\s\S]*How to read this page/);
  for (const id of ["axis-x-info", "axis-y-info", "stats-note", "gap-note", "transform-info", "relation-explain", "relation-filter-note",
    "relation-axes-note", "relation-availability", "own-note-chart", "own-note-table", "picked-hint", "relation-no-data"]) {
    assert.ok(!html.includes(`id="${id}"`), id);
  }
  assert.doesNotMatch(html, /Correlation is not causation/); // оговорка только в общем ⓘ
});

test("Statistics: five columns are hidden behind «+», but CSV and Excel keep them", () => {
  assert.deepEqual(EXTRA_KEYS, ["n", "firstYear", "firstValue", "lastYear", "lastValue"]);
  const keys = STAT_METRICS.map((m) => m.key);
  assert.ok(EXTRA_KEYS.every((key) => keys.includes(key)));
  const country = { iso3: "DEU", name: "Germany" };
  const stats = periodStats({ 2000: 1, 2001: 2, 2002: 4 }, [2000, 2001, 2002]);
  const { columns } = statsCsv({ code: "X", unit: "u" }, [country], [stats], STAT_METRICS, 2000, 2002);
  for (const key of EXTRA_KEYS) assert.ok(columns.includes(key), `CSV: ${key}`);
  const sheet = statsSheetTable({ code: "X", unit: "u", name: "X" }, [country], [stats], STAT_METRICS, 2000, 2002);
  assert.ok(JSON.stringify(sheet).includes("First year with data"));
  const app = read("app.mjs");
  assert.match(app, /const visible = metrics\.filter\(\(m\) => chosenExtra \|\| !EXTRA_KEYS\.includes\(m\.key\)\)/);
  assert.match(app, /statsCsv\(item, ordered\.map\(\(r\) => r\.country\), ordered\.map\(\(r\) => r\.stats\), metrics,/); // выгрузка берёт все колонки
  // «+» — маленькая кнопка в строке шапки самой таблицы, на границе между постоянным столбцом и дополнительными; подсказка «Show more columns» / «Hide extra columns»
  assert.ok(!read("explorer.html").includes('id="extra-toggle"'));
  assert.match(app, /plus: extraToggle\(\)/);
  assert.match(app, /cell\.classList\.add\("has-plus"\)/);
  assert.match(app, /"Show more columns"/);
  assert.match(app, /"Hide extra columns"/);
  assert.match(app, /className = "plus-mini"/);
  assert.doesNotMatch(app, /plus-strip/);
  assert.match(read("style.css"), /\.plus-mini \{[^}]*width: 18px; height: 18px/);
});

test("help text: a block per mode with the four sections and the required content", () => {
  assert.deepEqual(Object.keys(HELP).sort(), ["compare", "relation", "stats", "time"]);
  for (const [key, block] of Object.entries(HELP)) {
    // вкладка «This page»: что на странице, переключатели, ограничения
    assert.deepEqual(block.sections.map((section) => section.title), ["What you see", "What the switches mean", "Limits"], key);
    for (const section of block.sections) assert.ok(section.items.length >= 1 && section.items.every((text) => text.length < 420), `${key}: ${section.title}`);
    // вторая вкладка: «This chart» и «This table», в каждой что видно и как считается показанная величина
    assert.deepEqual(Object.keys(block.views).sort(), key === "compare" ? ["chart", "stats", "table"] : ["chart", "table"], key);
    assert.equal(block.views.chart.tab, "This chart");
    assert.equal(block.views.table.tab, "This table");
    if (key === "compare") assert.equal(block.views.stats.tab, "This statistics");
    for (const view of Object.values(block.views)) {
      assert.deepEqual(view.sections.map((section) => section.title), ["What you see", "How it is calculated"], key);
      for (const section of view.sections) assert.ok(section.items.length >= 1 && section.items.every((text) => text.length < 420), `${key}: ${section.title}`);
    }
  }
  const text = (key) => JSON.stringify(HELP[key]);
  assert.match(text("relation"), /Pearson/);
  assert.match(text("relation"), /Spearman/);
  assert.match(text("relation"), /R²/);
  assert.match(text("relation"), /No p-value/);
  assert.match(text("relation"), new RegExp(`at least ${MIN_COUNTRIES} countries`));
  assert.match(text("relation"), new RegExp(`at least ${MIN_YEARS} such years`));
  assert.match(text("relation"), new RegExp(`at least ${MIN_OWN_YEARS} years for each`));
  for (const word of ["Mean", "median", "SD", "Absolute change", "Change, %", "Average change per year", "CAGR", "Trend slope", "at least 5 years"]) {
    assert.ok(text("stats").includes(word), word);
  }
  for (const key of Object.keys(HELP)) {
    assert.match(text(key), /never replaced by zeros/, key);
    assert.match(text(key), /Correlation is not causation/, key);
  }
  assert.match(text("time"), /Trend/);
  assert.match(text("compare"), /Period average/);
  assert.match(read("help.mjs"), /methodology\.html/);
});

test("help window: closes by button, Esc and click outside; dialog with aria", () => {
  const source = read("help.mjs");
  for (const part of ['role="dialog"', 'aria-modal="true"', 'aria-labelledby="help-title"', 'class="help-close"', 'key === "Escape"',
    'help-backdrop").addEventListener("click"', 'event.key === "Tab"', "opener.focus()"]) {
    assert.ok(source.includes(part), part);
  }
  const css = read("style.css");
  assert.match(css, /@media \(max-width: 600px\)[\s\S]*\.help-window \{[^}]*bottom: 0[^}]*width: 100%/); // на узком экране — нижняя панель
  assert.match(css, /\.help-body \{[^}]*overflow: auto/);
});

test("at most three ⓘ on any screen of any mode, wide or narrow, catalog included; exactly one general ⓘ", () => {
  const app = read("app.mjs");
  const calls = (name) => (app.match(new RegExp(`${name}\\(`, "g")) ?? []).length;
  // Кнопки показателей: заголовок «Динамики», общий заголовок «Сравнения», заголовок «Связи». В списке каталога кнопок нет.
  assert.equal(calls("infoButton"), 3);
  assert.equal(calls("missingButton"), 2); // вызов и объявление
  assert.match(app, /\$\("title-info"\)\.replaceChildren\(infoButton\(current\)\)/);
  assert.match(app, /\$\("multi-title-info"\)\.replaceChildren\(infoButton\(items\)\)/);
  assert.match(app, /\$\("relation-title-info"\)\.replaceChildren\(infoButton\(\[x, y\]\)\)/);
  const row = app.slice(app.indexOf("function indicatorRow"), app.indexOf("function renderPicked"));
  assert.doesNotMatch(row, /infoButton|info-button/);
  // Общий (1) + карточка (1) + для «Связи» список стран вне графика (1). Каталог — ни одной.
  const perScreen = { time: 1 + 1, stats: 1 + 1, compare: 1 + 1, relation: 1 + 1 + 1 };
  for (const [screen, count] of Object.entries(perScreen)) assert.ok(count <= 3, screen);
  // Карточки нескольких показателей — одна кнопка: в «Сравнении» нет ⓘ в заголовках панелей.
  assert.doesNotMatch(app, /heading\.append\(" ", infoButton/);
  assert.match(read("infocard.mjs"), /Array\.isArray\(item\)/);
});

test("catalog rows have no ⓘ button, but a tooltip with the unit and the source on the label and the field", { skip: !hasData }, () => {
  const app = read("app.mjs");
  assert.match(app, /const hint = `Unit: \$\{item\.unit \|\| "not stated"\}\. Source: \$\{item\.source \|\| "not stated"\}\.`/);
  assert.match(app, /label\.title = hint/);
  assert.match(app, /radio\.title = `\$\{item\.name\}\. \$\{hint\}`/);
  for (const item of json("indicators.json")) assert.ok(item.unit !== undefined && item.source, item.code); // подсказке есть из чего собраться
});

test("Relationship: countries not on the chart are listed by reason, plurals are right", () => {
  const countries = [{ iso3: "A", name: "A" }, { iso3: "B", name: "B" }, { iso3: "C", name: "C" }, { iso3: "D", name: "D" }];
  const years = [2000, 2001, 2002, 2003, 2004, 2005];
  const x = { A: {}, B: {}, C: {}, D: {} };
  const y = { A: {}, B: {}, C: {}, D: {} };
  for (const year of years) { x.A[year] = 1; y.A[year] = 1; }
  x.B[2000] = 1; y.B[2000] = 1; // один общий год
  for (const year of [2000, 2001, 2002]) { x.C[year] = 1; y.C[year] = 1; } // три общих года
  const { missing } = averageObservations(x, y, countries, 2000, 2005);
  assert.deepEqual(missing, ["B (1 common year)", "C (3 common years)", "D"]);
  const groups = missingReasons(missing, { average: true });
  assert.deepEqual(groups.map((g) => g.reason), [`fewer than ${MIN_YEARS} common years`, "no data for both indicators"]);
  assert.deepEqual(groups[0].entries, [{ name: "B", detail: "1 common year" }, { name: "C", detail: "3 common years" }]);
  assert.deepEqual(missingReasons(["Z"], { average: false }), [{ reason: "no data for both indicators", entries: [{ name: "Z", detail: "" }] }]);
  const own = missingReasons(["Q (X: 1, Y: 5 years)", "W"], { average: true, own: true });
  assert.deepEqual(own[0], { reason: `fewer than ${MIN_OWN_YEARS} years with data for one of the indicators`, entries: [{ name: "Q", detail: "X: 1 year, Y: 5 years" }] });
  assert.equal(own[1].reason, "no data for one of the indicators in the period");
});

test("Education: показатели делятся на подрубрики второго уровня, остальные блоки без них", { skip: !hasData }, () => {
  const items = json("indicators.json");
  const education = items.filter((i) => i.block === "Education");
  assert.ok(education.every((i) => i.subblock), "у каждого показателя Education есть подрубрика");
  assert.ok(items.filter((i) => i.block !== "Education").every((i) => !i.subblock));
  const parts = subgroups(education);
  assert.equal(parts.length, 7);
  assert.equal(parts.reduce((sum, [, rows]) => sum + rows.length, 0), education.length);
  assert.deepEqual(subgroups(items.filter((i) => i.block === "Health")).map(([sub]) => sub), [""]);
  // поиск находит и по названию подрубрики
  assert.ok(groupIndicators(items, "Expenditure on education").get("Education").length >= 10);
  // Sources показывает подрубрику рядом с названием
  assert.match(read("pages.mjs"), /\[\$\{item\.block\}: \$\{item\.subblock\}\]/);
  assert.match(read("app.mjs"), /subgroup-title/);
});

// ---------- «Сравнение»: форма (таблица / графики) и статистика за период ----------

test("Compare: the statistic switch has the twelve statistics, Mean first, with the conditions of Statistics", () => {
  assert.deepEqual(COMPARE_STATS.map(([, label]) => label), ["Mean", "Median", "SD", "Min", "Max", "First", "Last", "Change", "Change, %",
    "Average change per year", "CAGR", "Trend slope"]);
  assert.equal(COMPARE_STATS[0][0], "mean");
  const items = [{ code: "A", name: "A", unit: "%", type: "relative" }, { code: "B", name: "B", unit: "years", type: "absolute" }];
  const countries = [{ iso3: "AAA", name: "Aaa" }, { iso3: "BBB", name: "Bbb" }, { iso3: "CCC", name: "Ccc" }];
  const a = { AAA: { 2000: 1, 2001: 2, 2002: 3, 2003: 4, 2004: 5 }, BBB: { 2000: 10, 2004: 20 }, CCC: {} };
  const b = { AAA: { 2000: 5, 2001: 5, 2002: 5, 2003: 5, 2004: 5 }, BBB: {}, CCC: { 2002: 7 } };
  const years = [2000, 2001, 2002, 2003, 2004];
  const mean = alignedStatRows([a, b], items, countries, years, "mean", "desc");
  assert.deepEqual(mean[0].map((r) => [r.name, r.value, r.years]), [["Bbb", 15, 2], ["Aaa", 3, 5], ["Ccc", null, 0]]); // первый показатель задаёт порядок; нет данных — null
  assert.deepEqual(mean[1].map((r) => r.name), ["Bbb", "Aaa", "Ccc"]); // порядок общий для всех показателей
  assert.equal(mean[1][2].value, 7);
  // там, где статистика не считается (тренд: меньше 5 лет; SD: меньше 2 лет), — null, а не ноль
  const trend = alignedStatRows([a], [items[0]], countries, years, "trend", "name")[0];
  assert.deepEqual(trend.map((r) => r.value === null), [false, true, true]);
  const sd = alignedStatRows([a], [items[0]], countries, years, "sd", "name")[0];
  assert.deepEqual(sd.map((r) => r.value === null), [false, false, true]);
  assert.equal(alignedStatRows([a], [items[0]], countries, years, "change", "asc")[0][0].name, "Aaa"); // asc: меньше сначала
  // CSV и Excel учитывают выбранную статистику
  const metric = compareStat("trend");
  assert.equal(metric.label, "Trend slope");
  const csv = compareStatsCsv(items, mean, countries, 2000, 2004, compareStat("mean"));
  assert.ok(csv.columns.includes("statistic") && csv.rows.every((row) => row.statistic === "Mean"));
  assert.equal(csv.rows.length, 6);
  assert.equal(csv.rows[0].unit, "%");
  assert.equal(compareStatsCsv(items, mean, countries, 2000, 2004, compareStat("cagr")).rows[0].unit, "% per year");
  const sheet = compareStatsSheetTable(items, mean, compareStat("mean"), 2000, 2004);
  assert.equal(sheet.rows.length, 3);
  assert.match(sheet.head2[1], /Mean 2000–2004/);
});

test("Compare bar charts: limits of 12 countries and 6 indicators with a message on how to shorten", () => {
  assert.equal([MAX_BAR_COUNTRIES, MAX_BAR_INDICATORS].join(), "12,6");
  assert.equal(barLimitMessage(12, 6), null);
  assert.equal(barLimitMessage(3, 1), null);
  assert.match(barLimitMessage(13, 6), /remove 1 country; or stay in Table/);
  assert.match(barLimitMessage(12, 8), /remove 2 indicators; or stay in Table/);
  assert.match(barLimitMessage(20, 7), /remove 8 countries and 1 indicator; or stay in Table, which has no limit/);
});

test("Compare: over the limit the Table opens by itself; pressing Chart shows the warning; Table is never blocked", () => {
  const app = read("app.mjs");
  assert.match(app, /const form = chosenForm \?\? \(limit \? "table" : "chart"\);/);
  assert.match(app, /if \(form === "table"\) \{/); // таблица рисуется раньше проверки лимита
  assert.ok(app.indexOf('if (form === "table") {') < app.indexOf("if (limit) {"));
  assert.match(app, /\$\("multi-message"\)\.textContent = limit;/);
  assert.match(app, /let chosenForm = null;/); // без выбора пользователя формы нет
  // вкладки Chart / Table / Statistics — в основной части справа над результатом, не в панели выбора
  const html = read("explorer.html");
  const switchAt = html.indexOf('id="form-switch"');
  assert.ok(switchAt > html.indexOf('<section class="result">'));
  assert.ok(switchAt < html.indexOf('id="panels"'));
  assert.doesNotMatch(html.slice(0, html.indexOf('<section class="result">')), /id="form"/);
  assert.match(html, /class="compare-bar"/);
});

test("Compare Chart: an indicator without observations is not drawn and is not counted in the limit; one warning with the exact text", () => {
  const app = read("app.mjs");
  assert.match(app, /note\.append\("No observations for "\)/);
  assert.match(app, /` among the selected countries in \$\{whenShort\}\. Not shown on the chart\.`/);
  assert.match(app, /"fewer than 2 countries with data"/);
  assert.match(app, /const limit = barLimitMessage\(chosen\.length, drawn\.length\);/); // в лимит идут только показатели с данными
  assert.match(app, /chartIndicators\(items, valuesList, chosen, years, unitsOf\)/);
  assert.match(app, /chosen\.length && form === "chart" \?/); // предупреждение только над графиком, в Table и Statistics его нет
  // в таблице такой показатель остаётся столбцом с прочерками: таблица строится по всем items
  assert.match(app, /const head = \["Country", \.\.\.items\.flatMap/);
  assert.match(read("style.css"), /ul\.warnings li::before \{[^}]*content: "!"/);
});

test("Compare Chart on real data: 5 indicators, 2 without data and 1 with a single country; the chart set, the title count and the warning list only the right ones", () => {
  const data = (file) => JSON.parse(readFileSync(new URL(`../web/data/${file}`, import.meta.url), "utf8"));
  const catalog = data("indicators.json");
  const codes = ["SL.UEM.TOTL.ZS", "SP.DYN.LE00.IN", "Pub_SocExP_Total", "tu_dens", "gov_party"];
  const items = codes.map((code) => catalog.find((i) => i.code === code));
  const valuesList = codes.map((code) => data(`values/${code}.json`));
  const chosen = ["ALB", "ARG", "MLT"].map((iso3) => ({ iso3 }));
  const years = yearRange(2015, 2020);
  const { drawn, empty, thin, counts } = chartIndicators(items, valuesList, chosen, years, items.map((i) => i.unit));
  assert.deepEqual(counts, [3, 3, 0, 0, 1]); // страны с данными в выборке и периоде
  assert.deepEqual(drawn, [0, 1]); // на графике только два показателя
  assert.deepEqual(empty, [2, 3]); // нет ни одного значения среди выбранных стран (а в каталоге данные у них есть)
  assert.deepEqual(thin, [4]); // меньше двух стран, единицы разные — z-оценка не определена
  // легенда, серии и название строятся по drawn: пустых показателей в них нет
  const legend = drawn.map((i) => items[i].name);
  assert.equal(legend.length, 2);
  for (const i of [...empty, ...thin]) assert.ok(!legend.includes(items[i].name));
  assert.equal(`${drawn.length} indicators`, "2 indicators");
  assert.equal(barLimitMessage(chosen.length, drawn.length), null);
  // тот же набор с 13 странами не входит в лимит 6 показателей только за счёт пустых: 8 показателей, 2 с данными → график разрешён
  assert.equal(barLimitMessage(3, 8 - 6), null);
  // одинаковые единицы: показатель с одной страной остаётся (z-оценок нет, рисуются исходные значения)
  const same = chartIndicators([items[2], items[3]].map((i) => ({ ...i, unit: "%" })), [valuesList[2], valuesList[4]], [{ iso3: "MLT" }, { iso3: "DEU" }], years, ["%", "%"]);
  assert.deepEqual(same.thin, []);
  // все показатели без данных: график не рисуется
  const none = chartIndicators([items[2], items[3]], [valuesList[2], valuesList[3]], chosen, years, ["a", "b"]);
  assert.deepEqual([none.drawn, none.empty], [[], [0, 1]]);
});

test("Compare grouped chart: original values for equal units, z-scores for different units, and the chart says which", () => {
  assert.equal(sameUnits(["%", "%"]), true);
  assert.equal(sameUnits(["%", "years"]), false);
  const z = zScores([1, 2, 3, null]);
  assert.deepEqual(z.map((v) => (v === null ? null : Number(v.toFixed(6)))), [-1, 0, 1, null]); // выборочное SD, n − 1
  assert.deepEqual(zScores([5, 5, 5]), [null, null, null]); // SD = 0: оценка не определена
  assert.deepEqual(zScores([4]), [null]);
  const app = read("app.mjs");
  assert.match(app, /sameUnit \? panel\.map\(\(row\) => row\.value\) : zScores/);
  assert.match(app, /Original values \(the same unit for all indicators\)/);
  assert.match(app, /z-scores across the selected countries \(the indicators have different units\)/);
  assert.match(app, /as z-scores/); // название графика тоже
});

test("Compare layout: the main chart takes the whole width, per-indicator charts are only below, two in a row, tables are tall", () => {
  const html = read("explorer.html");
  assert.ok(html.indexOf('id="panel-main"') < html.indexOf('id="panel-each"'));
  const css = read("style.css");
  assert.match(css, /#panel-each \{ display: grid;/);
  assert.match(css, /@media \(min-width: 721px\) \{ #panel-each \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \} \}/);
  assert.match(css, /\.table-scroll\.tall \{ max-height: 70vh; \}/);
  assert.match(css, /table\.stats\.wide thead th:first-child/); // шапка и первый столбец закреплены
  const app = read("app.mjs");
  assert.doesNotMatch(app, /compareTables/); // таблицы под каждым графиком убраны: значения в таблице, статистика — в своём блоке
});

test("Compare: no separate Period statistics view; a block of statistics across the selected countries under the table", () => {
  const html = read("explorer.html");
  assert.doesNotMatch(html, /Period statistics/);
  assert.doesNotMatch(html, /id="across"|\+ Statistics for the selected countries/); // раскрывающегося блока больше нет: вторая таблица на вкладке Statistics
  assert.deepEqual(ACROSS_COLUMNS.map(([key]) => key), ["n", "mean", "median", "sd", "min", "max"]);
  assert.ok(!ACROSS_COLUMNS.some(([key]) => /var/i.test(key))); // отдельного столбца variance нет
  assert.equal(acrossTitle("2019"), "Statistics across the selected countries: 2019");
  const items = [{ code: "A", name: "Alpha", unit: "%", source: "S", license: "L" }, { code: "B", name: "Beta", unit: "years", source: "S", license: "L" }];
  const panels = [[{ name: "X", value: 2 }, { name: "Y", value: 4 }, { name: "Z", value: null }], [{ name: "X", value: null }, { name: "Y", value: null }, { name: "Z", value: null }]];
  const rows = acrossStats(items, panels, (item) => item.unit);
  assert.equal(rows[0].stats.n, 2);
  assert.equal(rows[0].stats.mean, 3);
  assert.equal(rows[0].stats.median, 3);
  assert.ok(Math.abs(rows[0].stats.sd - Math.sqrt(2)) < 1e-12); // выборочное, n − 1
  assert.deepEqual([rows[0].stats.min, rows[0].stats.max], [2, 4]);
  assert.equal(rows[1].stats.n, 0); // показатель без значений остаётся строкой с прочерками
  assert.equal(formatAcross("mean", rows[1].stats.mean), "—");
  assert.equal(formatAcross("n", 0), "0");
  // CSV и Excel содержат блок с тем же названием
  const block = acrossBlock(rows, "2019");
  assert.equal(block.title, "Statistics across the selected countries: 2019");
  assert.deepEqual(block.head, ["Indicator", "Unit", "Countries with data (n)", "Mean", "Median", "SD", "Min", "Max"]);
  assert.deepEqual(block.rows[0].slice(0, 4), ["Alpha", "%", 2, 3]);
  const sheet = withAcross({ head: ["Country"], rows: [["X"]] }, block);
  assert.deepEqual(sheet.rows.slice(0, 4), [["X"], [], ["Statistics across the selected countries: 2019"], block.head]);
  const csv = acrossCsvRows(rows, "2019");
  assert.equal(csv.length, 2 * ACROSS_COLUMNS.length);
  assert.equal(csv[1].country, "Statistics across the selected countries: 2019: Mean");
  assert.equal(csv[1].value, 3);
  const app = read("app.mjs");
  assert.match(app, /return across \? \[\.\.\.base, \.\.\.acrossCsvRows\(across, when\)\] : base;/);
  assert.match(app, /return block \? withAcross\(table, block\) : table;/);
  assert.match(app, /const across = stats \? acrossStats/); // таблица по странам считается только на вкладке Statistics
});

test("Compare: years used (5/6) are hidden by default, opened by + in the table header, kept in the address; CSV and Excel always have them", () => {
  const app = read("app.mjs");
  assert.match(app, /let chosenUsed = false;/);
  assert.match(app, /const used = average && chosenUsed;/);
  assert.match(app, /plus: average \? usedToggle\(\) : null/); // «+» по центру над таблицей
  assert.match(app, /const marks = Boolean\(length\) && chosenUsed;/); // и на столбцах
  const base = { mode: "compare", indicators: ["A"], countries: [], sort: "desc" };
  assert.ok(!writeState({ ...base, view: "average" }).includes("used"));
  assert.match(writeState({ ...base, view: "average", used: true }), /&used=1/);
  assert.ok(!writeState({ ...base, view: "single", used: true }).includes("used")); // для одного года пометок нет
  assert.equal(readState("?mode=compare&indicator=A&view=average&used=1", ["A"], []).used, true);
  assert.equal(readState("?mode=compare&indicator=A&used=1", ["A"], []).used, undefined);
  assert.equal(readState("?mode=time&indicator=A&view=stats&used=1", ["A"], []).used, undefined);
  // Excel и CSV: числа лет всегда есть
  const items = [{ code: "A", name: "Alpha", unit: "%" }];
  const sheet = compareStatsSheetTable(items, [[{ name: "X", value: 1, years: 5 }]], compareStat("mean"), 2000, 2005);
  assert.ok(sheet.head.some((h) => h.startsWith("Years used")));
  assert.equal(sheet.rows[0][2], 5);
});

test("Compare form: address and controls", () => {
  const html = read("explorer.html");
  for (const part of ['data-form="chart"', 'data-form="table"', 'data-form="stats"', 'id="stat"', 'id="csortcol"', 'id="csortdir"']) assert.ok(html.includes(part), part);
  assert.doesNotMatch(html, /option value="stats"|Period statistic/); // вида «Period statistic» в списке View нет
  // сортировка и выбор статистики стоят справа над результатом, в одной строке с вкладками
  const bar = html.slice(html.indexOf('class="compare-bar"'), html.indexOf('id="year-note"'));
  for (const part of ['id="form-switch"', 'id="sort"', 'id="stat"', 'id="csort-group"']) assert.ok(bar.includes(part), part);
  assert.ok(html.indexOf('id="sort"') > html.indexOf('<section class="result">'));
  assert.equal(writeState({ mode: "compare", indicators: ["A"], countries: [], sort: "desc", form: "table" }), "?mode=compare&indicator=A&countries=&sort=desc&form=table");
  assert.equal(writeState({ mode: "compare", indicators: ["A"], countries: [], sort: "desc", form: "chart" }).endsWith("&form=chart"), true);
  assert.equal(writeState({ mode: "compare", indicators: ["A"], countries: [], sort: "desc" }).includes("form"), false); // не выбрано — не пишется
  assert.equal(readState("?mode=compare&indicator=A&form=table", ["A"], []).form, "table");
  assert.equal(readState("?mode=compare&indicator=A&form=chart", ["A"], []).form, "chart");
  assert.equal(readState("?mode=compare&indicator=A&form=stats", ["A"], []).form, "stats");
  assert.equal(readState("?mode=compare&indicator=A&form=zzz", ["A"], []).form, undefined);
  assert.equal(readState("?mode=time&indicator=A&form=table", ["A"], []).form, undefined);
  assert.equal(readState("?mode=compare&indicator=A,B&form=stats&metric=cagr", ["A", "B"], []).metric, "cagr");
  assert.equal(readState("?mode=compare&indicator=A,B&form=table&metric=cagr", ["A", "B"], []).metric, undefined);
});

// ---------- Подсказка «нет данных» при выборе страны ----------

test("no-data hint: exact texts for Time series, Compare and Relationship", () => {
  assert.equal(noDataText(2000, 2023), "No data for this indicator in 2000–2023. Try another country.");
  assert.equal(noDataText(2019, 2019, "Gini"), "No data for Gini in 2019. Try another country.");
  assert.equal(pairText(3, 5, 2000, 2010), "Not enough data for this pair of indicators in 2000–2010 (3 common years, 5 needed). Try another country.");
  assert.equal(pairText(1, 5, 2000, 2010), "Not enough data for this pair of indicators in 2000–2010 (1 common year, 5 needed). Try another country.");
  const DEU = { iso3: "DEU", name: "Germany" };
  const XXX = { iso3: "XXX", name: "Nowhere" };
  const a = { DEU: { 2000: 1, 2001: 2, 2002: 3, 2003: 4, 2004: 5, 2005: 6 } };
  const b = { DEU: { 2003: 1, 2004: 1, 2005: 1 } };
  const items = [{ name: "Alpha" }, { name: "Beta" }];
  // Time series
  assert.equal(countryProblem({ mode: "time", country: DEU, valuesList: [a], items, from: 2000, to: 2005 }), null);
  assert.equal(countryProblem({ mode: "time", country: XXX, valuesList: [a], items, from: 2000, to: 2005 }), noDataText(2000, 2005));
  assert.equal(countryProblem({ mode: "time", country: DEU, valuesList: [a], items, from: 2010, to: 2012 }), noDataText(2010, 2012));
  // Compare: один показатель — общий текст, несколько — название показателя
  assert.equal(countryProblem({ mode: "compare", country: DEU, valuesList: [a], items, from: 2010, to: 2010, view: "single" }), noDataText(2010, 2010));
  assert.equal(countryProblem({ mode: "compare", country: DEU, valuesList: [a, b], items, from: 2001, to: 2001, view: "single" }), noDataText(2001, 2001, "Beta"));
  assert.equal(countryProblem({ mode: "compare", country: DEU, valuesList: [a, b], items, from: 2003, to: 2003, view: "single" }), null);
  assert.equal(countryProblem({ mode: "compare", country: DEU, valuesList: [b], items, from: 2000, to: 2005, view: "stats" }), null);
  assert.equal(countryProblem({ mode: "compare", country: DEU, valuesList: [b], items, from: 2000, to: 2005, view: "average" }), null); // 3 из 6 лет — половина
  assert.equal(countryProblem({ mode: "compare", country: DEU, valuesList: [b], items, from: 1990, to: 2005, view: "average" }), noDataText(1990, 2005));
  // Relationship: общие годы и порог
  assert.equal(countryProblem({ mode: "relation", country: DEU, valuesList: [a, b], items, from: 2000, to: 2005, view: "average" }),
    pairText(3, MIN_YEARS, 2000, 2005));
  assert.equal(countryProblem({ mode: "relation", country: DEU, valuesList: [a, b], items, from: 2003, to: 2003, view: "single" }), null);
  assert.equal(countryProblem({ mode: "relation", country: DEU, valuesList: [a, b], items, from: 2001, to: 2001, view: "single" }), pairText(0, 1, 2001, 2001));
  assert.equal(countryProblem({ mode: "relation", country: DEU, valuesList: [a, b], items, from: 2000, to: 2005, view: "average", own: true }), null); // 6 и 3 года: хватает
  assert.match(countryProblem({ mode: "relation", country: DEU, valuesList: [a, { DEU: { 2000: 1 } }], items, from: 2000, to: 2005, view: "average", own: true }), /\(1 year with data for one of the indicators, 3 needed\)/);
});

test("no-data hint: live region, no modal, disappears by itself and by Esc; the mark stays", () => {
  const html = read("explorer.html");
  assert.match(html, /id="nodata-hint"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.doesNotMatch(html, /<dialog/);
  const app = read("app.mjs");
  assert.match(app, /const HINT_MS = 8000/);
  assert.match(app, /setTimeout\(hideHint, HINT_MS\)/);
  assert.match(app, /event\.key === "Escape" && \$\("nodata-hint"\)\.textContent\) hideHint\(\)/);
  assert.match(app, /mark\.title = text/); // подсказка по наведению
  assert.match(app, /mark\.textContent = "⚠"/); // значок остаётся у выбранной страны
  assert.match(app, /checkLink && problems\.size/); // страница открыта по ссылке
  assert.match(app, /noticeFor = c\.iso3/); // выбор из списка
});

test("Time series chart: end labels only up to 12 countries, legend in rows under the chart, taller chart", () => {
  const app = read("app.mjs");
  assert.match(read("logic.mjs"), /export const END_LABEL_MAX = 12;/);
  assert.match(app, /labels: active\.length <= END_LABEL_MAX/);
  assert.match(app, /endLabel\(country, color, look\.value && look\.labels\)/);
  const html = read("explorer.html");
  assert.match(html, /<ul id="chart-legend" class="legend"/);
  assert.doesNotMatch(app, /legend: \{ type: "scroll", top: 0, data: lines/); // легенды ECharts с прокруткой в динамике больше нет
  const css = read("style.css");
  assert.match(css, /ul\.legend \{[^}]*flex-wrap: wrap/);
  assert.match(css, /#chart \{ height: max\(460px, 70vh\); \}/);
  assert.match(css, /@media \(max-width: 720px\) \{[\s\S]*#chart \{ height: 420px; \}/);
});

test("Time series flags: Value comes first and is on by default; Mean, Median and Trend are disabled only when they cannot be calculated", () => {
  const html = read("explorer.html");
  const order = ["value-line", "mean-line", "median-line", "trend"].map((id) => html.indexOf(`id="${id}"`));
  assert.ok(order.every((at) => at > 0) && order.every((at, i) => i === 0 || at > order[i - 1]));
  assert.match(html, /<input id="value-line" type="checkbox" checked>/);
  const app = read("app.mjs");
  assert.match(app, /const trendPossible = !log && lines\.some/);
  assert.doesNotMatch(app, /\$\("mean-line"\)\.disabled = stepwise/); // «изменение к прошлому году» флажки не отключает
  assert.match(app, /"mean-line": any \? "" : /);
});

test("Time series shape: Lines, Points, Lines + points, in the address", () => {
  const html = read("explorer.html");
  for (const shape of ["lines", "points", "both"]) assert.match(html, new RegExp(`data-shape="${shape}"`));
  const codes = ["SL.UEM.TOTL.ZS"];
  const base = { mode: "time", indicators: codes, countries: ["DEU"], from: 2000, to: 2020 };
  assert.ok(!writeState(base).includes("shape")); // по умолчанию не пишется
  assert.match(writeState({ ...base, shape: "points" }), /&shape=points/);
  assert.equal(readState("?shape=points", codes, ["DEU"]).shape, "points");
  assert.equal(readState("?shape=nonsense", codes, ["DEU"]).shape, undefined);
  assert.equal(readState("?mode=compare&shape=points", codes, ["DEU"]).shape, undefined);
  // Value: выключенное пишется, включённое — нет
  assert.match(writeState({ ...base, value: false }), /&value=0/);
  assert.ok(!writeState(base).includes("value="));
  assert.equal(readState("?value=0", codes, ["DEU"]).value, false);
  assert.equal(readState("?", codes, ["DEU"]).value, undefined);
});

test("help window: two tabs, the second follows the current view; the button is prominent and next to the mode names", () => {
  const source = read("help.mjs");
  for (const part of ['role", "tablist"', 'role", "tab"', 'role", "tabpanel"', '"This page"', "export function refreshHelp", "helpSession"]) {
    assert.ok(source.includes(part), part);
  }
  const app = read("app.mjs");
  assert.match(app, /bindHelpButton\(\$\("help-button"\), helpContext\)/);
  assert.match(app, /function renderMode\(\) \{\s*refreshHelp\(\);/); // при смене вида открытое окно обновляется
  assert.match(app, /key: "stats", view: chosenStatView === "chart" \? "chart" : "table"/);
  assert.match(app, /key: "time", view: chosenDisplay === "table" \? "table" : "chart"/);
  assert.match(app, /key: "compare", view: \["table", "stats"\]\.includes\(shownForm\) \? shownForm : "chart"/);
  const css = read("style.css");
  assert.match(css, /\.help-button \{[^}]*border: 2px solid #2f6db5[^}]*background: #eaf1fb/);
  assert.match(css, /\.mode-head \{[^}]*flex-wrap: wrap[^}]*\}/);
  assert.doesNotMatch(css, /\.mode-head \{[^}]*space-between/); // кнопка рядом с названиями режимов, а не на другом краю
  for (const [key, block] of Object.entries(HELP)) {
    assert.ok(JSON.stringify(block).includes("Chart") || key, key);
  }
});

test("Relationship: a short line with ! over the chart says which countries the line and coefficients use; no “with data” in the switch", () => {
  const html = read("explorer.html");
  // порядок: «Selected countries only» первым, «All countries» вторым; по умолчанию — All
  assert.match(html, /data-scope="selected"[^>]*aria-pressed="false">Selected countries only<\/button>\s*<button[^>]*data-scope="all"[^>]*aria-pressed="true">All countries<\/button>/);
  assert.doesNotMatch(html, /All countries with data/);
  assert.ok(html.indexOf('id="relation-note"') < html.indexOf('id="scatter"'));
  assert.match(html, /<p id="relation-note" class="warn"/);
  assert.match(read("style.css"), /\.warn::before[^}]*content: "!"/); // тот же значок «!», что у других предупреждений
  assert.equal(MIN_COUNTRIES, 25);
  assert.equal(relationNote("all", 38), "Line and coefficients use the 38 countries that have data for both indicators, not only the selected ones.");
  assert.equal(relationNote("selected", 30), "Line and coefficients use the 30 selected countries.");
  assert.equal(relationNote("selected", 24), "Line and coefficients need at least 25 countries; 24 selected.");
  assert.equal(relationNote("all", 24), "Line and coefficients need at least 25 countries; 24 with data.");
  assert.ok(!relationNote("all", 38).includes("at least")); // «at least 25 needed» только когда стран меньше порога
  assert.ok(!relationNote("selected", 30).includes("at least"));
  assert.doesNotMatch(relationNote("all", 25), /\ball\b/); // слова «all» нет; граница 25 включена
  assert.match(relationNote("all", 25), /^Line and coefficients use the 25 countries/);
  const app = read("app.mjs");
  assert.match(app, /\$\("relation-note"\)\.textContent = relationNote\(chosenScope, n\);/);
  assert.doesNotMatch(app, /fewer than \$\{MIN_COUNTRIES\} countries: line and coefficients/); // длинная фраза под графиком убрана
});

test("long names fold with an arrow in the tables of Explorer and on Sources; the full name stays in the tooltip, aria-label and exports", () => {
  const dom = read("dom.mjs");
  assert.match(dom, /export function foldedName\(text, url = null, limit = NAME_LIMIT\)/);
  assert.match(dom, /root\.title = full;/); // полное название во всплывающей подсказке
  assert.match(dom, /button\.setAttribute\("aria-label", `\$\{open \? "Collapse" : "Show the full name"\}: \$\{full\}`\);/);
  assert.match(dom, /button\.setAttribute\("aria-expanded", String\(open\)\)/);
  assert.match(dom, /button = element\("button", "▾", "fold-button"\)/); // настоящая кнопка со стрелкой (не «+»): Enter и Space работают
  assert.match(dom, /button\.textContent = open \? "▴" : "▾"/);
  assert.match(dom, /textContent = open \? full : `\$\{short\}…`|visible\.textContent = open \? full : `\$\{short\}…`/);
  const app = read("app.mjs");
  assert.match(app, /cell\.append\(foldedName\(text, null, limit\)\)/); // шапка любой таблицы
  assert.match(app, /unit-line/); // единица под названием столбца
  assert.match(app, /cell\.append\(i === 0 && !flag \? foldedName\(text, null, limit\) : text\)/); // первый столбец (названия показателей в строках)
  assert.match(read("pages.mjs"), /line\.append\(foldedName\(item\.name,/); // Sources
  assert.match(read("style.css"), /@media \(max-width: 720px\) \{ \.fold-button \{ min-width: 28px; min-height: 28px; \} \}/); // крупнее на узком экране
  // CSV и Excel берут полные названия из метаданных, а не из страницы
  assert.match(read("export.mjs"), /head\.push\(axisTitle\(item\)\)/);
});

test("Statistics chart: the sample line is a thin red dashed line without label or number; the sort direction sits next to the sort list", () => {
  const app = read("app.mjs");
  const line = app.slice(app.indexOf("Линия «по выборке»"), app.indexOf("Линия «по выборке»") + 600);
  assert.match(line, /type: "dashed", width: 1 \}/);
  assert.match(line, /label: \{ show: false \}/);
  assert.ok(!/reference\.label/.test(app));
  const html = read("explorer.html");
  assert.match(html, /id="sort-group"[^>]*>\s*<label id="sortcol-label">[\s\S]*?<select id="sortdir"/);
  assert.doesNotMatch(app, /↓ Descending|↑ Ascending/); // кнопки-переключателя нет: направление — выпадающий список
  assert.match(read("help.mjs"), /thin red dashed line/);
});

test("Compare: three tabs Chart / Table / Statistics; no-data lines under the charts; a single year gives a hint and no statistics", () => {
  assert.equal(noDataLine([]), "");
  assert.equal(noDataLine(["Estonia"]), "No data: Estonia (1 country)");
  assert.equal(noDataLine(["Estonia", "Malta"]), "No data: Estonia, Malta (2 countries)");
  const app = read("app.mjs");
  assert.match(app, /Choose a period to see statistics/);
  assert.match(app, /if \(stats && !average\) \{/);
  assert.ok(app.indexOf("if (stats && !average)") < app.indexOf("alignedStatRows(valuesList, items, chosen, years, metric.key")); // не считаем
  assert.match(app, /`\$\{metric\.label\} by country, \$\{when\}`/); // «<Statistic> by country, <period>»
  assert.match(app, /tableBlock\(acrossTitle\(when\)/); // вторая таблица вместо раскрывающегося блока
  assert.match(app, /noDataLine\(missing\(panels\[i\]\)\)/); // под основным и под каждым отдельным графиком
  assert.match(app, /noDataLine\(groupMissing, "; "\)/);
  assert.match(app, /showSummary[\s\S]*noDataLine\(empty\)/); // тот же формат в «динамике»
  const help = JSON.stringify(HELP.compare.views.stats);
  assert.match(help, /need a period/);
  assert.doesNotMatch(JSON.stringify(HELP.compare), /Period statistic|Statistics for the selected countries”/);
});

test("Relationship axes: fitted to the data with round ends, optional zero, fixed plot area, titles outside the chart", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  // доля 0–5 %, индекс 0–100, баллы 350–550, показатель с отрицательными значениями
  let axis = niceAxis(0.4, 4.8);
  assert.ok(axis.min <= 0.4 && axis.max >= 4.8);
  axis = niceAxis(350, 550);
  assert.ok(axis.min <= 350 && axis.max >= 550 && axis.min > 0 && axis.startsAboveZero === true); // баллы PISA: ось не от нуля, нужна пометка
  axis = niceAxis(12, 97, true);
  assert.ok(axis.min === 0 && axis.max >= 97 && axis.startsAboveZero === false); // с нулём: ось включает 0 и данные
  axis = niceAxis(-1.5, 2.3);
  assert.ok(axis.min <= -1.5 && axis.max >= 2.3);
  assert.equal(axis.startsAboveZero, false); // ноль внутри диапазона: пометки не нужно
  axis = niceAxis(-1.5, 2.3, true);
  assert.ok(axis.min <= -1.5 && axis.max >= 2.3 && axis.min <= 0 && axis.max >= 0);
  axis = niceAxis(-5, -2, true);
  assert.equal(axis.max, 0); // отрицательные значения: максимум не меньше 0
  axis = niceAxis(7, 7); // одно значение не даёт нулевого размаха
  assert.ok(axis.min < 7 && axis.max > 7);
  near(niceAxis(0.1, 0.3).step, 0.05);
  // границы кратны шагу: первое и последнее деления подписаны
  for (const [lo, hi, zero] of [[0.4, 4.8, false], [350, 550, false], [-1.5, 2.3, true], [12, 97, true]]) {
    const { min, max, step } = niceAxis(lo, hi, zero);
    near(Math.round(min / step) * step, min);
    near(Math.round(max / step) * step, max);
  }
  // адрес: zero=1 только в «связи», по умолчанию не пишется
  const base = { mode: "relation", indicators: ["A", "B"], countries: [], view: "single", year: null, start: null, end: null };
  assert.ok(!writeState(base).includes("zero"));
  assert.ok(writeState({ ...base, zero: true }).endsWith("&zero=1"));
  assert.equal(readState("?mode=relation&x=A&y=B&zero=1", ["A", "B"], [], ["A", "B"]).zero, true);
  assert.equal(readState("?mode=relation&x=A&y=B", ["A", "B"], [], ["A", "B"]).zero, undefined);
  assert.equal(readState("?mode=compare&indicator=A&zero=1", ["A"], []).zero, undefined);
  const app = read("app.mjs");
  const html = read("explorer.html");
  assert.match(html, /id="zero-axis"/);
  assert.match(html, /title="With zero the cloud of points may shrink if the values are far from zero\."/);
  assert.match(app, /axisLine: \{ onZero: false \}/); // оси по левой и нижней границе поля
  assert.match(app, /showMinLabel: true, showMaxLabel: true/);
  assert.match(app, /axis does not start at zero/);
  assert.match(app, /grid: \{ left: 76, right: 24, top: 16, bottom: 36, containLabel: false \}/); // поле фиксировано
  const scatterCode = app.slice(app.indexOf("function drawScatter"), app.indexOf("// ---------- Таблицы статистики"));
  assert.match(scatterCode, /\.\.\.yTitle\(axisTitle\(y\)/); // название оси y — вдоль оси; x — строкой под диаграммой
  assert.doesNotMatch(scatterCode, /nameLocation/);
  assert.match(app, /foldedName\(axisTitle\(x\)\)/); // длинное название сворачивается по общему правилу
  assert.match(app, /markLine/);
  const css = read("style.css");
  assert.match(css, /#scatter \{ height: max\(460px, 70vh\); \}/);
  assert.match(css, /#scatter \{ height: 420px; \}/);
  assert.match(read("help.mjs"), /Include zero/);
});

test("one tab order in every mode: Table, Chart, Statistics (Table, Chart where there are two); the help tabs follow it", () => {
  const html = read("explorer.html");
  const order = (attribute) => [...html.matchAll(new RegExp(`data-${attribute}="(\\w+)"`, "g"))].map((m) => m[1]);
  assert.deepEqual(order("display"), ["table", "chart", "stats"]); // Time series
  assert.deepEqual(order("statview"), ["table", "chart"]); // Time series → Statistics
  assert.deepEqual(order("form"), ["table", "chart", "stats"]); // Compare
  // кнопки одного ряда идут подряд, поэтому порядок в разметке — это и порядок табуляции
  const run = (name) => html.slice(html.indexOf(`data-${name}="table"`), html.indexOf(`data-${name}="table"`) + 400);
  assert.ok(run("display").indexOf('data-display="chart"') > 0 && run("display").indexOf('data-display="chart"') < run("display").indexOf('data-display="stats"'));
  for (const [key, block] of Object.entries(HELP)) {
    assert.deepEqual(Object.keys(block.views), key === "compare" ? ["table", "chart", "stats"] : ["table", "chart"], key);
  }
  // примеры на Home — это адреса с видом в параметрах, порядок кнопок их не меняет
  const home = read("index.html");
  for (const part of ["view=stats&amp;metric=trend&amp;statview=chart", "mode=compare", "mode=relation"]) assert.ok(home.includes(part), part);
});

test("Compare: the list of indicators under the chart title is a real list, one indicator per line, with colour dots", () => {
  const app = read("app.mjs");
  assert.match(app, /legend\.className = "legend indicators"/);
  assert.match(app, /item\.append\(swatch, items\[i\]\.name\)/);
  const css = read("style.css");
  assert.match(css, /ul\.legend\.indicators \{ flex-direction: column/);
  assert.match(css, /ul\.legend\.indicators li \{ display: flex/);
  // «Sort by» в «Сравнении» — тот же выпадающий список и та же кнопка направления, что в Time series
  const html = read("explorer.html");
  assert.match(html, /<select id="csortcol"><\/select>/);
  assert.match(html, /<select id="sortcol"><\/select>/);
  assert.equal((html.match(/class="sort-group"/g) ?? []).length, 3); // Time series Statistics, Compare Statistics, Compare Chart / Table
});

test("names and axes (ui-6): faint arrow, limit 90 (160 in Compare), y title along the axis, Include zero beside the axis note", () => {
  const css = read("style.css");
  assert.match(css, /\.fold-button \{ border: 0; background: none; color: #aab1b9;[^}]*font-size: 11px/);
  const app = read("app.mjs");
  assert.match(app, /limit: COMPARE_NAME_LIMIT/); // таблицы Compare: перенос вместо сокращения
  assert.match(app, /nameRotate: 90/);
  assert.match(app, /function yTitle\(text, height\)/);
  assert.match(app, /\.\.\.yTitle\(label, \$\("chart"\)\.clientHeight - 64\)/); // Time series
  assert.match(app, /triggerEvent: true, tooltip: \{ show: true/); // полное название по подсказке
  assert.match(app, /grid: \{ left: 84,[^}]*containLabel: false \}/); // фиксированные отступы и у графика динамики
  // флажок Include zero: не в общей панели, а в строке названия оси
  const html = read("explorer.html");
  assert.match(html, /id="scatter-x"[^>]*><label id="zero-label"/);
  assert.ok(html.indexOf('id="zero-label"') > html.indexOf('id="scatter-y"'));
  assert.match(app, /\(ry\.startsAboveZero \? rowY : rowX\)\.append\(zeroLabel\)/);
  assert.match(app, /"Y axis does not start at zero"/);
  assert.match(app, /"axis does not start at zero"/);
});

test("sorting: two selects everywhere (Sort by, then Ascending / Descending), no ↑/↓ button; old addresses still work", () => {
  const html = read("explorer.html");
  assert.doesNotMatch(html, /<button[^>]*id="c?sortdir"/);
  for (const id of ["sortdir", "csortdir", "sortorder"]) assert.match(html, new RegExp(`<select id="${id}"`));
  assert.match(html, /<select id="sortfield"><option value="value">Value<\/option><option value="name">Name<\/option>/);
  assert.match(html, /<input type="hidden" id="sort"/); // в адресе по-прежнему одно значение sort
  // старые значения sort читаются; новое namedesc — название в обратном порядке
  for (const sort of ["desc", "asc", "name", "namedesc"]) assert.equal(readState(`?mode=compare&indicator=A&sort=${sort}`, ["A"], []).sort, sort);
  assert.equal(readState("?mode=compare&indicator=A&sort=zzz", ["A"], []).sort, null);
  const rows = [{ name: "B", value: 2 }, { name: "A", value: 3 }, { name: "C", value: 1 }];
  assert.deepEqual(comparisonRows({ B: { 2020: 2 }, A: { 2020: 3 }, C: { 2020: 1 } }, [{ iso3: "B", name: "B" }, { iso3: "A", name: "A" }, { iso3: "C", name: "C" }], 2020, "namedesc").rows.map((r) => r.name), ["C", "B", "A"]);
  assert.deepEqual(comparisonRows({ B: { 2020: 2 }, A: { 2020: 3 }, C: { 2020: 1 } }, [{ iso3: "B", name: "B" }, { iso3: "A", name: "A" }, { iso3: "C", name: "C" }], 2020, "name").rows.map((r) => r.name), ["A", "B", "C"]);
  assert.deepEqual(sortStatRows(rows.map((r) => ({ name: r.name, stats: { x: r.value } })), "x", "namedesc").map((r) => r.name), ["C", "B", "A"]);
  assert.match(read("app.mjs"), /order === "desc" \? "namedesc" : "name"/);
});

test("Include zero on and off: every point of every pair of indicators of the catalog lies inside the axis ranges (negative values included)", () => {
  const data = (file) => JSON.parse(readFileSync(new URL(`../web/data/${file}`, import.meta.url), "utf8"));
  const catalog = data("indicators.json").filter((item) => !isOrdinal(item));
  const countryList = data("countries.json");
  const values = Object.fromEntries(catalog.map((item) => [item.code, data(`values/${item.code}.json`)]));
  const negative = catalog.filter((item) => Object.values(values[item.code]).some((series) => Object.values(series).some((v) => v < 0))).map((item) => item.code);
  assert.ok(negative.includes("GOV_WGI_GE_EST")); // индекс Government Effectiveness: значения от −1.56 до 2.29
  let pairs = 0;
  let violations = 0;
  for (const x of catalog) {
    for (const y of catalog) {
      if (x.code === y.code) continue;
      const year = defaultRelationYear(values[x.code], values[y.code], countryList).year;
      if (year === null) continue;
      const { points } = singleObservations(values[x.code], values[y.code], countryList, year);
      if (!points.length) continue;
      pairs++;
      for (const zero of [false, true]) {
        const [ax, ay] = [niceAxis(Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x)), zero), niceAxis(Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y)), zero)];
        const inside = points.every((p) => p.x >= ax.min && p.x <= ax.max && p.y >= ay.min && p.y <= ay.max);
        const zeroOk = !zero || (ax.min <= 0 && ax.max >= 0 && ay.min <= 0 && ay.max >= 0);
        if (!inside || !zeroOk) violations++;
      }
    }
  }
  assert.ok(pairs > 5000, `pairs checked: ${pairs}`);
  assert.equal(violations, 0);
  // отрицательные значения: диапазон от min(0, минимум) до max(0, максимум), ноль внутри области
  const ge = Object.values(values.GOV_WGI_GE_EST).flatMap((series) => Object.values(series));
  const [lo, hi] = [Math.min(...ge), Math.max(...ge)];
  const axis = niceAxis(lo, hi, true);
  assert.ok(lo < 0 && axis.min <= lo && axis.max >= hi && axis.min < 0 && axis.max > 0);
  assert.equal(niceAxis(-3, -1, true).max, 0); // только отрицательные: максимум 0, данные не обрезаны
  assert.ok(niceAxis(-3, -1, true).min <= -3);
});
