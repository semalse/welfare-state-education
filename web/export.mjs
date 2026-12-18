// Состав файла Excel: листы Data, Sources и Notes. Чистые функции: страницу они не трогают.
import { alignedRows, axisTitle, formatYears, indicatorFacts, NOT_STATED, timeTableRows } from "./logic.mjs";
import { buildXlsx } from "./xlsx.mjs";

export const SOURCE_NOTE = "Some series may contain breaks, revisions or errors inherited from the original sources. " +
  "Please check the original source before relying on individual values.";

const known = (text) => (text && text !== NOT_STATED ? text : "");

/** Как сослаться на ряд: источник, версия, название, ссылка и дата выгрузки; чего нет в метаданных, того нет и в тексте. */
export function citation(item) {
  const facts = indicatorFacts(item);
  const parts = [known(facts.source), known(facts.version), item.name, facts.url, item.downloaded ? `downloaded ${item.downloaded}` : ""];
  return parts.filter(Boolean).join(". ");
}

export const SOURCES_HEADER = ["Code", "Indicator", "Unit", "Source", "Organization", "Version", "License or terms", "Link", "Downloaded", "Suggested citation"];

/** Лист Sources: строка на показатель. Чего в метаданных нет — пустая ячейка. */
export function sourcesRows(items) {
  return [SOURCES_HEADER, ...items.map((item) => {
    const facts = indicatorFacts(item);
    return [item.code, item.name, known(facts.unit), known(facts.source), item.source_organization ?? "", known(facts.version),
      known(facts.license), facts.url, item.downloaded ?? "", citation(item)];
  })];
}

/**
 * Лист Notes. settings — пары [название, значение] о том, что показано (режим, период, преобразования и т.д.);
 * date — дата выгрузки «ГГГГ-ММ-ДД». Пустые значения не пишутся.
 */
export function notesRows(settings, date, page = "") {
  const rows = [
    ["Welfare State and Education: Analytics Showcase", ""],
    ["Exported", date],
    ...(page ? [["Page", page]] : []),
    ...settings.filter(([, value]) => value !== "" && value !== null && value !== undefined),
    ["Missing values", "An empty cell means missing data. Gaps are not filled and are not zero."],
    ["Data sheet", "The Data sheet repeats what is shown on the page at the moment of export. Numbers are numbers."],
    ["Caution", SOURCE_NOTE],
  ];
  return [["Field", "Value"], ...rows];
}

// Ширина столбца по самому длинному значению (в пределах 8–60 знаков).
function widthsOf(rows) {
  const count = Math.max(0, ...rows.map((row) => row.length));
  return Array.from({ length: count }, (_, c) => {
    const longest = Math.max(0, ...rows.map((row) => String(row[c] ?? "").length));
    return Math.min(60, Math.max(8, longest + 2));
  });
}

/**
 * Файл Excel. table: { head: [...], head2?: [...], rows: [[...]] } — то, что на экране (числа — числами, null — пусто).
 * head — названия с единицами; head2, если есть, — вторая строка заголовка: год или период (в названия он не входит).
 * Закрепляются обе строки заголовка. items — показатели для листа Sources; settings — пары для листа Notes.
 */
export function exportWorkbook({ table, items, settings, date, page = "" }) {
  const headRows = table.head2 ? [table.head, table.head2] : [table.head];
  const data = [...headRows, ...table.rows];
  const sources = sourcesRows(items);
  const notes = notesRows(settings, date, page);
  return buildXlsx([
    { name: "Data", rows: data, widths: widthsOf(data), freezeRows: headRows.length },
    { name: "Sources", rows: sources, widths: widthsOf(sources).map((w, i) => (i === 9 ? 60 : w)), freezeRows: 1 },
    { name: "Notes", rows: notes, widths: [22, 100], freezeRows: 1, wrap: true },
  ]);
}

// ---------- Таблицы для листа Data: то же, что на экране ----------

/** «Динамика»: год и по столбцу на страну; значения — как на графике (после преобразования). */
export function timeSheetTable(values, countries, years, transform = "none", base = null) {
  return { head: ["Year", ...countries.map((c) => c.name)], rows: timeTableRows(values, countries, years, transform, base) };
}

/**
 * «Сравнение»: строка на страну (все выбранные; без данных — пустая ячейка), столбец на показатель.
 * Первая строка заголовка — название с единицей, вторая — год (числом) или «average 2000–2005».
 * Для периода у каждого показателя ещё столбец с числом лет, по которым взято среднее (во второй строке — из скольких лет).
 */
export function compareSheetTable(items, valuesList, countries, from, to, sort, average) {
  const panels = alignedRows(valuesList, countries, from, to, sort);
  const head = ["Country"];
  const head2 = ["Year"];
  items.forEach((item) => {
    head.push(axisTitle(item));
    head2.push(average ? `average ${from}–${to}` : from);
    if (average) {
      head.push(`Years used, ${item.code}`);
      head2.push(`number of years with data (of ${to - from + 1})`);
    }
  });
  if (average) head2[0] = "Period";
  const rows = panels[0].map((row, r) => [row.name, ...panels.flatMap((panel) => (average ? [panel[r].value, panel[r].years] : [panel[r].value]))]);
  return { head, head2, rows };
}

/**
 * «Связь»: строка на страну с обоими значениями; для среднего ещё годы, по которым оно взято.
 * when — год (число) или «average 2000–2005»: идёт во вторую строку заголовка, в названия показателей не входит.
 */
export function relationSheetTable(points, x, y, average, own, when = "") {
  const head = ["Country", `X: ${axisTitle(x)}`, `Y: ${axisTitle(y)}`,
    ...(own ? ["Years used for X", "Years used for Y"] : average ? ["Common years"] : [])];
  const head2 = [average ? "Period" : "Year", when, when, ...(own ? ["years with data", "years with data"] : average ? ["number of years used"] : [])];
  const rows = points.map((p) => [p.name, p.x, p.y, ...(own ? [formatYears(p.yearsX), formatYears(p.yearsY)] : average ? [p.years] : [])]);
  return { head, head2, rows };
}
