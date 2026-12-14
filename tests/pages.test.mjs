// Страницы сайта: ссылки не битые, адреса с настройками читаются как есть, предупреждения на месте.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { groupSources, indicatorFacts, readState, writeState } from "../web/logic.mjs";

const web = new URL("../web/", import.meta.url);
const read = (name) => readFileSync(new URL(name, web), "utf8");
const pages = readdirSync(web).filter((name) => name.endsWith(".html"));
const links = (html) => [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));
const internal = (url) => !/^https?:/.test(url);
const hasData = existsSync(new URL("data/indicators.json", web));
const json = (name) => JSON.parse(read(`data/${name}`));

test("есть шесть страниц, и в шапке каждой ссылки на все", () => {
  assert.deepEqual([...pages].sort(), ["about.html", "analyses.html", "explorer.html", "index.html", "methodology.html", "sources.html"]);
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
  assert.equal(examples.length, 3);
  const modes = examples.map((url) => {
    const search = url.slice(url.indexOf("?"));
    const state = readState(search, codes, countries);
    const params = new URLSearchParams(search);
    const asked = state.mode === "relation" ? [params.get("x"), params.get("y")] : params.get("indicator").split(",");
    assert.deepEqual(state.indicators, asked, url);
    assert.equal((state.countries ?? []).join(","), params.get("countries"), url);
    return state.mode;
  });
  assert.deepEqual(modes, ["time", "compare", "relation"]);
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
