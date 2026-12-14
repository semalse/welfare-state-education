import {
  csvRowsCompare, csvRowsRelation, csvRowsTimeSeries, isOrdinal, statCell, statColumns, statHeader, statName, statsFor, toCsv,
  CSV_COLUMNS, averageOwnObservations, formatYears, MIN_OWN_YEARS,
  alignedRows, availability, averageObservations, averageStatus, averageRows, axisLabel, commonYear, comparisonRows, defaultBaseYear, defaultPeriod, defaultRelationYear, defaultYear,
  effectiveSettings, hideNonPositive, transformLabel, transformStatus, transformedSeries,
  fitYears, formatCoordinate, formatStat, formatValue, groupIndicators, MAX_INDICATORS, MIN_COUNTRIES, MIN_YEARS, readState, relationCodes, relationPair,
  relationStats, seriesData, singleObservations, writeState, yearRange,
} from "./logic.mjs";
import { factList } from "./dom.mjs";

const DEFAULT_INDICATOR = "SL.UEM.TOTL.ZS";
const DEFAULT_COUNTRIES = ["DEU", "FRA", "POL", "SWE"];
const DEFAULT_FROM = 2000;
// Пара осей по умолчанию для «связи»; если выбранный показатель уже занят, берётся другой.
const RELATION_DEFAULTS = ["NY.GDP.PCAP.PP.CD", "SP.DYN.LE00.IN"];

const $ = (id) => document.getElementById(id);
const chart = echarts.init($("chart"));
const selected = new Set(DEFAULT_COUNTRIES);
const cache = new Map();
let indicators = [];
let countries = [];
let current; // первый из выбранных показателей
let picked = []; // коды выбранных показателей, не больше MAX_INDICATORS
let panelCharts = [];
let drawing = 0;
let mode = "time";
// Год, который выбрал пользователь или который пришёл из адреса; null — год по умолчанию.
let chosenYear = null;
let chosenView = null;
let chosenPeriod = null;
let chosenAvg = "common"; // способ усреднения в «связи»: "common" (общие годы) или "own" (свои годы)
let chipsExpanded = false;
// Преобразование, базовый год и шкала, выбранные пользователем или пришедшие из адреса (только «динамика»).
// chosenBase null — год по умолчанию. Реально действующее значение считается в draw (недоступное → none / linear).
let chosenTransform = "none";
let chosenBase = null;
let chosenScale = "linear";
let scatter = null; // диаграмма режима «связь», создаётся при первом показе

async function load(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

function option(value, text) {
  return new Option(text, value);
}

function renderIndicators() {
  const groups = groupIndicators(indicators, $("indicator-search").value);
  const nodes = [...groups].map(([block, items]) => {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = block;
    group.append(legend, ...items.map(indicatorRow));
    return group;
  });
  const top = $("indicator").scrollTop;
  $("indicator").replaceChildren(...nodes);
  $("indicator").scrollTop = top;
  $("indicator").setAttribute("role", mode === "compare" ? "group" : "radiogroup");
  $("indicator-empty").hidden = nodes.length > 0;
  renderPicked();
  renderAxes();
}

function allowedCodes() {
  return relationCodes(indicators);
}

// Пара осей из выбранных показателей: подходящие по порядку, недостающее добирается по умолчанию.
function withRelationPair(codes) {
  const pair = relationPair(codes, allowedCodes(), RELATION_DEFAULTS);
  return [...pair, ...codes.filter((c) => !pair.includes(c))];
}

// Два списка X и Y, показатели по блокам. Порядковые шкалы не предлагаются; выбранное в одном списке в другом недоступно.
function renderAxes() {
  const allowed = indicators.filter((item) => allowedCodes().includes(item.code));
  const groups = groupIndicators(allowed, "");
  [["axis-x", picked[0], picked[1]], ["axis-y", picked[1], picked[0]]].forEach(([id, own, other]) => {
    const select = $(id);
    select.replaceChildren(...[...groups].map(([block, items]) => {
      const group = document.createElement("optgroup");
      group.label = block;
      group.append(...items.map((item) => {
        const node = option(item.code, item.name);
        node.disabled = item.code === other;
        return node;
      }));
      return group;
    }));
    select.value = own;
  });
}

function setAxes(x, y) {
  setPicked([x, y, ...picked.slice(2).filter((c) => c !== x && c !== y)]);
}

// Радиокнопки (в сравнении — галочки) вместо <select>: длинные названия переносятся на новую строку.
function indicatorRow(item) {
  const label = document.createElement("label");
  const radio = document.createElement("input");
  const many = mode === "compare";
  radio.type = many ? "checkbox" : "radio";
  radio.name = "indicator";
  radio.value = item.code;
  radio.checked = many ? picked.includes(item.code) : item.code === current.code;
  // Нельзя убрать последний показатель и добавить пятый.
  radio.disabled = many && (radio.checked ? picked.length === 1 : picked.length >= MAX_INDICATORS);
  radio.addEventListener("change", () => {
    if (!many) return chooseFirst(item.code);
    setPicked(radio.checked ? [...picked, item.code] : picked.filter((c) => c !== item.code));
    $("indicator").querySelector(`input[value="${item.code}"]`)?.focus();
  });
  label.append(radio, item.name);
  return label;
}

function renderPicked() {
  const show = mode === "compare";
  $("picked").hidden = !show;
  $("picked-hint").hidden = !show;
  $("picked").replaceChildren(...picked.map((code) => {
    const item = document.createElement("li");
    item.textContent = indicators.find((i) => i.code === code).name;
    if (picked.length > 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "×";
      button.setAttribute("aria-label", `Remove ${item.textContent}`);
      button.addEventListener("click", () => setPicked(picked.filter((c) => c !== code)));
      item.append(button);
    }
    return item;
  }));
}

// В «динамике» меняется только первый показатель; остальные выбранные сохраняются.
function chooseFirst(code) {
  const next = [...picked];
  const at = next.indexOf(code);
  if (at > 0) next[at] = next[0];
  next[0] = code;
  setPicked(next);
}

function renderChips() {
  const chips = countries
    .filter((c) => selected.has(c.iso3))
    .map((c) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${c.name} ×`;
      button.setAttribute("aria-label", `Remove ${c.name}`);
      button.addEventListener("click", () => {
        selected.delete(c.iso3);
        renderCountries();
        draw();
      });
      item.append(button);
      return item;
    });
  $("chips").replaceChildren(...chips);
  // Больше 10 стран — вместо всех ярлычков одна строка, которую можно развернуть.
  const many = chips.length > 10;
  $("chips-toggle").hidden = !many;
  $("chips-toggle").textContent = `${chips.length} countries selected ${chipsExpanded ? "▾" : "▸"}`;
  $("chips-toggle").setAttribute("aria-expanded", String(chipsExpanded));
  $("chips").hidden = many && !chipsExpanded;
}

function renderCountries() {
  const q = $("country-search").value.trim().toLowerCase();
  const nodes = countries
    .filter((c) => c.name.toLowerCase().includes(q))
    .map((c) => {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = selected.has(c.iso3);
      box.addEventListener("change", () => {
        if (box.checked) selected.add(c.iso3);
        else selected.delete(c.iso3);
        draw();
      });
      label.append(box, c.name);
      return label;
    });
  $("countries").replaceChildren(...nodes);
}

function setPicked(codes, wanted = {}) {
  picked = codes;
  current = indicators.find((i) => i.code === picked[0]);
  renderIndicators();
  const years = yearRange(current.year_min, current.year_max);
  const [from, to] = fitYears(
    wanted.from ?? (Number($("from").value) || DEFAULT_FROM),
    wanted.to ?? (Number($("to").value) || current.year_max),
    current.year_min,
    current.year_max,
  );
  for (const [id, value] of [["from", from], ["to", to]]) {
    $(id).replaceChildren(...years.map((y) => option(y, y)));
    $(id).value = value;
  }
  // Год и период сравнения — в пределах всех выбранных показателей вместе.
  const [min, max] = yearBounds();
  for (const id of ["year", "start", "end"]) $(id).replaceChildren(...yearRange(min, max).map((y) => option(y, y)));
  if (chosenPeriod && (chosenPeriod[0] < min || chosenPeriod[1] > max)) chosenPeriod = null;
  if (chosenYear < min || chosenYear > max) chosenYear = null;
  draw();
}

function yearBounds() {
  const used = mode === "relation" ? picked.slice(0, 2) : picked;
  const items = indicators.filter((i) => used.includes(i.code));
  return [Math.min(...items.map((i) => i.year_min)), Math.max(...items.map((i) => i.year_max))];
}

function renderMeta() {
  $("title").textContent = current.name;
  $("unit").textContent = current.unit;
  $("facts").replaceChildren(factList(current));
  $("availability").textContent = availability(current);
}

async function draw() {
  const run = ++drawing;
  const codes = mode === "relation" ? picked.slice(0, 2) : [...picked];
  renderMeta();
  renderMode();
  $("selected-count").textContent = `${selected.size} selected`;
  renderChips();
  await Promise.all(codes.filter((c) => !cache.has(c)).map(async (c) => cache.set(c, await load(`data/values/${c}.json`))));
  if (run !== drawing) return; // пока грузили, настройки изменились

  const relation = mode === "relation";
  const valuesList = codes.map((c) => cache.get(c));
  const values = valuesList[0];
  const status = transformStatus(current, values);
  const settings = effectiveSettings(chosenTransform, chosenScale, status);
  const [rangeFrom, rangeTo] = [Number($("from").value), Number($("to").value)];
  // Базовый год должен лежать внутри «от–до»; иначе возвращается год по умолчанию.
  if (chosenBase !== null && (chosenBase < rangeFrom || chosenBase > rangeTo)) chosenBase = null;
  const multi = mode === "compare" && codes.length > 1;
  const common = multi ? commonYear(valuesList) : null;
  const latest = relation
    ? (defaultRelationYear(values, valuesList[1], countries).year ?? current.year_max)
    : common ?? defaultYear(values) ?? current.year_max;
  const year = chosenYear ?? latest;
  const [start, end] = chosenPeriod ?? defaultPeriod(latest, yearBounds()[0]);
  $("year").value = year;
  $("start").value = start;
  $("end").value = end;
  history.replaceState(null, "", writeState({
    mode,
    indicators: codes,
    countries: [...selected].sort(),
    from: $("from").value,
    to: $("to").value,
    sort: $("sort").value,
    view: chosenView,
    year: chosenYear,
    start: chosenPeriod?.[0] ?? null,
    end: chosenPeriod?.[1] ?? null,
    transform: settings.transform,
    base: chosenBase,
    scale: settings.scale,
    avg: chosenAvg,
  }));
  const chosen = countries.filter((c) => selected.has(c.iso3));
  $("single").hidden = multi || relation;
  $("multi").hidden = !multi;
  $("relation").hidden = !relation;
  panelCharts.forEach((c) => c.dispose());
  panelCharts = [];
  $("panels").replaceChildren();
  if (relation) drawRelation(codes, valuesList, year, start, end);
  else if (multi) drawPanels(codes, valuesList, chosen, year, start, end, common);
  else if (mode === "compare") drawComparison(values, chosen, year, start, end);
  else drawLines(values, chosen, status, settings);
}

function renderMode() {
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  $("period").hidden = mode !== "time";
  $("transform-settings").hidden = mode !== "time";
  const relation = mode === "relation";
  const settings = mode === "compare" || relation; // выбор «год / период» есть в обоих режимах
  $("compare-settings").hidden = !settings;
  $("sort-label").hidden = relation;
  $("indicator-block").hidden = relation;
  $("relation-axes").hidden = !relation;
  // Порядковая шкала среди выбранных: среднее за период отключено, показывается один год.
  const averageOff = mode === "compare" ? averageStatus(picked.map((c) => indicators.find((i) => i.code === c))) : { ok: true };
  $("view").querySelector('option[value="average"]').disabled = !averageOff.ok;
  if (!averageOff.ok && $("view").value === "average") {
    $("view").value = "single";
    chosenView = null;
  }
  const average = $("view").value === "average";
  $("single-year").hidden = !settings || average;
  $("average-period").hidden = !settings || !average;
  $("avg-method").hidden = !relation || !average;
  $("average-note").hidden = mode !== "compare" || !(average || !averageOff.ok);
  $("average-note").textContent = averageOff.ok ? "" : averageOff.reason;
  $("gap-note").textContent = mode === "time"
    ? "Gaps in a line mean missing data."
    : "Countries without data are listed, not drawn as zero.";
}

function drawRelation(codes, valuesList, year, start, end) {
  const [x, y] = codes.map((code) => indicators.find((i) => i.code === code));
  const [valuesX, valuesY] = valuesList;
  const average = $("view").value === "average";
  const own = average && chosenAvg === "own";
  const { points, missing } = average
    ? (own ? averageOwnObservations : averageObservations)(valuesX, valuesY, countries, start, end)
    : singleObservations(valuesX, valuesY, countries, year);
  const { n, enough, stats } = relationStats(points);

  $("relation-axes-note").textContent = `X axis: ${x.name}. Unit: ${x.unit}. Y axis: ${y.name}. Unit: ${y.unit}.`;
  $("relation-year-note").textContent = relationNote(valuesX, valuesY, year, start, end, average, own);
  $("relation-message").textContent = n ? "" : "No country has data for both indicators.";
  $("relation-counter").textContent = `Countries on the chart: ${n} of ${countries.length}`;
  const why = own
    ? `fewer than ${MIN_OWN_YEARS} years with data for one of the indicators in the period`
    : `no data for both indicators${average ? `, or fewer than ${MIN_YEARS} common years` : ""}`;
  $("relation-no-data").textContent = missing.length ? `Not on the chart (${why}): ${missing.join(", ")}.` : "";
  for (const id of ["own-note-chart", "own-note-table"]) {
    $(id).hidden = !own;
    $(id).textContent = own ? OWN_YEARS_NOTE : "";
  }
  $("relation-filter-note").textContent = "Selected countries are highlighted and the others are paler. " +
    "The line and coefficients are always calculated for all countries with data, not only the selected ones.";
  renderStats(n, enough, stats, x, y);
  renderSources([x, y]);
  $("relation-tables").replaceChildren(relationTables(points, x, y, average, own));
  setExport("explorer-relationship.csv", [x, y], () => (average
    ? csvRowsRelation([x, y], points, null, start, end, chosenAvg)
    : csvRowsRelation([x, y], points, year)), own ? [...CSV_COLUMNS, "averaging"] : CSV_COLUMNS);
  drawScatter(points, enough ? stats : null, x, y, average);
}

const OWN_YEARS_NOTE = "Indicators are averaged over different years; for fast-changing series " +
  "(for example, unemployment) the comparison is less strict.";

function relationNote(valuesX, valuesY, year, start, end, average, own) {
  if (own) {
    return `Period ${start}–${end}: each point is a country's averages, each indicator over its own years with data. ` +
      `A country needs at least ${MIN_OWN_YEARS} years of each indicator.` +
      (end - start + 1 < MIN_OWN_YEARS ? ` This period is shorter than ${MIN_OWN_YEARS} years, so no country qualifies.` : "");
  }
  if (average) {
    return `Period ${start}–${end}: each point is a country's average over the years where both indicators have data ` +
      `(the same years for X and Y). A country needs at least ${MIN_YEARS} such years.` +
      (end - start + 1 < MIN_YEARS ? ` This period is shorter than ${MIN_YEARS} years, so no country qualifies.` : "");
  }
  if (chosenYear) return `Year ${year}: chosen by you or taken from the link.`;
  const { n, enough } = defaultRelationYear(valuesX, valuesY, countries);
  return enough
    ? `Year ${year}: the latest year with at least ${MIN_COUNTRIES} countries having both indicators (${n} countries).`
    : `Year ${year}: no year has ${MIN_COUNTRIES} countries with both indicators, so the year with the most countries is used (${n}).`;
}

function renderStats(n, enough, stats, x, y) {
  const box = $("relation-stats");
  if (!enough) {
    box.textContent = `n = ${n}, fewer than ${MIN_COUNTRIES} countries: line and coefficients are not shown.`;
    return;
  }
  const rows = [
    ["Pearson correlation r (linear)", formatStat(stats.r)],
    ["Spearman correlation ρ (rank; average rank for ties)", formatStat(stats.rho)],
    ["R² (share of Y variation explained by the line)", formatStat(stats.r2)],
    [`Slope (${y.unit} of Y per 1 unit of X: ${x.unit})`, formatStat(stats.slope)],
    [`Intercept (Y at X = 0, ${y.unit})`, formatStat(stats.intercept)],
    ["n (countries with both values)", String(n)],
  ];
  const list = document.createElement("dl");
  for (const [name, value] of rows) {
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    term.textContent = name;
    detail.textContent = value;
    list.append(term, detail);
  }
  box.replaceChildren(list);
}

function renderSources(items) {
  $("relation-sources").replaceChildren(...items.map((item) => {
    const block = document.createElement("div");
    block.append(Object.assign(document.createElement("h3"), { textContent: item.name }), factList(item),
      Object.assign(document.createElement("p"), { textContent: availability(item) }));
    return block;
  }));
}

// Без выбранных стран все точки обычные; с выбранными они ярче, остальные бледнее. Подписей у точек нет.
function drawScatter(points, stats, x, y, average) {
  scatter ??= echarts.init($("scatter"));
  scatter.resize();
  const some = selected.size > 0;
  const data = points.map((p) => {
    const on = !some || selected.has(p.iso3);
    return {
      value: [p.x, p.y],
      name: p.name,
      years: p.years,
      yearsX: p.yearsX,
      yearsY: p.yearsY,
      symbolSize: some && on ? 10 : 8,
      itemStyle: { opacity: on ? 0.9 : 0.2, ...(some && on && { color: "#d1495b" }) },
      z: on ? 3 : 2,
    };
  });
  const series = [{ type: "scatter", data, z: 2 }];
  if (stats && points.length) {
    const xs = points.map((p) => p.x);
    const [low, high] = [Math.min(...xs), Math.max(...xs)];
    series.push({
      type: "line",
      data: [[low, stats.intercept + stats.slope * low], [high, stats.intercept + stats.slope * high]],
      showSymbol: false,
      silent: true,
      lineStyle: { color: "#1d232b", width: 2 },
      tooltip: { show: false },
      z: 1,
    });
  }
  const axis = (item) => ({
    type: "value",
    scale: true,
    name: item.unit,
    nameLocation: "middle",
    axisLabel: { formatter: axisLabel },
  });
  scatter.setOption(
    {
      animation: false,
      // Поля заданы вручную: под подписи делений и названия осей (единицы) нужно место.
      grid: { left: 76, right: 24, top: 16, bottom: 56 },
      tooltip: {
        trigger: "item",
        confine: true,
        renderMode: "richText",
        formatter: (item) => {
          if (item.seriesType !== "scatter") return "";
          const [px, py] = item.value;
          return `${item.name}\nX: ${formatCoordinate(px)} ${x.unit}\nY: ${formatCoordinate(py)} ${y.unit}` +
            (!average ? "" : item.data.yearsX
              ? `\n(averages: X over ${item.data.yearsX.length} years, Y over ${item.data.yearsY.length} years)`
              : `\n(average of ${item.data.years} years)`);
        },
      },
      xAxis: { ...axis(x), nameGap: 34 },
      yAxis: { ...axis(y), nameGap: 54 },
      series,
    },
    { notMerge: true },
  );
}

// ---------- Таблицы статистики и экспорт CSV ----------

// Таблица из заголовков и строк текста. Строка с total: true — сводная.
function makeTable(headers, rows) {
  const table = document.createElement("table");
  table.className = "stats";
  const head = table.createTHead().insertRow();
  for (const text of headers) head.append(Object.assign(document.createElement("th"), { textContent: text, scope: "col" }));
  const body = table.createTBody();
  for (const { cells, total } of rows) {
    const row = body.insertRow();
    if (total) row.className = "total";
    for (const text of cells) row.insertCell().textContent = text;
  }
  return table;
}

// Блок: заголовок и таблица в прокручиваемой рамке.
function tableBlock(title, headers, rows) {
  const block = document.createElement("div");
  block.className = "table-block";
  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  wrap.append(makeTable(headers, rows));
  const heading = document.createElement("h3");
  heading.textContent = title;
  block.append(heading, wrap);
  return block;
}

const statRow = (label, stats, ordinal, total = false) =>
  ({ cells: [label, ...statColumns(ordinal).map((key) => statCell(key, stats))], total });

function statHeaders(item, first) {
  return [first, ...statColumns(isOrdinal(item)).map((key) => statHeader(key, item.unit))];
}

// «Динамика»: статистики каждой страны по выбранным годам.
// Статистики считаются по тому, что показано: после преобразования (в заголовке сказано, по каким значениям).
function timeTable(item, chosen, values, years, transform, base) {
  const ordinal = isOrdinal(item);
  const rows = chosen.map((c) => statRow(c.name, statsFor(transformedSeries(values[c.iso3], years, transform, base).data.filter((v) => v !== null), ordinal), ordinal));
  const what = { none: "", index: `, calculated on index values (${base} = 100)`, change: ", calculated on annual change, % (relative change)" }[transform];
  const headers = [
    "Country",
    ...statColumns(ordinal).map((key) => statHeader(key, shortUnit(item, transform, base))),
  ];
  $("stats-table").replaceChildren(tableBlock(`Statistics by country, ${years[0]}–${years.at(-1)}${what}`, headers, rows));
}

// «Сравнение»: значения стран (с числом лет для периода) и сводка по показанным странам.
// rows — {name, value, years}; value null — страна без данных.
function compareTables(item, rows, length) {
  const ordinal = isOrdinal(item);
  const head = ["Country", `Value (${item.unit})`, ...(length ? ["Years used"] : [])];
  const body = rows.map((r) => ({
    cells: [r.name, r.value === null ? "no data" : formatCoordinate(r.value), ...(length ? [`${r.years}/${length}`] : [])],
  }));
  const shown = statsFor(rows.map((r) => r.value).filter((v) => v !== null), ordinal);
  const wrap = document.createElement("div");
  wrap.append(
    tableBlock("Values by country", head, body),
    tableBlock("Summary of the countries shown", statHeaders(item, "Group"), [statRow("Countries shown", shown, ordinal, true)]),
  );
  return wrap;
}

// «Связь»: статистики X и Y по всем странам графика и таблица стран.
function relationTables(points, x, y, average, own) {
  // Колонки общие для X и Y; если одна из шкал порядковая, среднее и SD не показываются для обеих.
  const ordinal = isOrdinal(x) || isOrdinal(y);
  const cols = statColumns(ordinal);
  const rows = [["X", x, "x"], ["Y", y, "y"]].map(([axis, item, key]) => ({
    cells: [`${axis}: ${item.name}`, item.unit, ...cols.map((c) => statCell(c, statsFor(points.map((p) => p[key]), ordinal || isOrdinal(item))))],
  }));
  const list = points.map((p) => ({
    cells: [p.name, formatCoordinate(p.x), formatCoordinate(p.y),
      ...(own ? [formatYears(p.yearsX), formatYears(p.yearsY)] : average ? [String(p.years)] : [])],
  }));
  const wrap = document.createElement("div");
  wrap.append(
    tableBlock("Statistics of all countries on the chart", ["Indicator", "Unit", ...cols.map(statName)], rows),
    tableBlock("Countries on the chart", ["Country", `X (${x.unit})`, `Y (${y.unit})`,
      ...(own ? ["Years used for X", "Years used for Y"] : average ? ["Common years"] : [])], list),
  );
  return wrap;
}

// Что скачает кнопка: имя файла и функция, строящая CSV из того, что показано сейчас.
let exportJob = null;

function setExport(filename, items, rows, columns) {
  exportJob = { filename, rows, columns };
  $("export-note").textContent = `CSV contains what is shown now. Data: ${items.map((i) => `${i.name} — ${i.source}, ${i.license}`).join("; ")}.`;
}

function download() {
  if (!exportJob) return;
  const blob = new Blob([toCsv(exportJob.rows(), exportJob.columns)], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = exportJob.filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function showSummary(shown, empty, emptyText) {
  $("counter").textContent = `Countries with data: ${shown} of ${selected.size} selected`;
  $("no-data").textContent = empty.length ? `${emptyText}: ${empty.join(", ")}.` : "";
  $("message").textContent = shown ? "" : selected.size ? "No data to show." : "Select at least one country.";
}

// Высота задаётся до отрисовки; пустая строка возвращает высоту из style.css.
function setChartHeight(height) {
  $("chart").style.height = height;
  chart.resize();
}

// Короткая единица для заголовков колонок таблицы.
function shortUnit(item, transform, base) {
  return transform === "index" ? `index, ${base} = 100` : transform === "change" ? "% change" : item.unit;
}

// Элементы управления преобразованием: недоступное отключено и объяснено в тексте.
function renderTransformControls(status, settings, years, base) {
  $("transform").value = settings.transform;
  $("transform").disabled = !status.ok;
  $("base-label").hidden = settings.transform !== "index";
  $("base").replaceChildren(...years.map((y) => option(y, y)));
  $("base").value = base;
  $("log-scale").checked = settings.scale === "log";
  $("log-scale").disabled = !status.ok || settings.transform === "change";
  $("transform-help").textContent = !status.ok
    ? status.reason
    : settings.transform === "change"
      ? "Log scale is not available with annual change: the values can be zero or negative."
      : "";
}

// Пояснения под графиком: как посчитано, кто исключён, сколько точек скрыто.
function transformNotes(settings, base, baseWhy, excluded, noPoints, hiddenByLog) {
  const info = {
    none: "",
    index: `Index: value ÷ value in ${base} × 100, so ${base} = 100. ${baseWhy}`,
    change: "Annual change, % (relative change): (value ÷ previous year's value − 1) × 100, only between neighbouring years. " +
      "A year without a valid previous value (missing or zero) is left as a gap; the first year of a series has no value. " +
      "This is a relative change, not a difference in percentage points.",
  }[settings.transform];
  $("transform-info").textContent = info;
  $("transform-excluded").textContent = [
    excluded.length ? `Not in the index (no valid base value in ${base}): ${excluded.join(", ")}.` : "",
    noPoints.length ? `Nothing to show on the chart for: ${noPoints.join(", ")}.` : "",
  ].filter(Boolean).join(" ");
  const total = hiddenByLog.reduce((sum, h) => sum + h.hidden, 0);
  $("log-note").textContent = settings.scale !== "log" ? ""
    : total
      ? `Log scale: ${total} point${total === 1 ? "" : "s"} with values ≤ 0 not shown: ${hiddenByLog.map((h) => `${h.name} (${h.hidden})`).join(", ")}.`
      : "Log scale: all values are positive, nothing is hidden.";
}

function drawLines(values, chosen, status, settings) {
  const years = yearRange(Number($("from").value), Number($("to").value));
  const { transform } = settings;
  const log = settings.scale === "log";
  // Базовый год: выбранный пользователем или по умолчанию.
  const fallback = transform === "index" && chosenBase === null ? defaultBaseYear(values, chosen, years) : null;
  const base = transform === "index" ? chosenBase ?? fallback ?? years[0] : null;
  const everyone = chosen.length > 0 && chosen.every((c) => values[c.iso3]?.[base] !== undefined && values[c.iso3]?.[base] !== null);
  const baseWhy = chosenBase !== null
    ? "Base year: chosen by you or taken from the link."
    : everyone
      ? "Base year: the first year in the range where all selected countries have data."
      : "Base year: no year in the range has data for all selected countries, so the year with the most countries is used.";
  renderTransformControls(status, settings, years, base);

  const lines = [];
  const empty = [];
  const excluded = [];
  const noPoints = [];
  const hiddenByLog = [];
  for (const country of chosen) {
    if (seriesData(values[country.iso3], years).every((v) => v === null)) {
      empty.push(country.name);
      continue;
    }
    const result = transformedSeries(values[country.iso3], years, transform, base);
    if (result.excluded) {
      excluded.push(`${country.name} (${result.excluded})`);
      continue;
    }
    const shown = log ? hideNonPositive(result.data) : { data: result.data, hidden: 0 };
    if (shown.hidden) hiddenByLog.push({ name: country.name, hidden: shown.hidden });
    if (shown.data.every((v) => v === null)) noPoints.push(country.name);
    else lines.push({ name: country.name, type: "line", data: shown.data, connectNulls: false, symbolSize: 5, showAllSymbol: true });
  }

  showSummary(lines.length, empty, "No data for these years");
  transformNotes(settings, base, baseWhy, excluded, noPoints, hiddenByLog);
  const label = transformLabel(transform, base, current.unit);
  $("unit").textContent = transform === "none" ? current.unit : `${label} (original unit: ${current.unit})`;
  timeTable(current, chosen, values, years, transform, base);
  setExport("explorer-time-series.csv", [current], () => csvRowsTimeSeries(current, values, chosen, years, transform, base));
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  setChartHeight("");
  chart.setOption(
    {
      animation: false,
      legend: { type: "scroll", top: 0 },
      grid: { left: 8, right: 16, top: transform === "none" ? 40 : 64, bottom: 8, containLabel: true },
      tooltip: {
        trigger: "axis",
        confine: true,
        renderMode: "richText",
        valueFormatter: (v) => (v === null || v === undefined ? "no data" : number.format(v)),
      },
      xAxis: { type: "category", data: years.map(String), boundaryGap: false },
      yAxis: {
        type: log ? "log" : "value",
        scale: !log,
        name: transform === "none" ? "" : label,
        nameLocation: "end",
        nameTextStyle: { align: "left" },
        axisLabel: { formatter: axisLabel },
      },
      series: lines,
    },
    { notMerge: true },
  );
}

function drawComparison(values, chosen, year, start, end) {
  const average = $("view").value === "average";
  const sort = $("sort").value;
  const { rows, empty } = average
    ? averageRows(values, chosen, start, end, sort)
    : comparisonRows(values, chosen, year, sort);
  const length = end - start + 1;
  if (average) {
    $("average-note").textContent = `Average over ${start}–${end}: arithmetic mean of the years with data. ` +
      "Next to each value: years used / years in the period.";
  }
  showSummary(rows.length, empty, average ? `Not enough data (fewer than half of ${length} years)` : `No data for ${year}`);
  drawBars(chart, $("chart"), rows, average ? length : null);
  const [from, to] = average ? [start, end] : [year, year];
  $("stats-table").replaceChildren(compareTables(current, rows, average ? length : null));
  setExport("explorer-compare.csv", [current], () => csvRowsCompare([current], [values], chosen, from, to, sort, average));
}

// length — число лет периода для среднего, null для одного года.
function drawBars(target, box, rows, length) {
  const narrow = box.clientWidth < 500;
  // На узком экране «5/6» переносится под значение, иначе подпись не помещается.
  const gap = narrow ? "\n" : " ";
  const label = (row) => {
    const text = row.value === null ? "no data" : formatValue(row.value);
    return length ? `${text}${gap}(${row.years}/${length})` : text;
  };
  box.style.height = `${rows.length ? rows.length * (length && narrow ? 36 : 28) + 50 : 0}px`;
  target.resize();
  const labelWidth = narrow ? 110 : 170;
  const negative = rows.some((r) => r.value < 0);
  // Пометка «no data» стоит справа от нуля, ей тоже нужно место.
  const positive = rows.some((r) => r.value > 0 || r.value === null);
  // Запас по краям, чтобы подпись значения не вылезала за график и не наезжала на названия.
  const plot = Math.max(box.clientWidth - labelWidth - 32, 100);
  const text = Math.max(0, ...rows.map((r) => Math.max(...label(r).split("\n").map((line) => line.length)))) * 7 + 8; // ширина подписи, px
  const share = Math.min(text / plot, 0.4);
  // Размах считаем от нуля: ось всегда включает его.
  const room = (v) => ((Math.max(v.max, 0) - Math.min(v.min, 0)) * share) / (1 - share * (negative && positive ? 2 : 1));
  target.setOption(
    {
      animation: false,
      grid: { left: labelWidth + 16, right: 16, top: 8, bottom: 28 },
      tooltip: {
        trigger: "item",
        confine: true,
        renderMode: "richText",
        formatter: (item) => `${item.name}: ${label(rows[item.dataIndex])}`,
      },
      xAxis: {
        type: "value",
        min: negative ? (v) => Math.min(v.min, 0) - room(v) : 0,
        max: positive ? (v) => Math.max(v.max, 0) + room(v) || 1 : 0,
        splitNumber: narrow ? 3 : 5,
        axisLabel: { formatter: axisLabel, showMinLabel: !negative, showMaxLabel: !positive, hideOverlap: true },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: rows.map((r) => r.name),
        axisLine: { onZero: false },
        axisTick: { show: false },
        axisLabel: { interval: 0, width: labelWidth, overflow: "break" },
      },
      series: [{
        type: "bar",
        barMaxWidth: 18,
        // У строки без данных столбика нет: нулевая длина и серая подпись «no data».
        data: rows.map((r) => ({
          value: r.value ?? 0,
          label: { position: r.value < 0 ? "left" : "right", ...(r.value === null && { color: "#8a929b" }) },
        })),
        label: { show: true, formatter: (item) => label(rows[item.dataIndex]) },
      }],
    },
    { notMerge: true },
  );
}

function yearNote(year, start, end, common, average) {
  const what = average ? `Period ${start}–${end}` : `Year ${year}`;
  const chosenByUser = average ? chosenPeriod : chosenYear;
  const none = "No year has enough data for all selected indicators";
  if (chosenByUser) return `${what}: chosen by you or taken from the link.${common === null ? ` ${none}.` : ""}`;
  if (common === null) return `${what}: ${none.toLowerCase()}, so the default year of the first indicator is used.`;
  const why = "the latest year with enough data for all selected indicators";
  return average ? `${what}: ends in ${common}, ${why}.` : `${what}: ${why}.`;
}

function drawPanels(codes, valuesList, chosen, year, start, end, common) {
  const average = $("view").value === "average";
  const [from, to] = average ? [start, end] : [year, year];
  const length = to - from + 1;
  $("year-note").textContent = yearNote(year, start, end, common, average) + (average
    ? " Values are the arithmetic mean of the years with data; (5/6) means years used / years in the period." +
      " A country needs at least half of the years."
    : "");
  const items = codes.map((code) => indicators.find((x) => x.code === code));
  setExport("explorer-compare.csv", items, () => csvRowsCompare(items, valuesList, chosen, from, to, $("sort").value, average));
  $("multi-message").textContent = chosen.length ? "" : "Select at least one country.";
  if (!chosen.length) return;

  const panels = alignedRows(valuesList, chosen, from, to, $("sort").value);
  const text = (tag, content, className = "") => {
    const node = document.createElement(tag);
    node.textContent = content;
    node.className = className;
    return node;
  };
  codes.forEach((code, i) => {
    const item = indicators.find((x) => x.code === code);
    const section = document.createElement("section");
    section.className = "panel";
    const box = document.createElement("div");
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.append(factList(item), text("p", availability(item)));
    const shown = panels[i].filter((r) => r.value !== null).length;
    section.append(
      text("h2", item.name),
      text("p", `Unit: ${item.unit}`),
      text("p", `Countries with data: ${shown} of ${chosen.length} selected`),
      box,
      compareTables(item, panels[i], average ? length : null),
      meta,
    );
    $("panels").append(section);
    const panelChart = echarts.init(box);
    panelCharts.push(panelChart);
    drawBars(panelChart, box, panels[i], average ? length : null);
  });
}

function showError(error) {
  $("message").textContent = `Could not load data (${error.message}).`;
}

async function start() {
  [indicators, countries] = await Promise.all([load("data/indicators.json"), load("data/countries.json")]);
  const state = readState(location.search, indicators.map((i) => i.code), countries.map((c) => c.iso3));
  // В «связи» без countries в адресе подсветки нет: все точки одинаковые. В других режимах — страны по умолчанию.
  if (state.countries || state.mode === "relation") {
    selected.clear();
    (state.countries ?? []).forEach((code) => selected.add(code));
  }
  mode = state.mode;
  chosenYear = state.year;
  chosenView = state.view;
  chosenTransform = state.transform;
  chosenBase = state.base;
  chosenScale = state.scale;
  chosenAvg = state.avg ?? "common";
  $("avg").value = chosenAvg;
  $("view").value = state.view ?? "single";
  if (state.start && state.end && state.start <= state.end) chosenPeriod = [state.start, state.end];
  $("sort").value = state.sort ?? "desc";
  renderCountries();
  const initial = state.indicators ?? [DEFAULT_INDICATOR];
  setPicked(mode === "relation" ? withRelationPair(initial) : initial, state);

  // На узком экране настройки свёрнуты, на широком всегда открыты.
  const narrow = window.matchMedia("(max-width: 720px)");
  const fold = () => {
    $("settings").open = !narrow.matches;
  };
  narrow.addEventListener("change", fold);
  fold();
  // Прокручиваем только сам список к выбранному показателю.
  const checked = $("indicator").querySelector("input:checked");
  const list = $("indicator");
  list.scrollTop = checked.parentElement.getBoundingClientRect().top - list.getBoundingClientRect().top - 60;

  $("indicator-search").addEventListener("input", renderIndicators);
  $("country-search").addEventListener("input", renderCountries);
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.addEventListener("click", () => {
      mode = button.dataset.mode;
      if (mode === "relation") {
        picked = withRelationPair(picked);
        return setPicked(picked);
      }
      renderIndicators();
      draw();
    });
  }
  $("download").addEventListener("click", download);
  $("axis-x").addEventListener("change", () => setAxes($("axis-x").value, picked[1]));
  $("axis-y").addEventListener("change", () => setAxes(picked[0], $("axis-y").value));
  $("year").addEventListener("change", () => {
    chosenYear = Number($("year").value);
    draw();
  });
  $("sort").addEventListener("change", draw);
  $("transform").addEventListener("change", () => {
    chosenTransform = $("transform").value;
    draw();
  });
  $("base").addEventListener("change", () => {
    chosenBase = Number($("base").value);
    draw();
  });
  $("log-scale").addEventListener("change", () => {
    chosenScale = $("log-scale").checked ? "log" : "linear";
    draw();
  });
  $("view").addEventListener("change", () => {
    chosenView = $("view").value;
    draw();
  });
  $("avg").addEventListener("change", () => {
    chosenAvg = $("avg").value;
    draw();
  });
  // Если «от» позже «до», подтягиваем вторую границу к только что выбранной.
  for (const id of ["start", "end"]) {
    $(id).addEventListener("change", () => {
      let [start, end] = [Number($("start").value), Number($("end").value)];
      if (start > end) [start, end] = id === "start" ? [start, start] : [end, end];
      chosenPeriod = [start, end];
      draw();
    });
  }
  $("chips-toggle").addEventListener("click", () => {
    chipsExpanded = !chipsExpanded;
    renderChips();
  });
  $("select-all").addEventListener("click", () => {
    countries.forEach((c) => selected.add(c.iso3));
    renderCountries();
    draw();
  });
  $("clear").addEventListener("click", () => {
    selected.clear();
    renderCountries();
    draw();
  });
  // Если «от» позже «до», подтягиваем вторую границу к только что выбранной.
  $("from").addEventListener("change", () => {
    if (Number($("from").value) > Number($("to").value)) $("to").value = $("from").value;
    draw();
  });
  $("to").addEventListener("change", () => {
    if (Number($("to").value) < Number($("from").value)) $("from").value = $("to").value;
    draw();
  });
  // Поля сравнения зависят от ширины, поэтому при её изменении рисуем заново.
  const result = document.querySelector(".result");
  let width = result.clientWidth;
  new ResizeObserver(() => {
    if (result.clientWidth === width) return;
    width = result.clientWidth;
    chart.resize();
    scatter?.resize();
    if (mode === "compare") draw();
  }).observe(result);
}

window.addEventListener("unhandledrejection", (event) => showError(event.reason));
start().catch(showError);
