// Экспорт в Excel: архив и листы читаются независимым кодом на Python (tests/xlsx_check.py).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { compareSheetTable, exportWorkbook, notesRows, relationSheetTable, SOURCE_NOTE, sourcesRows, SOURCES_HEADER, timeSheetTable } from "../web/export.mjs";
import { csvRowsCompare, csvRowsRelation } from "../web/logic.mjs";
import { buildXlsx, columnName, crc32, sheetName, xmlEscape, zipStore } from "../web/xlsx.mjs";

const checker = fileURLToPath(new URL("./xlsx_check.py", import.meta.url));
const webData = new URL("../web/data/", import.meta.url);

function inspect(bytes) {
  const dir = mkdtempSync(join(tmpdir(), "xlsx-"));
  try {
    const file = join(dir, "book.xlsx");
    writeFileSync(file, bytes);
    return JSON.parse(execFileSync("python", ["-X", "utf8", "-I", checker, file], { encoding: "utf8" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("CRC-32 gives the standard check value", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
});

test("column letters, sheet names and XML escaping", () => {
  assert.deepEqual([0, 1, 25, 26, 27, 701, 702].map(columnName), ["A", "B", "Z", "AA", "AB", "ZZ", "AAA"]);
  assert.equal(sheetName("Data"), "Data");
  assert.equal(sheetName("a/b:c*d?e[f]g\\h"), "a b c d e f g h");
  assert.equal(sheetName("x".repeat(50)).length, 31);
  assert.equal(sheetName("  "), "Sheet");
  assert.equal(xmlEscape('a&b<c>"d"\u0001\u000b'), "a&amp;b&lt;c&gt;&quot;d&quot;");
  assert.equal(xmlEscape("ü × — Ж"), "ü × — Ж");
});

test("the archive is a valid ZIP with the expected parts", () => {
  const bytes = buildXlsx([{ name: "A", rows: [["x"]] }, { name: "B", rows: [[1]] }]);
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), "PK");
  const found = inspect(bytes);
  assert.deepEqual(found.names, [
    "[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml",
    "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml",
  ]);
  assert.deepEqual(Object.keys(found.sheets), ["A", "B"]);
  // один и тот же вход — один и тот же файл
  assert.deepEqual(buildXlsx([{ name: "A", rows: [["x"]] }, { name: "B", rows: [[1]] }]), bytes);
  assert.deepEqual(zipStore([{ name: "a.txt", data: "hello" }]).slice(0, 4), new Uint8Array([0x50, 0x4b, 3, 4]));
});

test("numbers stay numbers, gaps stay empty, text is kept as text", () => {
  const rows = [
    ["Country", "Value (%)", "Note"],
    ["Germany", 1.5, "a & b <x> \"q\""],
    ["Poland", null, ""],
    ["Zero", 0, "=1+1"],
    ["Negative", -2.5, "ü × — Ж"],
    ["Tiny", 1e-7, "line\nbreak"],
    ["Bad", Number.NaN, undefined],
  ];
  const sheet = inspect(buildXlsx([{ name: "Data", rows, freezeRows: 1 }])).sheets.Data;
  assert.equal(sheet.frozen, true);
  assert.deepEqual(sheet.rows, [
    ["Country", "Value (%)", "Note"],
    ["Germany", 1.5, "a & b <x> \"q\""],
    ["Poland", null, null],
    ["Zero", 0, "=1+1"],
    ["Negative", -2.5, "ü × — Ж"],
    ["Tiny", 1e-7, "line\nbreak"],
    ["Bad", null, null],
  ]);
});

test("a workbook needs sheets with different names", () => {
  assert.throws(() => buildXlsx([]), /at least one sheet/);
  assert.throws(() => buildXlsx([{ name: "A", rows: [] }, { name: "a", rows: [] }]), /different/);
});

const items = [
  { code: "A.1", name: "Unemployment", unit: "% of labor force", source: "World Bank", source_organization: "ILO", license: "CC BY-4.0",
    source_url: "https://example.org/a", downloaded: "2026-12-08" },
  { code: "B", name: "Gini", unit: "Gini index, 0-100", source: "SWIID", source_version: "SWIID 9.8", license: "CC BY-NC", license_verified: false },
];

test("Sources sheet: every indicator with unit, source, license, version, link and citation; unknown stays empty", () => {
  const rows = sourcesRows(items);
  assert.deepEqual(rows[0], SOURCES_HEADER);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1].slice(0, 9), ["A.1", "Unemployment", "% of labor force", "World Bank", "ILO", "", "CC BY-4.0", "https://example.org/a", "2026-12-08"]);
  assert.equal(rows[1][9], "World Bank. Unemployment. https://example.org/a. downloaded 2026-12-08");
  assert.equal(rows[2][5], "SWIID 9.8");
  assert.equal(rows[2][6], "CC BY-NC [not verified]");
  assert.equal(rows[2][7], "");
});

test("Notes sheet: settings, export date, missing-data rule and the caution about source errors", () => {
  const rows = notesRows([["Mode", "Time series"], ["Period", "2000–2020"], ["Transformation", ""]], "2026-12-18", "explorer.html?mode=time");
  const text = rows.map((row) => row.join(": ")).join("\n");
  assert.deepEqual(rows[0], ["Field", "Value"]);
  assert.match(text, /Exported: 2026-12-18/);
  assert.match(text, /Mode: Time series/);
  assert.doesNotMatch(text, /Transformation/); // пустое не пишется
  assert.match(text, /empty cell means missing data/i);
  assert.ok(text.includes(SOURCE_NOTE));
});

test("workbook: Data, Sources and Notes are written and read back", () => {
  const table = { head: ["Year", "Germany", "Poland"], rows: [[2000, 7.92, null], [2001, 7.77, 18.44], [2002, 0, 20.21]] };
  const found = inspect(exportWorkbook({ table, items, settings: [["Mode", "Time series"]], date: "2026-12-18" }));
  assert.deepEqual(Object.keys(found.sheets), ["Data", "Sources", "Notes"]);
  assert.deepEqual(found.sheets.Data.rows, [["Year", "Germany", "Poland"], [2000, 7.92, null], [2001, 7.77, 18.44], [2002, 0, 20.21]]);
  assert.equal(found.sheets.Sources.rows.length, 3);
  assert.equal(found.sheets.Sources.rows[1][0], "A.1");
  assert.ok(found.sheets.Notes.rows.some((row) => row[1] === SOURCE_NOTE));
  assert.ok(found.sheets.Notes.rows.some((row) => row[0] === "Exported" && row[1] === "2026-12-18"));
  assert.ok(found.sheets.Data.frozen && found.sheets.Sources.frozen);
  assert.equal(found.sheets.Data.frozen_rows, 1); // Time series: одна строка заголовка, год отдельным столбцом
});

test("two-row header: names with units, then the year or period; both rows frozen, numbers are numbers", () => {
  const table = {
    head: ["Country", "Unemployment (%)", "Years used, A.1"], head2: ["Period", "average 2000–2001", "number of years with data (of 2)"],
    rows: [["Germany", 3, 2], ["Poland", null, 0]],
  };
  const found = inspect(exportWorkbook({ table, items, settings: [], date: "2026-12-18" }));
  assert.deepEqual(found.sheets.Data.rows, [table.head, table.head2, ["Germany", 3, 2], ["Poland", null, 0]]);
  assert.equal(found.sheets.Data.frozen_rows, 2);
  assert.equal(found.sheets.Sources.frozen_rows, 1);
  const single = inspect(exportWorkbook({ table: { head: ["Country", "Unemployment (%)"], head2: ["Year", 2001], rows: [["Germany", 4]] }, items, settings: [], date: "2026-12-18" }));
  assert.deepEqual(single.sheets.Data.rows.slice(0, 2), [["Country", "Unemployment (%)"], ["Year", 2001]]); // год — число
});

test("real data: a country-by-year table survives the round trip", { skip: !existsSync(new URL("indicators.json", webData)) }, () => {
  const read = (name) => JSON.parse(readFileSync(new URL(name, webData), "utf8"));
  const indicator = read("indicators.json").find((i) => i.code === "SL.UEM.TOTL.ZS");
  const values = read("values/SL.UEM.TOTL.ZS.json");
  const years = Array.from({ length: 30 }, (_, i) => 1995 + i);
  const countries = ["DEU", "POL", "XKX"];
  const rows = years.map((y) => [y, ...countries.map((c) => values[c]?.[y] ?? null)]);
  const found = inspect(exportWorkbook({ table: { head: ["Year", ...countries], rows }, items: [indicator], settings: [], date: "2026-12-18" }));
  assert.deepEqual(found.sheets.Data.rows.slice(1), rows);
});

// Если на компьютере есть openpyxl, файл открывается ещё и им (это не обязательно: тест тогда пропускается).
const hasOpenpyxl = (() => {
  try {
    execFileSync("python", ["-X", "utf8", "-I", "-c", "import openpyxl"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

test("openpyxl opens the workbook: three sheets, numbers are numbers, frozen header", { skip: !hasOpenpyxl }, () => {
  const table = { head: ["Year", "Germany", "Poland"], rows: [[2000, 7.92, null], [2001, 7.77, 18.44]] };
  const dir = mkdtempSync(join(tmpdir(), "xlsx-"));
  try {
    const file = join(dir, "book.xlsx");
    writeFileSync(file, exportWorkbook({ table, items, settings: [["Mode", "Time series"]], date: "2026-12-18" }));
    const code = [
      "import json, sys, openpyxl",
      "wb = openpyxl.load_workbook(sys.argv[1])",
      "ws = wb['Data']",
      "print(json.dumps({'sheets': wb.sheetnames, 'rows': [[c.value for c in r] for r in ws.iter_rows()], 'types': [type(c.value).__name__ for c in ws[2]], 'freeze': ws.freeze_panes}))",
    ].join("\n");
    const out = JSON.parse(execFileSync("python", ["-X", "utf8", "-I", "-c", code, file], { encoding: "utf8" }));
    assert.deepEqual(out.sheets, ["Data", "Sources", "Notes"]);
    assert.deepEqual(out.rows, [["Year", "Germany", "Poland"], [2000, 7.92, null], [2001, 7.77, 18.44]]);
    assert.deepEqual(out.types, ["int", "float", "NoneType"]);
    assert.equal(out.freeze, "A2");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const A = { code: "A.1", name: "Unemployment", unit: "%" };
const B = { code: "B", name: "Health expenditure (% of GDP)", unit: "% of GDP" };
const countries = [{ iso3: "DEU", name: "Germany" }, { iso3: "POL", name: "Poland" }];

test("sheet tables: no year or period inside any indicator name (all modes)", () => {
  const values = { DEU: { 2000: 2, 2001: 4 } };
  const heads = [
    compareSheetTable([A, B], [values, values], countries, 2000, 2001, "name", true),
    compareSheetTable([A], [values], countries, 2001, 2001, "name", false),
    relationSheetTable([{ name: "Germany", x: 1, y: 2, years: 2 }], A, B, true, false, "average 2000–2001"),
  ].flatMap((table) => table.head);
  for (const text of heads) assert.doesNotMatch(text, /\b(19|20)\d\d\b|average/, text);
});

test("sheet tables: time series keeps gaps empty and shows transformed values", () => {
  const values = { DEU: { 2000: 2, 2001: 4 }, POL: { 2001: 5 } };
  assert.deepEqual(timeSheetTable(values, countries, [2000, 2001]), { head: ["Year", "Germany", "Poland"], rows: [[2000, 2, null], [2001, 4, 5]] });
  assert.deepEqual(timeSheetTable(values, countries, [2000, 2001], "index", 2000).rows, [[2000, 100, null], [2001, 200, null]]);
});

test("sheet tables: compare lists every selected country, no data stays empty", () => {
  const values = { DEU: { 2000: 2, 2001: 4 } };
  assert.deepEqual(compareSheetTable([A], [values], countries, 2001, 2001, "name", false),
    { head: ["Country", "Unemployment (%)"], head2: ["Year", 2001], rows: [["Germany", 4], ["Poland", null]] });
  const average = compareSheetTable([A], [values], countries, 2000, 2001, "name", true);
  assert.deepEqual(average.head, ["Country", "Unemployment (%)", "Years used, A.1"]);
  assert.deepEqual(average.head2, ["Period", "average 2000–2001", "number of years with data (of 2)"]);
  assert.deepEqual(average.rows, [["Germany", 3, 2], ["Poland", null, 0]]);
  const two = compareSheetTable([A, B], [values, { DEU: { 2001: 9 } }], countries, 2001, 2001, "name", false);
  assert.deepEqual(two.head, ["Country", "Unemployment (%)", "Health expenditure (% of GDP)"]);
  assert.deepEqual(two.head2, ["Year", 2001, 2001]);
  assert.deepEqual(two.rows, [["Germany", 4, 9], ["Poland", null, null]]);
});

test("sheet tables: relationship rows carry both values and the years used", () => {
  const points = [{ name: "Germany", x: 1, y: 2, years: 5 }];
  assert.deepEqual(relationSheetTable(points, A, B, false, false, 2018),
    { head: ["Country", "X: Unemployment (%)", "Y: Health expenditure (% of GDP)"], head2: ["Year", 2018, 2018], rows: [["Germany", 1, 2]] });
  assert.deepEqual(relationSheetTable(points, A, B, true, false, "average 2000–2005").rows, [["Germany", 1, 2, 5]]);
  assert.deepEqual(relationSheetTable(points, A, B, true, false, "average 2000–2005").head2, ["Period", "average 2000–2005", "average 2000–2005", "number of years used"]);
  const own = [{ name: "Germany", x: 1, y: 2, yearsX: [2000, 2001, 2003], yearsY: [2000, 2001, 2002] }];
  assert.deepEqual(relationSheetTable(own, A, B, true, true, "average 2000–2003").head2, ["Period", "average 2000–2003", "average 2000–2003", "years with data", "years with data"]);
  assert.deepEqual(relationSheetTable(own, A, B, true, true, "average 2000–2003").rows, [["Germany", 1, 2, "2000–2001, 2003", "2000–2002"]]);
});

test("CSV keeps the year or period in its own column, never inside the indicator name", () => {
  const values = { DEU: { 2000: 2, 2001: 4 } };
  const compare = csvRowsCompare([A], [values], countries, 2000, 2001, "name", true);
  assert.equal(compare[0].indicator, "Unemployment");
  assert.equal(compare[0].year, "2000–2001");
  assert.equal(compare[0].years_used, "2/2");
  const single = csvRowsCompare([A], [values], countries, 2001, 2001, "name", false);
  assert.deepEqual([single[0].indicator, single[0].year], ["Unemployment", 2001]);
  const relation = csvRowsRelation([A, B], [{ iso3: "DEU", name: "Germany", x: 1, y: 2, years: 2 }], null, 2000, 2001);
  assert.deepEqual(relation.map((r) => [r.indicator, r.year]), [["Unemployment", "2000–2001"], ["Health expenditure (% of GDP)", "2000–2001"]]);
});
