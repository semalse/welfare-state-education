import {
  csvRowsCompare, csvRowsRelation, csvRowsTimeSeries, isOrdinal, statCell, statColumns, statHeader, statName, statsFor, toCsv,
  CSV_COLUMNS, averageOwnObservations, formatYears, MIN_OWN_YEARS, missingReasons,
  alignedRows, availability, averageObservations, averageStatus, averageRows, axisLabel, axisTitle, commonYear, comparisonRows, defaultBaseYear, defaultPeriod, defaultRelationYear, defaultYear,
  describe, diffStatus, effectiveSettings, hideNonPositive, transformCode, transformLabel, transformStatus, transformedSeries,
  fitYears, chartIndicators, COMPARE_NAME_LIMIT, niceAxis, noDataLine, relationNote, formatCoordinate, formatStat, formatValue, countryProblem, END_LABEL_MAX, NAME_LIMIT, groupIndicators, subgroups, MAX_INDICATORS, barLimitMessage, MAX_BAR_COUNTRIES, MAX_BAR_INDICATORS, sameUnits, zScores, MIN_COUNTRIES, MIN_YEARS, readState, relationCodes, relationPair,
  relationCountries, relationStats, relationTitle, seriesData, singleObservations, timeTableRows, writeState, yearRange,
} from "./logic.mjs";
import { closeInfo, infoButton } from "./infocard.mjs";
import { element, foldedName } from "./dom.mjs";
import { bindHelpButton, openPanel, refreshHelp } from "./help.mjs";
import { flagAlt, flagPath } from "./flags.mjs";
import {
  ACROSS_COLUMNS, acrossBlock, acrossCsvRows, acrossStats, acrossTitle, alignedStatRows, chartStats, formatAcross, withAcross, chartTitle, metricUnit, sampleLine, summaryTitle, COMPARE_STATS, compareStat, compareStatsCsv, compareStatsSheetTable, DEFAULT_COMPARE_STAT, EXTRA_KEYS, isNumber, formatMetric, formatSigned, formatSummary, metricsFor, MIN_TREND_POINTS, observations, periodStats, sortStatRows,
  statOptions, statsCsv, statsNotes, statsSheetTable, summarizeAcross, SUMMARY_ROWS, trendAt, trendFit,
} from "./stats.mjs";
import { compareSheetTable, exportWorkbook, relationSheetTable, timeSheetTable } from "./export.mjs";
import { XLSX_TYPE } from "./xlsx.mjs";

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
let chosenView = null; // «сравнение» и «связь»: "single" или "average"; null — не выбрано
let chosenDisplay = "chart"; // «динамика»: "chart", "table" или "stats"
let chosenTrend = false; // «динамика»: линия тренда
let problems = new Map(); // iso3 → текст: у выбранной страны нет данных в текущей настройке
let noticeFor = null; // страна, которую пользователь только что выбрал: для неё показываем подсказку
let checkLink = location.search !== ""; // страницу открыли по ссылке с настройками: подсказка при первой отрисовке
let hintTimer = 0;
let chosenForm = null; // «сравнение»: вкладка "chart", "table" или "stats", если выбрал пользователь; null — по лимитам (много стран или показателей → таблица)
let shownForm = "chart"; // форма, которая показана сейчас (для справки)
let zeroLabel = null; // «Include zero» переезжает между строками осей, поэтому ссылка хранится здесь
let chosenZero = false; // «связь»: обе оси включают 0 (Include zero)
let chosenUsed = false; // «сравнение», период: пометки «годы использовано / годы периода» открыты
let chosenSortCol = "country"; // статистика: столбец сортировки таблицы ("country" или ключ показателя)
let chosenSortDir = "asc"; // и направление
let chosenExtra = false; // статистика: колонки «Years with data», «First/Last year», «Value in first/last year» открыты
let chosenValue = true; // «динамика»: сами значения (линии стран); можно отключить и оставить только Mean / Median / Trend
let chosenShape = "lines"; // «динамика»: "lines", "points" или "both"
let legendOff = new Set(); // страны, выключенные в легенде
let chosenMean = false; // «динамика»: горизонтальная линия среднего по каждой стране
let chosenMedian = false; // «динамика»: горизонтальная линия медианы по каждой стране
let chosenMetric = null; // статистика за период: показатель для диаграммы и порядка строк; null — по умолчанию
let chosenStatView = "table"; // статистика за период: "table" или "chart"
let nameToIso = new Map(); // название страны → ISO3, для флажков в таблицах
// Цвета линий заданы явно: линия, её тренд и подпись на конце берут один и тот же цвет.
const TREND_SUFFIX = ": linear trend (least squares)";
const HINT_MS = 8000; // через сколько подсказка «нет данных» исчезает сама
const END_LABEL_GAP = 14; // px между концом линии и подписью ISO3; запас справа в grid.right рассчитан на него
const END_LABEL_ROOM = 76;
const LINE_COLORS = ["#2f6db5", "#d9822b", "#2e9d6a", "#c0392b", "#8e5bb5", "#7a5c3e", "#d86fa6", "#5f6b76", "#9a8a10", "#1f9fb0", "#a0522d", "#3b7a57", "#4682b4", "#c71585", "#6b5b95", "#b8860b"];
let chosenScope = "all"; // «связь»: "all" (все страны с данными) или "selected" (только выбранные)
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

// Флажок страны с текстовой заменой; null, если флажка нет.
function flagImage(iso3, name) {
  const src = flagPath(iso3);
  if (!src) return null;
  const image = new Image(20, 15);
  image.src = src;
  image.alt = flagAlt(name);
  image.className = "flag";
  image.loading = "lazy";
  return image;
}

function renderIndicators() {
  closeInfo();
  const groups = groupIndicators(indicators, $("indicator-search").value);
  const nodes = [...groups].map(([block, items]) => {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = block;
    group.append(legend);
    for (const [sub, rows] of subgroups(items)) {
      if (!sub) { group.append(...rows.map(indicatorRow)); continue; }
      const part = document.createElement("div");
      part.className = "subgroup";
      part.setAttribute("role", "group");
      part.setAttribute("aria-label", `${block}: ${sub}`);
      part.append(Object.assign(document.createElement("div"), { className: "subgroup-title", textContent: sub }), ...rows.map(indicatorRow));
      group.append(part);
    }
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
    select.replaceChildren(...[...groups].flatMap(([block, items]) => subgroups(items).map(([sub, rows]) => {
      const group = document.createElement("optgroup");
      group.label = sub ? `${block}: ${sub}` : block;
      group.append(...rows.map((item) => {
        const node = option(item.code, item.name);
        node.disabled = item.code === other;
        return node;
      }));
      return group;
    })));
    select.value = own;
  });
}

function setAxes(x, y) {
  setPicked([x, y, ...picked.slice(2).filter((c) => c !== x && c !== y)]);
}

// Радиокнопки (в сравнении — галочки) вместо <select>: длинные названия переносятся на новую строку.
// Кнопка ⓘ стоит рядом с подписью, а не внутри неё: внутри label кнопка недопустима.
function indicatorRow(item) {
  const row = document.createElement("div");
  row.className = "ind-row";
  const label = document.createElement("label");
  const radio = document.createElement("input");
  const many = mode === "compare";
  radio.type = many ? "checkbox" : "radio";
  radio.name = "indicator";
  radio.value = item.code;
  radio.checked = many ? picked.includes(item.code) : item.code === current?.code;
  // Пятый показатель добавить нельзя; в сравнении можно снять все галочки (тогда «Choose an indicator»).
  radio.disabled = many && !radio.checked && picked.length >= MAX_INDICATORS;
  radio.addEventListener("change", () => {
    if (!many) return chooseFirst(item.code);
    setPicked(radio.checked ? [...picked, item.code] : picked.filter((c) => c !== item.code));
    $("indicator").querySelector(`input[value="${item.code}"]`)?.focus();
  });
  label.append(radio, item.name);
  // Без кнопки ⓘ: единица и источник — в подсказке при наведении и на поле (для клавиатуры); полная карточка — у выбранного показателя.
  const hint = `Unit: ${item.unit || "not stated"}. Source: ${item.source || "not stated"}.`;
  label.title = hint;
  radio.title = `${item.name}. ${hint}`;
  row.append(label);
  return row;
}

function renderPicked() {
  const show = mode === "compare";
  $("picked").hidden = !show;
  $("picked").replaceChildren(...picked.map((code) => {
    const item = document.createElement("li");
    item.textContent = indicators.find((i) => i.code === code).name;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "×";
    button.setAttribute("aria-label", `Remove ${item.textContent}`);
    button.addEventListener("click", () => setPicked(picked.filter((c) => c !== code)));
    item.append(button);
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
      item.dataset.iso = c.iso3;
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
  markProblems();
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
        if (box.checked) {
          selected.add(c.iso3);
          noticeFor = c.iso3;
        } else selected.delete(c.iso3);
        draw();
      });
      const flag = flagImage(c.iso3, c.name);
      label.dataset.iso = c.iso3;
      label.append(box, ...(flag ? [flag] : []), c.name);
      return label;
    });
  $("countries").replaceChildren(...nodes);
  markProblems();
}

// Пометка у выбранных стран без данных: значок и подсказка по наведению (title) и для экранного диктора (aria-label).
function markProblems() {
  for (const node of document.querySelectorAll("#countries label[data-iso], #chips li[data-iso]")) {
    node.querySelector(".nodata-mark")?.remove();
    const text = selected.has(node.dataset.iso) ? problems.get(node.dataset.iso) : null;
    if (!text) continue;
    const mark = document.createElement("span");
    mark.className = "nodata-mark";
    mark.textContent = "⚠";
    mark.title = text;
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", text);
    node.append(mark);
  }
}

// Короткое сообщение рядом с выбором стран, без окна: исчезает само через несколько секунд или по Esc.
function showHint(text) {
  clearTimeout(hintTimer);
  $("nodata-hint").textContent = text;
  hintTimer = setTimeout(hideHint, HINT_MS);
}

function hideHint() {
  clearTimeout(hintTimer);
  $("nodata-hint").textContent = "";
}

function updateProblems(codes, valuesList, chosen, year, start, end, range) {
  const view = mode === "time" ? "single" : $("view").value;
  const [from, to] = mode === "time" ? range : view === "single" ? [year, year] : [start, end];
  const items = codes.map((code) => indicators.find((i) => i.code === code));
  const own = mode === "relation" && view === "average" && chosenAvg === "own";
  problems = new Map(chosen.flatMap((country) => {
    const text = countryProblem({ mode, country, valuesList, items, from, to, view, own });
    return text ? [[country.iso3, text]] : [];
  }));
  markProblems();
  if (noticeFor && problems.has(noticeFor)) showHint(problems.get(noticeFor));
  else if (checkLink && problems.size) showHint([...problems.values()][0]);
  noticeFor = null;
  checkLink = false;
}

function setPicked(codes, wanted = {}) {
  picked = codes;
  current = indicators.find((i) => i.code === picked[0]);
  renderIndicators();
  // Сравнение без выбранного показателя: годов выбирать не из чего, рисуется пустое состояние.
  if (!current) return draw();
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
  $("title-text").textContent = current.name;
  $("title-info").replaceChildren(infoButton(current));
  $("unit").textContent = current.unit;
  $("availability").textContent = availability(current);
}

async function draw() {
  const run = ++drawing;
  const codes = mode === "relation" ? picked.slice(0, 2) : [...picked];
  $("selected-count").textContent = `${selected.size} selected`;
  renderChips();
  renderMode();
  if (!current) return drawEmpty();
  renderMeta();
  await Promise.all(codes.filter((c) => !cache.has(c)).map(async (c) => cache.set(c, await load(`data/values/${c}.json`))));
  if (run !== drawing) return; // пока грузили, настройки изменились

  const relation = mode === "relation";
  const valuesList = codes.map((c) => cache.get(c));
  const values = valuesList[0];
  const status = transformStatus(current, values);
  const diff = diffStatus(current);
  const settings = effectiveSettings(chosenTransform, chosenScale, status, diff);
  const [rangeFrom, rangeTo] = [Number($("from").value), Number($("to").value)];
  // Базовый год должен лежать внутри «от–до»; иначе возвращается год по умолчанию.
  if (chosenBase !== null && (chosenBase < rangeFrom || chosenBase > rangeTo)) chosenBase = null;
  const multi = mode === "compare";
  const common = multi ? commonYear(valuesList) : null;
  const latest = relation
    ? (defaultRelationYear(values, valuesList[1], countries).year ?? current.year_max)
    : common ?? defaultYear(values) ?? current.year_max;
  const year = chosenYear ?? latest;
  const [start, end] = chosenPeriod ?? defaultPeriod(latest, yearBounds()[0]);
  const statsOn = statsActive();
  const compareStatsOn = mode === "compare" && chosenForm === "stats";
  const metricList = statsOn ? metricsFor(current).filter((m) => m.kind !== "year")
    : compareStatsOn ? COMPARE_STATS.map(([key]) => ({ key })) : [];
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
    view: mode === "time" ? chosenDisplay : chosenView,
    metric: metricList.some((m) => m.key === chosenMetric) ? chosenMetric : null,
    statview: chosenStatView,
    trend: chosenTrend && settings.scale !== "log",
    mean: chosenMean,
    median: chosenMedian,
    value: chosenValue,
    shape: chosenShape,
    extra: chosenExtra,
    sortcol: chosenSortCol,
    sortdir: chosenSortDir,
    form: chosenForm,
    used: chosenUsed,
    year: chosenYear,
    start: chosenPeriod?.[0] ?? null,
    end: chosenPeriod?.[1] ?? null,
    transform: settings.transform,
    base: chosenBase,
    scale: settings.scale,
    avg: chosenAvg,
    scope: chosenScope,
    zero: chosenZero,
  }));
  const chosen = countries.filter((c) => selected.has(c.iso3));
  $("compare-empty").hidden = true;
  $("export").hidden = false;
  $("single").hidden = multi || relation;
  $("multi").hidden = !multi;
  $("relation").hidden = !relation;
  // Показ таблицы есть только у «динамики»; в других режимах график виден всегда.
  $("chart").hidden = false;
  $("data-table").hidden = true;
  $("stats-controls").hidden = true;
  $("stats-table").replaceChildren();
  $("chart-title").hidden = true;
  $("chart-legend").hidden = true;
  $("shape-switch").hidden = true;
  $("trend-note").textContent = "";
  panelCharts.forEach((c) => c.dispose());
  panelCharts = [];
  $("panel-main").replaceChildren();
  $("panel-each").replaceChildren();
  updateProblems(codes, valuesList, chosen, year, start, end, [rangeFrom, rangeTo]);
  if (relation) drawRelation(codes, valuesList, year, start, end);
  else if (multi) drawPanels(codes, valuesList, chosen, year, start, end, common);
  else if (statsOn) drawStats(values, chosen, rangeFrom, rangeTo);
  else drawLines(values, chosen, status, diff, settings);
}

// Показана ли статистика за период: вкладка «Statistics» в «динамике» или вид «Period statistics» в «сравнении» (один показатель).
function statsActive() {
  return mode === "time" && chosenDisplay === "stats";
}

// Что показано сейчас: блок справки (режим или статистика) и вид (график или таблица) — по ним выбирается вторая вкладка окна справки.
function helpContext() {
  if (statsActive()) return { key: "stats", view: chosenStatView === "chart" ? "chart" : "table" };
  if (mode === "time") return { key: "time", view: chosenDisplay === "table" ? "table" : "chart" };
  if (mode === "compare") return { key: "compare", view: ["table", "stats"].includes(shownForm) ? shownForm : "chart" };
  return { key: "relation", view: "chart" };
}

// «Сравнение» без показателя: подсказка вместо графика, адрес остаётся рабочим.
function drawEmpty() {
  drawing++;
  history.replaceState(null, "", writeState({
    mode, indicators: [], countries: [...selected].sort(), from: $("from").value, to: $("to").value,
    sort: $("sort").value, view: chosenView, year: chosenYear, start: chosenPeriod?.[0] ?? null, end: chosenPeriod?.[1] ?? null,
  }));
  $("compare-empty").hidden = false;
  for (const id of ["single", "multi", "relation", "export", "stats-controls"]) $(id).hidden = true;
  panelCharts.forEach((c) => c.dispose());
  panelCharts = [];
  $("panel-main").replaceChildren();
  $("panel-each").replaceChildren();
  exportJob = null;
  $("availability").textContent = "";
}

function renderMode() {
  refreshHelp();
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  $("period").hidden = mode !== "time";
  $("time-views").hidden = mode !== "time";
  for (const button of document.querySelectorAll("[data-display]")) {
    button.setAttribute("aria-pressed", String(button.dataset.display === chosenDisplay));
  }
  // В статистике за период всегда исходные значения: преобразования и тренд там не нужны.
  $("transform-settings").hidden = mode !== "time" || chosenDisplay === "stats";
  const relation = mode === "relation";
  const settings = mode === "compare" || relation; // выбор «год / период» есть в обоих режимах
  $("compare-settings").hidden = !settings;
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
  const notes = averageOff.ok ? "" : averageOff.reason;
  // Форма (таблица или графики) и статистика: у одного показателя со статистикой своя таблица и диаграмма (переключатель в самом результате).
  $("stat").replaceChildren(...COMPARE_STATS.map(([key, label]) => option(key, label)));
  $("stat").value = COMPARE_STATS.some(([key]) => key === chosenMetric) ? chosenMetric : DEFAULT_COMPARE_STAT;
  $("average-note").hidden = mode !== "compare" || !(average || notes);
  $("average-note").textContent = notes;
}

function drawRelation(codes, valuesList, year, start, end) {
  const [x, y] = codes.map((code) => indicators.find((i) => i.code === code));
  const [valuesX, valuesY] = valuesList;
  const average = $("view").value === "average";
  const own = average && chosenAvg === "own";
  // «Все страны с данными» или только выбранные: от этого зависят и точки, и линия, и коэффициенты.
  const only = chosenScope === "selected";
  const pool = relationCountries(countries, selected, chosenScope);
  const { points, missing } = average
    ? (own ? averageOwnObservations : averageObservations)(valuesX, valuesY, pool, start, end)
    : singleObservations(valuesX, valuesY, pool, year);
  const { n, enough, stats } = relationStats(points);
  for (const button of document.querySelectorAll("[data-scope]")) {
    button.setAttribute("aria-pressed", String(button.dataset.scope === chosenScope));
  }
  $("relation-title-text").textContent = relationTitle(x, y, average ? `${start}–${end}, period average` : `${year}`);
  $("relation-title-info").replaceChildren(infoButton([x, y]));
  const tooShort = average && end - start + 1 < (own ? MIN_OWN_YEARS : MIN_YEARS);
  $("relation-message").textContent = n ? ""
    : only && !selected.size ? "No countries are selected. Select some, or switch to all countries."
      : tooShort ? `This period is shorter than ${own ? MIN_OWN_YEARS : MIN_YEARS} years, so no country qualifies.`
        : "No country has data for both indicators.";
  $("relation-counter-text").textContent = `Countries on the chart: ${n} of ${pool.length}${only ? " selected" : ""}`;
  $("relation-counter-info").replaceChildren(...(missing.length ? [missingButton(missing, average, own)] : []));
  $("relation-note").textContent = relationNote(chosenScope, n);
  renderStats(n, enough, stats, x, y);
  $("relation-tables").replaceChildren(relationTables(points, x, y, average, own));
  setExport("explorer-relationship.csv", [x, y], () => (average
    ? csvRowsRelation([x, y], points, null, start, end, chosenAvg)
    : csvRowsRelation([x, y], points, year)), own ? [...CSV_COLUMNS, "averaging"] : CSV_COLUMNS, {
    table: () => relationSheetTable(points, x, y, average, own, average ? `average ${start}–${end}` : year),
    settings: () => [
      ["Mode", "Relationship"], ["X", `${x.name} (${x.unit})`], ["Y", `${y.name} (${y.unit})`],
      ["Countries used", only ? `selected only: ${pool.map((c) => c.name).join(", ")}` : "all countries with data for both indicators"],
      [average ? "Period" : "Year", average ? `${start}–${end}` : String(year)],
      ["Averaging", !average ? "" : own ? "each indicator over its own years (at least 3 each)" : "common years only (at least 5)"],
      ["Countries on the chart (n)", String(n)],
    ],
  });
  drawScatter(points, enough ? stats : null, x, y, average, !only);
}

// Локальная кнопка ⓘ у счётчика стран: кого нет на графике и почему (прокручиваемое окно).
function missingButton(missing, average, own) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "info-button";
  button.textContent = "ⓘ";
  button.setAttribute("aria-label", `Countries not on the chart: ${missing.length}`);
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => {
    const root = document.createElement("div");
    for (const { reason, entries } of missingReasons(missing, { average, own })) {
      const heading = document.createElement("h3");
      heading.textContent = `${reason[0].toUpperCase()}${reason.slice(1)} (${entries.length})`;
      const list = document.createElement("ul");
      list.className = "scroll-list";
      for (const { name, detail } of entries) {
        const item = document.createElement("li");
        item.textContent = detail ? `${name}: ${detail}` : name;
        list.append(item);
      }
      root.append(heading, list);
    }
    openPanel(button, `Countries not on the chart (${missing.length})`, root);
  });
  return button;
}

function renderStats(n, enough, stats, x, y) {
  const box = $("relation-stats");
  if (!enough) {
    box.replaceChildren(); // почему линии и коэффициентов нет, сказано в строке над графиком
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

// Название оси y: вдоль оси, повёрнуто на 90°; длинное обрезается по высоте поля с многоточием, полное — в подсказке при наведении.
function yTitle(text, height) {
  return {
    name: text, nameLocation: "middle", nameRotate: 90, nameGap: 52,
    nameTruncate: { maxWidth: Math.max(height - 50, 80), ellipsis: "…" }, nameTextStyle: { fontSize: 12 },
    triggerEvent: true, tooltip: { show: true, formatter: () => text },
  };
}

// Без выбранных стран все точки обычные; с выбранными они ярче, остальные бледнее. Подписей у точек нет.
function drawScatter(points, stats, x, y, average, highlight) {
  scatter ??= echarts.init($("scatter"));
  scatter.resize();
  const some = highlight && selected.size > 0;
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
  // Диапазоны осей подгоняются под данные (или включают 0 при «Include zero»); границы и шаг круглые, первое и последнее деления подписаны.
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const range = (values) => niceAxis(values.length ? Math.min(...values) : 0, values.length ? Math.max(...values) : 1, chosenZero);
  const [rx, ry] = [range(xs), range(ys)];
  // Название оси y — в диаграмме вдоль оси (поле графика от него не зависит); название оси x — строкой под диаграммой.
  // В строке оси стоят пометка «axis does not start at zero» и флажок «Include zero» (один на обе оси): он у первой оси с пометкой, иначе у x.
  zeroLabel ??= $("zero-label");
  const rowY = $("scatter-y");
  const rowX = $("scatter-x");
  rowY.replaceChildren(...(ry.startsAboveZero ? [element("span", "Y axis does not start at zero", "axis-note")] : []));
  rowX.replaceChildren("X axis: ", foldedName(axisTitle(x)), ...(rx.startsAboveZero ? [element("span", "axis does not start at zero", "axis-note")] : []));
  (ry.startsAboveZero ? rowY : rowX).append(zeroLabel);
  rowY.hidden = !ry.startsAboveZero;
  $("scatter").setAttribute("role", "img");
  $("scatter").setAttribute("aria-label", `Scatter plot. Y axis: ${axisTitle(y)}. X axis: ${axisTitle(x)}.`);
  // В режиме «с нулём» через 0 проведены линии осей.
  if (chosenZero && series[0]) {
    series[0].markLine = {
      silent: true, symbol: "none", animation: false, label: { show: false },
      lineStyle: { color: "#6b7480", width: 1, type: "solid" },
      data: [{ xAxis: 0 }, { yAxis: 0 }],
    };
  }
  const axis = (range) => ({
    type: "value",
    min: range.min,
    max: range.max,
    interval: range.step,
    axisLine: { onZero: false }, // оси — по левой и нижней границе поля, а не посреди данных
    axisLabel: { formatter: axisLabel, showMinLabel: true, showMaxLabel: true, hideOverlap: false },
  });
  scatter.setOption(
    {
      animation: false,
      // Поле графика фиксировано: отступы под подписи делений заданы в пикселях и не зависят от показателей.
      grid: { left: 76, right: 24, top: 16, bottom: 36, containLabel: false },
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
      xAxis: axis(rx),
      yAxis: { ...axis(ry), ...yTitle(axisTitle(y), $("scatter").clientHeight - 52) },
      series,
    },
    { notMerge: true },
  );
}

// ---------- Таблицы статистики и экспорт CSV ----------

// Таблица из заголовков и строк текста. Строка с total: true — сводная.
// wide — много столбцов, первый закреплён; flags — в первом столбце названия стран, рядом с ними флажок.
function makeTable(headers, rows, { wide = false, flags = false, plus = null, plusAt = 0, limit = NAME_LIMIT } = {}) {
  const table = document.createElement("table");
  table.className = wide ? "stats wide" : "stats";
  const head = table.createTHead().insertRow();
  // Заголовок — строка или {text, unit, title}: единица стоит отдельной строкой под названием, title — подсказка с полным названием.
  for (const header of headers) {
    const { text, unit = "", title = "" } = typeof header === "string" ? { text: header } : header;
    const cell = Object.assign(document.createElement("th"), { scope: "col" });
    cell.append(foldedName(text, null, limit));
    if (unit) cell.append(element("span", unit, "unit-line"));
    if (title) cell.title = title;
    head.append(cell);
  }
  // Маленькая кнопка «+» / «−» сидит в шапке на правой границе столбца plusAt: там появляются дополнительные столбцы.
  if (plus) {
    const cell = head.cells[Math.min(plusAt, head.cells.length - 1)];
    cell.classList.add("has-plus");
    cell.append(plus);
  }
  const body = table.createTBody();
  for (const { cells, total } of rows) {
    const row = body.insertRow();
    if (total) row.className = "total";
    cells.forEach((text, i) => {
      const cell = row.insertCell();
      const flag = flags && i === 0 && nameToIso.has(text) ? flagImage(nameToIso.get(text), text) : null;
      if (flag) cell.append(flag, " ");
      cell.append(i === 0 && !flag ? foldedName(text, null, limit) : text);
    });
  }
  return table;
}

// Блок: заголовок и таблица в прокручиваемой рамке.
function tableBlock(title, headers, rows, options = {}) {
  const block = document.createElement("div");
  block.className = "table-block";
  const wrap = document.createElement("div");
  wrap.className = options.wide ? "table-scroll tall" : "table-scroll";
  wrap.append(makeTable(headers, rows, options));
  const heading = document.createElement("h3");
  heading.textContent = title;
  block.append(heading);
  block.append(wrap);
  return block;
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
      ...(own ? ["Years used for X", "Years used for Y"] : average ? ["Common years"] : [])], list, { flags: true }),
  );
  return wrap;
}

// Что скачает кнопка: имя файла и функция, строящая CSV из того, что показано сейчас.
let exportJob = null;

// sheet: { table(), settings() } — лист Data (то же, что на экране) и пары для листа Notes.
function setExport(filename, items, rows, columns, sheet) {
  exportJob = { filename, rows, columns, items, sheet };
  $("export-note").textContent = `Data: ${items.map((i) => `${i.name} — ${i.source}, ${i.license}`).join("; ")}.`;
}

function saveBlob(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function download() {
  if (!exportJob) return;
  saveBlob(new Blob([toCsv(exportJob.rows(), exportJob.columns)], { type: "text/csv;charset=utf-8" }), exportJob.filename);
}

// Excel собирается в браузере, на сервер ничего не уходит.
function downloadExcel() {
  if (!exportJob?.sheet) return;
  const { table, settings } = { table: exportJob.sheet.table(), settings: exportJob.sheet.settings() };
  const page = `${location.pathname.split("/").pop()}${location.search}`;
  const bytes = exportWorkbook({ table, items: exportJob.items, settings, date: new Date().toLocaleDateString("en-CA"), page });
  saveBlob(new Blob([bytes], { type: XLSX_TYPE }), exportJob.filename.replace(/\.csv$/, ".xlsx"));
}

function showSummary(shown, empty, emptyText) {
  $("counter").textContent = `Countries with data: ${shown} of ${selected.size} selected`;
  $("no-data").textContent = noDataLine(empty);
  $("message").textContent = shown ? "" : selected.size ? "No data to show." : "Select at least one country.";
}

// Высота задаётся до отрисовки; пустая строка возвращает высоту из style.css.
function setChartHeight(height) {
  $("chart").style.height = height;
  chart.resize();
}

// Элементы управления преобразованием: недоступное отключено и объяснено в тексте.
// status — индекс, проценты и лог-шкала; diff — абсолютное изменение (ему отрицательные значения не мешают).
function renderTransformControls(status, diff, settings, years, base, { trendOn, trendPossible, any, log }) {
  $("transform").value = settings.transform;
  for (const choice of $("transform").options) {
    choice.disabled = choice.value === "none" ? false : choice.value === "diff" ? !diff.ok : !status.ok;
  }
  $("transform").disabled = !status.ok && !diff.ok;
  $("base-label").hidden = settings.transform !== "index";
  $("base").replaceChildren(...years.map((y) => option(y, y)));
  $("base").value = base;
  const stepwise = settings.transform === "change" || settings.transform === "diff";
  $("log-scale").checked = settings.scale === "log";
  $("log-scale").disabled = !status.ok || stepwise;
  // Value, Mean, Median и Trend считаются по одним и тем же данным и не зависят друг от друга.
  // Недоступно только то, чего при текущих настройках нельзя посчитать; причина — в подсказке (title) и в тексте под флажками.
  const why = {
    "mean-line": any ? "" : "There are no values to calculate from.",
    "median-line": any ? "" : "There are no values to calculate from.",
    trend: !any ? "There are no values to calculate from." : log ? "The trend line is not drawn on a log scale."
      : !trendPossible ? `The trend needs at least ${MIN_TREND_POINTS} years with data in a country.` : "",
  };
  $("value-line").checked = chosenValue;
  $("trend").checked = trendOn;
  $("mean-line").checked = chosenMean && any;
  $("median-line").checked = chosenMedian && any;
  for (const [id, reason] of Object.entries(why)) {
    $(id).disabled = reason !== "";
    $(id).title = reason;
    $(id).parentElement.title = reason;
  }
  $("transform-help").textContent = [
    !status.ok ? `${status.reason}${diff.ok ? " The absolute change vs previous year is still available." : ""}` : "",
    status.ok && stepwise ? "Log scale is not available with the change vs previous year: the values can be zero or negative." : "",
    ...Object.values(why).filter(Boolean).filter((t, i, all) => all.indexOf(t) === i),
  ].filter(Boolean).join(" ");
}

// Пояснения под графиком: как посчитано, кто исключён, сколько точек скрыто.
function transformNotes(settings, base, baseWhy, excluded, noPoints, hiddenByLog) {
  $("transform-excluded").textContent = [
    excluded.length ? `Not in the index (no valid base value in ${base}): ${excluded.join(", ")}.` : "",
    noPoints.length ? `Nothing to show on the chart for: ${noPoints.join(", ")}.` : "",
  ].filter(Boolean).join(" ");
  const total = hiddenByLog.reduce((sum, h) => sum + h.hidden, 0);
  $("log-note").textContent = settings.scale === "log" && total
    ? `Log scale: ${total} point${total === 1 ? "" : "s"} with values ≤ 0 not shown: ${hiddenByLog.map((h) => `${h.name} (${h.hidden})`).join(", ")}.`
    : "";
}

// Таблица «динамики»: годы строками, страны столбцами, шапка закреплена; пропуск — «—».
function timeDataTable(rows, chosen, label, years) {
  const table = document.createElement("table");
  table.className = "stats";
  const head = table.createTHead().insertRow();
  head.append(Object.assign(document.createElement("th"), { textContent: "Year", scope: "col" }));
  for (const c of chosen) {
    // В шапке только названия стран, без флажков: флажки остались в списке стран.
    head.append(Object.assign(document.createElement("th"), { textContent: c.name, scope: "col" }));
  }
  const body = table.createTBody();
  for (const [year, ...cells] of rows) {
    const row = body.insertRow();
    row.insertCell().textContent = String(year);
    for (const value of cells) {
      const cell = row.insertCell();
      cell.textContent = value === null ? "—" : formatCoordinate(value);
      if (value === null) cell.className = "gap";
    }
  }
  const wrap = document.createElement("div");
  wrap.className = "table-scroll tall";
  wrap.append(table);
  const block = document.createElement("div");
  block.className = "table-block";
  block.append(Object.assign(document.createElement("h3"), { textContent: `Values by year, ${years[0]}–${years.at(-1)}: ${label}` }),
    wrap);
  return block;
}

// Подпись на конце линии: код страны ISO3 цветом линии, пока стран на графике не больше END_LABEL_MAX (иначе остаются легенда и подсказка).
// Близкие подписи сдвигаются по вертикали (labelLayout).
function endLabel(country, color, show) {
  return { show, distance: END_LABEL_GAP, formatter: country.iso3, color, fontSize: 11, fontWeight: 600 };
}

// Серии графика: линия каждой страны и, если нужно, её линия тренда. entries — {country, data}; data — значения по годам.
// Хвост из пропусков отрезается, чтобы подпись стояла у последней точки с данными.
// look: { value, shape, labels } — показывать ли сами значения, вид (lines / points / both) и подписи на концах.
function lineSeries(entries, years, trendOn, centre = { mean: false, median: false }, look = { value: true, shape: "both", labels: true }) {
  const series = [];
  const trendMissing = [];
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  entries.forEach((entry, index) => {
    const { country, data } = entry;
    const color = entry.color ?? LINE_COLORS[index % LINE_COLORS.length];
    const first = data.findIndex((v) => v !== null);
    const last = data.findLastIndex((v) => v !== null);
    const cut = data.slice(0, last + 1);
    const lone = (i) => cut[i] !== null && cut[i - 1] == null && cut[i + 1] == null; // одиночный год между пропусками
    const points = look.shape !== "lines";
    series.push({
      name: country.name, type: "line", connectNulls: false, itemStyle: { color }, z: 2,
      // «Lines»: только линия, но одиночный год между пропусками остаётся точкой; «Points»: только отметки; «Lines + points»: и то и другое.
      data: look.shape === "lines" ? cut.map((v, i) => (lone(i) ? { value: v, symbol: "circle", symbolSize: 5 } : v)) : cut,
      symbol: look.shape === "lines" ? "none" : "circle", symbolSize: points ? 6 : 5, showAllSymbol: points,
      lineStyle: { color, ...(look.shape === "points" && { width: 0 }) },
      // Без «Value» линия не рисуется, но серия остаётся: по ней легенда и расчёты.
      ...(!look.value && { silent: true, symbol: "none", data: cut.map(() => null), lineStyle: { color, width: 0 } }),
      endLabel: endLabel(country, color, look.value && look.labels), labelLayout: { moveOverlap: "shiftY" },
    });
    // Среднее и медиана — по значениям, которые показаны на графике (после преобразования; на лог-шкале без скрытых точек).
    const shownValues = data.filter(isNumber);
    if (shownValues.length) {
      const { mean, median } = describe(shownValues);
      for (const [on, label, value, type] of [[centre.mean, "mean", mean, [8, 4]], [centre.median, "median", median, [2, 3]]]) {
        if (!on) continue;
        series.push({
          name: `${country.name}: ${label}`, type: "line", symbol: "none", silent: true, z: 1,
          data: years.map(() => value), itemStyle: { color }, lineStyle: { color, type, width: 1.2 },
          tooltip: { valueFormatter: (v) => (v === null || v === undefined ? "no data" : `${number.format(v)} (${label} of the period)`) },
        });
      }
    }
    if (!trendOn) return;
    const fit = trendFit(observations(data, years));
    if (!fit) {
      trendMissing.push(country.name);
      return;
    }
    const slope = formatSigned(fit.slope);
    // Тренд — только между первым и последним годом с данными. В легенде его нет: он включается и выключается вместе со своей линией.
    series.push({
      name: `${country.name}${TREND_SUFFIX}`, type: "line", symbol: "none", silent: true, z: 1,
      data: years.slice(0, last + 1).map((year, i) => (i < first ? null : trendAt(fit, year))),
      itemStyle: { color }, lineStyle: { color, type: "dashed", width: 1.5 },
      tooltip: { valueFormatter: (v) => (v === null || v === undefined ? "no data" : `${number.format(v)} (slope ${slope} per year)`) },
    });
  });
  return { series, trendMissing };
}

// Легенда рядами под графиком: названия переносятся, прокрутки и листания нет. Щелчок включает и выключает страну (и её линии тренда, среднего, медианы).
function renderLegend(lines) {
  const box = $("chart-legend");
  box.hidden = !lines.length;
  box.replaceChildren(...lines.map(({ country }, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const off = legendOff.has(country.name);
    button.setAttribute("aria-pressed", String(!off));
    button.title = `${country.name}: ${off ? "show" : "hide"} on the chart`;
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = LINE_COLORS[index % LINE_COLORS.length];
    button.append(swatch, country.name);
    button.addEventListener("click", () => {
      if (legendOff.has(country.name)) legendOff.delete(country.name);
      else legendOff.add(country.name);
      draw();
    });
    item.append(button);
    return item;
  }));
}

function drawLines(values, chosen, status, diff, settings) {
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
    else lines.push({ country, data: shown.data, color: LINE_COLORS[lines.length % LINE_COLORS.length] });
  }
  // Что можно посчитать при текущих настройках: от этого зависит, какие флажки доступны.
  const trendPossible = !log && lines.some(({ data }) => observations(data, years).length >= MIN_TREND_POINTS);
  const trendOn = chosenTrend && trendPossible;
  renderTransformControls(status, diff, settings, years, base, { trendOn, trendPossible, any: lines.length > 0, log });
  const active = lines.filter(({ country }) => !legendOff.has(country.name));
  const look = { value: chosenValue, shape: chosenShape, labels: active.length <= END_LABEL_MAX };
  const { series, trendMissing } = lineSeries(active, years, trendOn, { mean: chosenMean && lines.length > 0, median: chosenMedian && lines.length > 0 }, look);

  showSummary(lines.length, empty, "No data for these years");
  transformNotes(settings, base, baseWhy, excluded, noPoints, hiddenByLog);
  const label = transformLabel(transform, base, current.unit);
  $("unit").textContent = transform === "none" ? current.unit : transform === "diff" ? label : `${label} (original unit: ${current.unit})`;
  $("trend-note").textContent = trendOn && trendMissing.length
    ? `No trend line (fewer than ${MIN_TREND_POINTS} years with data): ${trendMissing.join(", ")}.` : "";
  setExport("explorer-time-series.csv", [current], () => csvRowsTimeSeries(current, values, chosen, years, transform, base), undefined, {
    table: () => timeSheetTable(values, chosen, years, transform, base),
    settings: () => [
      ["Mode", "Time series"], ["Indicator", current.name], ["Unit", current.unit],
      ["Countries", chosen.map((c) => c.name).join(", ")], ["Period", `${years[0]}–${years.at(-1)}`],
      ["Transformation", transform === "none" ? "none" : `${label} (${transformCode(transform, base)})`],
      ["Log scale", log ? "yes (the axis only; the data are unchanged)" : "no"],
      ["Values", transform === "none" ? "original values" : "transformed values, as shown on the page"],
    ],
  });
  const showTable = chosenDisplay === "table";
  for (const button of document.querySelectorAll("[data-display]")) {
    button.setAttribute("aria-pressed", String(button.dataset.display === chosenDisplay));
  }
  $("chart").hidden = showTable;
  $("chart-legend").hidden = true;
  $("shape-switch").hidden = showTable;
  for (const button of document.querySelectorAll("[data-shape]")) button.setAttribute("aria-pressed", String(button.dataset.shape === chosenShape));
  $("data-table").hidden = !showTable;
  if (showTable) {
    $("data-table").replaceChildren(timeDataTable(timeTableRows(values, chosen, years, transform, base), chosen, label, years));
    return;
  }
  $("data-table").replaceChildren();
  $("chart-title").hidden = false;
  $("chart-title").textContent = `${current.name} over time, ${years[0]}–${years.at(-1)}${transform === "none" ? "" : ` (${label})`}`;
  renderLegend(lines);
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  setChartHeight("");
  chart.setOption(
    {
      animation: false,
      color: LINE_COLORS,
      // Флажки и коды на концах линий лежат на холсте; названия стран дублирует легенда под графиком, и график описан для чтения с экрана.
      aria: { enabled: true },
      grid: { left: 84, right: look.labels && active.length ? END_LABEL_ROOM : 16, top: 16, bottom: 52, containLabel: false },
      tooltip: {
        trigger: "axis",
        confine: true,
        renderMode: "richText",
        valueFormatter: (v) => (v === null || v === undefined ? "no data" : number.format(v)),
      },
      xAxis: { type: "category", data: years.map(String), boundaryGap: false, name: "Year", nameLocation: "middle", nameGap: 30 },
      yAxis: {
        type: log ? "log" : "value",
        scale: !log,
        ...yTitle(label, $("chart").clientHeight - 64),
        axisLabel: { formatter: axisLabel },
      },
      series,
    },
    { notMerge: true },
  );
}

// Столбец, по которому реально сортируется таблица: скрытый («+» не нажата) или неподходящий для показателя заменяется страной.
function sortColumn(metrics) {
  const hidden = !chosenExtra && EXTRA_KEYS.includes(chosenSortCol);
  return chosenSortCol !== "country" && !hidden && metrics.some((m) => m.key === chosenSortCol) ? chosenSortCol : "country";
}

function orderStatRows(rows, column, direction) {
  if (column !== "country") return sortStatRows(rows, column, direction);
  const byName = [...rows].sort((a, b) => a.name.localeCompare(b.name, "en"));
  return direction === "desc" ? byName.reverse() : byName;
}

// Кнопка «+» в шапке таблицы: открывает или закрывает пять столбцов (годы с данными, первый и последний год и значения).
function extraToggle() {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "extra-toggle";
  button.className = "plus-mini";
  button.textContent = chosenExtra ? "−" : "+";
  button.setAttribute("aria-pressed", String(chosenExtra));
  button.setAttribute("aria-label", chosenExtra ? "Hide extra columns" : "Show more columns");
  button.title = chosenExtra ? "Hide extra columns" : "Show more columns";
  button.addEventListener("click", () => {
    chosenExtra = !chosenExtra;
    draw();
  });
  return button;
}

// «Статистика за период» («динамика», вкладка Statistics): таблица или диаграмма по странам. Считается по исходным значениям, без преобразований.
function drawStats(values, chosen, from, to) {
  const item = current;
  const years = yearRange(from, to);
  const options = statOptions(item, values);
  const metrics = metricsFor(item);
  const chartMetrics = chartStats(metrics);
  const metric = chartMetrics.find((m) => m.key === chosenMetric) ?? chartMetrics[0];
  const rows = chosen.map((country) => ({ country, name: country.name, stats: periodStats(values[country.iso3], years, options) }));
  const shown = rows.filter((r) => r.stats.n > 0);
  const asTable = chosenStatView === "table";
  const column = sortColumn(metrics);
  const ordered = orderStatRows(rows, column, chosenSortDir);

  for (const id of ["transform-excluded", "log-note", "trend-note"]) $(id).textContent = "";
  $("unit").textContent = item.unit;
  showSummary(shown.length, rows.filter((r) => r.stats.n === 0).map((r) => r.name), `No data for ${from}–${to}`);

  $("stats-controls").hidden = false;
  for (const button of document.querySelectorAll("[data-statview]")) {
    button.setAttribute("aria-pressed", String(button.dataset.statview === chosenStatView));
  }
  // «Show» нужен только диаграмме; у таблицы вместо него сортировка (столбец и направление).
  $("metric").replaceChildren(...chartMetrics.map((m) => option(m.key, m.short)));
  $("metric").value = metric.key;
  $("metric-label").hidden = asTable;
  const visible = metrics.filter((m) => chosenExtra || !EXTRA_KEYS.includes(m.key));
  $("sortcol").replaceChildren(option("country", "Country"), ...visible.map((m) => option(m.key, m.label.replace(/ \([^)]*\)$/, ""))));
  $("sortcol").value = column;
  $("sort-group").hidden = !asTable;
  $("sortdir").value = chosenSortDir;

  const notes = statsNotes({ ...options, from, to, transformed: chosenTransform !== "none" }); // для листа Notes в Excel
  const summary = summarizeAcross(shown.map((r) => r.stats), metrics);
  const csv = statsCsv(item, ordered.map((r) => r.country), ordered.map((r) => r.stats), metrics, from, to, summary, shown.length);
  setExport("explorer-statistics.csv", [item], () => csv.rows, csv.columns, {
    table: () => statsSheetTable(item, ordered.map((r) => r.country), ordered.map((r) => r.stats), metrics, from, to, summary, shown.length),
    settings: () => [
      ["Mode", "Time series"], ["View", "Statistics"], ["Indicator", item.name], ["Unit", item.unit],
      ["Countries", chosen.map((c) => c.name).join(", ")], ["Period", `${from}–${to}`],
      ["Values", "original values (no transformation)"], ["Statistics", notes.join(" ")],
      ["Summary", summaryTitle(shown.length, from, to)],
    ],
  });

  $("chart").hidden = asTable;
  $("data-table").hidden = !asTable;
  if (!asTable) {
    $("data-table").replaceChildren();
    $("chart-title").hidden = false;
    $("chart-title").textContent = `${metric.short} by country, ${item.name}, ${from}–${to}`;
    const bars = sortStatRows(rows, metric.key, "desc").map((r) => ({ name: r.name, value: r.stats[metric.key], years: null }));
    drawBars(chart, $("chart"), bars, null, chartTitle(metric, item.unit, from, to), sampleLine(metric.key, summary[metric.key]));
    return;
  }
  // На странице колонки с годами и первым/последним значением скрыты, пока не нажата «+» (она в шапке таблицы); CSV и Excel берут все колонки.
  const body = ordered.map((r) => ({ cells: [r.name, ...visible.map((m) => formatMetric(m, r.stats))] }));
  const total = SUMMARY_ROWS.map(([row, label]) => ({ cells: [label, ...visible.map((m) => formatSummary(m, summary[m.key], row))], total: true }));
  const head = (m) => ({ text: m.label, unit: metricUnit(m, item.unit), title: m.full ?? m.label });
  const block = tableBlock(`Statistics by country, ${item.name}, ${from}–${to}`, ["Country", ...visible.map(head)], body, { wide: true, flags: true, plus: extraToggle() });
  const second = tableBlock(summaryTitle(shown.length, from, to), ["Statistic", ...visible.map(head)], total, { wide: true });
  $("data-table").replaceChildren(block, second);
}

function compareSettings(items, chosen, from, to, average, metric = null) {
  return [
    ["Mode", "Compare countries"], ["Indicators", items.map((i) => `${i.name} (${metric ? metricUnit(metric, i.unit) : i.unit})`).join("; ")],
    ["Countries", chosen.map((c) => c.name).join(", ")],
    [average || metric ? "Period" : "Year", average || metric ? `${from}–${to}` : String(from)],
    ["Statistic", metric ? `${metric.label}, calculated over the years with data in each country; where it cannot be calculated the cell is empty` : ""],
    ["Averaging", average ? "arithmetic mean of the years with data; a country needs data for at least half of the years" : ""],
  ];
}

// Подпись оси значений: единица из метаданных и год или период.
function barTitle(item, average, year, start, end) {
  return `${item.unit}, ${average ? `average ${start}–${end}` : year}`;
}

// length — число лет периода для среднего, null для одного года.
function drawBars(target, box, rows, length, valueTitle, reference = null) {
  const narrow = box.clientWidth < 500;
  // На узком экране «5/6» переносится под значение, иначе подпись не помещается.
  const gap = narrow ? "\n" : " ";
  // Пометки «годы использовано / годы периода» на столбцах скрыты по умолчанию (включаются кнопкой «+» в таблице, адрес used=1); в подсказке они есть всегда.
  const marks = Boolean(length) && chosenUsed;
  const label = (row) => {
    const text = row.value === null ? "no data" : formatValue(row.value);
    return marks ? `${text}${gap}(${row.years}/${length})` : text;
  };
  box.style.height = `${rows.length ? rows.length * (marks && narrow ? 36 : 28) + 78 : 0}px`;
  target.resize();
  const labelWidth = narrow ? 110 : 170;
  const negative = rows.some((r) => r.value < 0);
  // Пометка «no data» стоит справа от нуля, ей тоже нужно место.
  const positive = rows.some((r) => r.value > 0 || r.value === null);
  // Запас по краям, чтобы подпись значения не вылезала за график и не наезжала на названия.
  const plot = Math.max(box.clientWidth - labelWidth - 56, 100);
  const text = Math.max(0, ...rows.map((r) => Math.max(...label(r).split("\n").map((line) => line.length)))) * 7 + 8; // ширина подписи, px
  const share = Math.min(text / plot, 0.4);
  // Размах считаем от нуля: ось всегда включает его.
  const room = (v) => ((Math.max(v.max, 0) - Math.min(v.min, 0)) * share) / (1 - share * (negative && positive ? 2 : 1));
  target.setOption(
    {
      animation: false,
      grid: { left: labelWidth + 40, right: 16, top: 8, bottom: 52 },
      tooltip: {
        trigger: "item",
        confine: true,
        renderMode: "richText",
        formatter: (item) => {
          const row = rows[item.dataIndex];
          return `${item.name}: ${label(row)}${length && row.years !== null && row.years !== undefined ? `\n(${row.years} of ${length} years used)` : ""}`;
        },
      },
      xAxis: {
        type: "value",
        min: negative ? (v) => Math.min(v.min, 0) - room(v) : 0,
        max: positive ? (v) => Math.max(v.max, 0) + room(v) || 1 : 0,
        splitNumber: narrow ? 3 : 5,
        name: valueTitle,
        nameLocation: "middle",
        nameGap: 30,
        nameTextStyle: { width: plot, overflow: "truncate" },
        axisLabel: { formatter: axisLabel, showMinLabel: !negative, showMaxLabel: !positive, hideOverlap: true },
      },
      yAxis: {
        type: "category",
        name: "Country",
        nameLocation: "middle",
        nameRotate: 90,
        nameGap: labelWidth + 12,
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
        // Линия «по выборке»: тонкий красный пунктир без подписи и числа (число есть в сводной таблице, смысл — в справке).
        ...(reference && {
          markLine: {
            silent: true, symbol: "none", animation: false,
            lineStyle: { color: "#d97a85", type: "dashed", width: 1 },
            label: { show: false },
            data: [{ xAxis: reference.value }],
          },
        }),
      }],
    },
    { notMerge: true },
  );
}

// Порядок стран в таблице статистики «Сравнения»: по названию страны или по значению показателя (страны без значения в конце).
function orderIndexes(panels, items, column, direction) {
  const names = panels[0].map((row) => row.name);
  const index = names.map((_, r) => r);
  const col = items.findIndex((item) => item.code === column);
  if (col < 0) {
    index.sort((a, b) => names[a].localeCompare(names[b], "en"));
    return direction === "desc" ? index.reverse() : index;
  }
  const value = (r) => panels[col][r].value;
  return index.sort((a, b) => {
    if (value(a) === null || value(b) === null) return (value(a) === null) - (value(b) === null) || names[a].localeCompare(names[b], "en");
    return (direction === "desc" ? value(b) - value(a) : value(a) - value(b)) || names[a].localeCompare(names[b], "en");
  });
}

// «Сравнение»: три вкладки результата — Chart (столбцы, с лимитами), Table (без ограничений), Statistics (статистика за период).
function drawPanels(codes, valuesList, chosen, year, start, end, common) {
  const average = $("view").value === "average";
  const [from, to] = average ? [start, end] : [year, year];
  const length = to - from + 1;
  const whenShort = average ? `${from}–${to}` : String(from);
  $("year-note").textContent = codes.length > 1 && common === null
    ? "No year has enough data for all selected indicators, so the default year of the first indicator is used."
    : "";
  const items = codes.map((code) => indicators.find((x) => x.code === code));
  $("multi-title-text").textContent = items.length === 1 ? items[0].name : "Selected indicators";
  $("multi-title-info").replaceChildren(infoButton(items));
  const years = yearRange(from, to);
  // Показатель без единого наблюдения среди выбранных стран и периода: предупреждение; в лимит и на графики он не входит.
  const unitsOf = items.map((item) => item.unit); // график и таблица показывают значения, не статистику
  const { drawn, empty, thin } = chartIndicators(items, valuesList, chosen, years, unitsOf);
  const limit = barLimitMessage(chosen.length, drawn.length);
  // Без выбора пользователя при превышении лимита сразу открывается таблица; если пользователь сам нажал Chart, он видит предупреждение.
  const form = chosenForm ?? (limit ? "table" : "chart");
  shownForm = form;
  const stats = form === "stats";
  for (const button of document.querySelectorAll("[data-form]")) button.setAttribute("aria-pressed", String(button.dataset.form === form));
  $("sort-label").hidden = stats;
  $("stat-label").hidden = !stats;
  $("csort-group").hidden = !stats;
  // Одно предупреждение со значком «!» над графиком (только на вкладке Chart): показатели без данных среди выбранных стран и показатели, для которых не определена z-оценка.
  const skipped = chosen.length && form === "chart" ? [...empty.map((i) => ({ i, reason: "" })), ...thin.map((i) => ({ i, reason: "fewer than 2 countries with data" }))] : [];
  $("multi-warnings").replaceChildren(...(skipped.length ? [(() => {
    const note = document.createElement("li");
    note.append("No observations for ");
    skipped.forEach(({ i, reason }, k) => {
      if (k) note.append("; ");
      note.append(foldedName(items[i].name, null, COMPARE_NAME_LIMIT), ...(reason ? [` (${reason})`] : []));
    });
    note.append(` among the selected countries in ${whenShort}. Not shown on the chart.`);
    return note;
  })()] : []));
  $("multi-message").className = "";
  $("multi-message").textContent = chosen.length ? "" : "Select at least one country.";
  $("panel-main").replaceChildren();
  $("panel-each").replaceChildren();
  if (!chosen.length) return;
  if (stats && !average) {
    // Статистика нужна период, а не один год: ничего не считаем, выгрузки нет.
    $("multi-message").textContent = "Choose a period to see statistics: set View to Period average.";
    $("multi-message").className = "warn";
    $("export").hidden = true;
    return;
  }
  const metric = stats ? compareStat($("stat").value) : null;
  const when = `${from}–${to}`;
  let panels = stats
    ? alignedStatRows(valuesList, items, chosen, years, metric.key, "name")
    : alignedRows(valuesList, chosen, from, to, $("sort").value);
  const column = items.some((item) => item.code === chosenSortCol) ? chosenSortCol : "country";
  if (stats) {
    const order = orderIndexes(panels, items, column, chosenSortDir);
    panels = panels.map((panel) => order.map((r) => panel[r]));
    $("csortcol").replaceChildren(option("country", "Country"), ...items.map((item) => option(item.code, item.name)));
    $("csortcol").value = column;
    $("csortdir").value = chosenSortDir;
  }
  const unitOf = (item) => (metric ? metricUnit(metric, item.unit) : item.unit);
  const valueText = (row) => (row.value === null ? "—" : metric ? formatMetric(metric, { [metric.key]: row.value }) : formatCoordinate(row.value));
  const kind = metric ? metric.label : average ? "Period average" : "Value";

  // Таблица со статистикой по выбранным странам есть только на вкладке Statistics (и в её CSV и Excel).
  const across = stats ? acrossStats(items, panels, unitOf) : null;
  const block = across ? acrossBlock(across, when) : null;
  const csv = stats ? compareStatsCsv(items, panels, chosen, from, to, metric) : null;
  $("export").hidden = false;
  setExport("explorer-compare.csv", items, () => {
    const base = csv ? csv.rows : csvRowsCompare(items, valuesList, chosen, from, to, $("sort").value, average);
    return across ? [...base, ...acrossCsvRows(across, when)] : base;
  }, csv?.columns, {
    table: () => {
      const table = stats ? compareStatsSheetTable(items, panels, metric, from, to) : compareSheetTable(items, valuesList, chosen, from, to, $("sort").value, average);
      return block ? withAcross(table, block) : table;
    },
    settings: () => [...compareSettings(items, chosen, from, to, average, metric), ["Tab", stats ? "Statistics" : form === "table" ? "Table" : "Chart"], ...(block ? [["Statistics across the selected countries", block.title]] : [])],
  });

  if (stats) {
    const head = ["Country", ...items.map((item) => ({ text: item.name, unit: unitOf(item), title: item.name }))];
    const rows = panels[0].map((row, r) => ({ cells: [row.name, ...panels.map((panel) => valueText(panel[r]))] }));
    $("panel-main").append(
      tableBlock(`${metric.label} by country, ${when}`, head, rows, { wide: true, flags: true, limit: COMPARE_NAME_LIMIT }),
      tableBlock(acrossTitle(when), ["Indicator", "Unit", ...ACROSS_COLUMNS.map(([, label]) => label)],
        across.map(({ item, unit, stats: s }) => ({ cells: [item.name, unit, ...ACROSS_COLUMNS.map(([key]) => formatAcross(key, s[key]))] })), { wide: true, limit: COMPARE_NAME_LIMIT }),
    );
    return;
  }

  if (form === "table") {
    // Страны в строках, показатели в столбцах. Годы с данными («5/6») скрыты, пока не нажата «+» над таблицей; в CSV и Excel они есть всегда.
    const used = average && chosenUsed;
    const head = ["Country", ...items.flatMap((item) => [{ text: item.name, unit: item.unit, title: item.name }, ...(used ? ["Years used"] : [])])];
    const rows = panels[0].map((row, r) => ({
      cells: [row.name, ...panels.flatMap((panel) => [valueText(panel[r]), ...(used ? [`${panel[r].years}/${length}`] : [])])],
    }));
    const title = `${kind} by country, ${whenShort} (${chosen.length} ${chosen.length === 1 ? "country" : "countries"}, ${items.length} ${items.length === 1 ? "indicator" : "indicators"})`;
    $("panel-main").append(tableBlock(title, head, rows, { wide: true, flags: true, plus: average ? usedToggle() : null, plusAt: 1, limit: COMPARE_NAME_LIMIT }));
    return;
  }

  if (limit) {
    $("multi-message").textContent = limit;
    $("multi-message").className = "warn";
    return;
  }
  const text = (tag, content, className = "") => {
    const node = document.createElement(tag);
    node.textContent = content;
    node.className = className;
    return node;
  };
  const section = (title, box, ...more) => {
    const node = document.createElement("section");
    node.className = "panel";
    node.append(text("h3", title, "result-title"), ...more, box);
    return node;
  };
  // Единая строка «No data: …» под графиком: страны без значения (в группе — с показателями, которых нет).
  const missing = (rows) => rows.filter((r) => r.value === null).map((r) => r.name);
  const panelFor = (i, box, target) => drawBars(target, box, panels[i], average ? length : null,
    barTitle(items[i], average, year, start, end));
  if (drawn.length === 1) {
    // Один показатель: один большой график на всё место.
    const i = drawn[0];
    const box = document.createElement("div");
    $("panel-main").append(section(`${kind} by country, ${items[i].name}, ${whenShort}`, box));
    const target = echarts.init(box);
    panelCharts.push(target);
    panelFor(i, box, target);
    $("panel-main").append(text("p", noDataLine(missing(panels[i])), "no-data-line"));
    return;
  }
  if (!drawn.length) return;
  // Несколько показателей: сверху один график «страны × показатели» на всю ширину, ниже графики по каждому показателю, по два в ряд.
  const sameUnit = sameUnits(drawn.map((i) => unitOf(items[i])));
  const groupBox = document.createElement("div");
  const legend = document.createElement("ul");
  legend.className = "legend indicators";
  legend.setAttribute("aria-label", "Indicators on the chart");
  drawn.forEach((i, k) => {
    const item = document.createElement("li");
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = LINE_COLORS[k % LINE_COLORS.length];
    item.append(swatch, items[i].name);
    legend.append(item);
  });
  const title = `${sameUnit ? kind : `${kind} as z-scores`} by country, ${drawn.length} indicators, ${whenShort}`;
  $("panel-main").append(section(title, groupBox, legend));
  const groupChart = echarts.init(groupBox);
  panelCharts.push(groupChart);
  drawGroupedBars(groupChart, groupBox, drawn.map((i) => items[i]), drawn.map((i) => panels[i]), unitOf, metric, sameUnit);
  const groupMissing = panels[0].flatMap((row, r) => {
    const lacking = drawn.filter((i) => panels[i][r].value === null);
    if (!lacking.length) return [];
    return [lacking.length === drawn.length ? row.name : `${row.name}: ${lacking.map((i) => items[i].name).join(", ")}`];
  });
  $("panel-main").append(text("p", noDataLine(groupMissing, "; "), "no-data-line"));
  drawn.forEach((i) => {
    const box = document.createElement("div");
    $("panel-each").append(section(`${kind} by country, ${items[i].name}, ${whenShort}`, box, text("p", `Unit: ${unitOf(items[i])}`)));
    const target = echarts.init(box);
    panelCharts.push(target);
    panelFor(i, box, target);
    $("panel-each").lastChild.append(text("p", noDataLine(missing(panels[i])), "no-data-line"));
  });
}

// Кнопка «+» в шапке таблицы «Сравнения»: показывает или скрывает пометки «годы использовано / годы периода».
function usedToggle() {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "used-toggle";
  button.className = "plus-mini";
  button.textContent = chosenUsed ? "−" : "+";
  button.setAttribute("aria-pressed", String(chosenUsed));
  button.setAttribute("aria-label", chosenUsed ? "Hide extra columns (years used)" : "Show more columns (years used out of the years in the period)");
  button.title = chosenUsed ? "Hide extra columns" : "Show more columns";
  button.addEventListener("click", () => {
    chosenUsed = !chosenUsed;
    draw();
  });
  return button;
}

// Сгруппированные столбцы «страны × показатели». Одинаковые единицы — исходные значения; разные — z-оценки по выбранным странам.
// Легенда (ключ цветов) — списком под заголовком, рядами; в самом графике её нет.
function drawGroupedBars(target, box, items, panels, unitOf, metric, sameUnit) {
  const names = panels[0].map((row) => row.name);
  const plotted = panels.map((panel) => (sameUnit ? panel.map((row) => row.value) : zScores(panel.map((row) => row.value))));
  const barHeight = 12;
  box.style.height = `${names.length * (items.length * barHeight + 14) + 100}px`;
  target.resize();
  // Подпись оси прямо говорит, что показано: исходные значения (единица общая) или z-оценки (единицы разные).
  const title = sameUnit
    ? `Original values (the same unit for all indicators): ${metric ? `${metric.label}, ` : ""}${unitOf(items[0])}`
    : `z-scores across the selected countries (the indicators have different units)`;
  target.setOption(
    {
      animation: false,
      aria: { enabled: true },
      color: LINE_COLORS,
      grid: { left: 168, right: 24, top: 12, bottom: 64 },
      tooltip: {
        trigger: "item", confine: true, renderMode: "richText",
        formatter: (info) => {
          const row = panels[info.seriesIndex][info.dataIndex];
          const raw = row.value === null ? "no data" : `${formatCoordinate(row.value)} ${unitOf(items[info.seriesIndex])}`;
          const z = sameUnit || row.value === null ? "" : plotted[info.seriesIndex][info.dataIndex] === null ? " (z-score not defined)" : ` (z = ${formatStat(plotted[info.seriesIndex][info.dataIndex])})`;
          return `${row.name}\n${items[info.seriesIndex].name}: ${raw}${z}`;
        },
      },
      xAxis: { type: "value", name: title, nameLocation: "middle", nameGap: 32, axisLabel: { formatter: axisLabel, hideOverlap: true }, nameTextStyle: { width: Math.max(box.clientWidth - 200, 120), overflow: "break" } },
      yAxis: { type: "category", inverse: true, data: names, name: "Country", nameLocation: "middle", nameRotate: 90, nameGap: 148, axisTick: { show: false }, axisLabel: { interval: 0, width: 130, overflow: "break" } },
      series: items.map((item, i) => ({
        name: item.name, type: "bar", barMaxWidth: barHeight, data: plotted[i].map((v) => v ?? 0),
        itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
      })),
    },
    { notMerge: true },
  );
}

function showError(error) {
  $("message").textContent = `Could not load data (${error.message}).`;
}

async function start() {
  [indicators, countries] = await Promise.all([load("data/indicators.json"), load("data/countries.json")]);
  // Общее окошко «How to read this page»: блок зависит от режима и от того, показана ли статистика за период.
  bindHelpButton($("help-button"), helpContext);
  const state = readState(location.search, indicators.map((i) => i.code), countries.map((c) => c.iso3));
  // В «связи» без countries в адресе подсветки нет: все точки одинаковые. В других режимах — страны по умолчанию.
  if (state.countries || state.mode === "relation") {
    selected.clear();
    (state.countries ?? []).forEach((code) => selected.add(code));
  }
  mode = state.mode;
  chosenYear = state.year;
  chosenDisplay = mode === "time" && ["table", "stats"].includes(state.view) ? state.view : "chart";
  chosenTrend = state.trend ?? false;
  chosenMean = state.mean ?? false;
  chosenValue = state.value ?? true;
  chosenShape = state.shape ?? "lines";
  chosenExtra = state.extra ?? false;
  chosenSortCol = state.sortcol ?? "country";
  chosenSortDir = state.sortdir ?? "asc";
  chosenForm = state.form ?? null;
  chosenUsed = state.used ?? false;
  chosenMedian = state.median ?? false;
  chosenMetric = state.metric ?? null;
  chosenStatView = state.statview ?? "table";
  nameToIso = new Map(countries.map((c) => [c.name, c.iso3]));
  chosenView = mode === "time" ? null : state.view;
  chosenScope = state.scope ?? "all";
  chosenZero = state.zero ?? false;
  $("zero-axis").checked = chosenZero;
  chosenTransform = state.transform;
  chosenBase = state.base;
  chosenScale = state.scale;
  chosenAvg = state.avg ?? "common";
  $("avg").value = chosenAvg;
  $("view").value = chosenView ?? "single";
  if (state.start && state.end && state.start <= state.end) chosenPeriod = [state.start, state.end];
  $("sort").value = state.sort ?? "desc";
  $("sortfield").value = $("sort").value.startsWith("name") ? "name" : "value";
  $("sortorder").value = $("sort").value === "asc" || $("sort").value === "name" ? "asc" : "desc";
  renderCountries();
  // Сравнение без показателя в адресе открывается пустым: показатель выбирает пользователь.
  const initial = state.indicators ?? (mode === "compare" ? [] : [DEFAULT_INDICATOR]);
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
  if (checked) list.scrollTop = checked.parentElement.getBoundingClientRect().top - list.getBoundingClientRect().top - 60;

  $("indicator-search").addEventListener("input", renderIndicators);
  $("country-search").addEventListener("input", renderCountries);
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.addEventListener("click", () => {
      mode = button.dataset.mode;
      // Остальные режимы без показателя не работают: после пустого сравнения берётся показатель по умолчанию.
      if (mode !== "compare" && !picked.length) picked = [DEFAULT_INDICATOR];
      if (mode === "relation") {
        picked = withRelationPair(picked);
        return setPicked(picked);
      }
      if (current?.code !== picked[0]) return setPicked(picked);
      renderIndicators();
      draw();
    });
  }
  $("download").addEventListener("click", download);
  $("download-xlsx").addEventListener("click", downloadExcel);
  for (const button of document.querySelectorAll("[data-display]")) {
    button.addEventListener("click", () => {
      chosenDisplay = button.dataset.display;
      draw();
    });
  }
  for (const button of document.querySelectorAll("[data-statview]")) {
    button.addEventListener("click", () => {
      chosenStatView = button.dataset.statview;
      draw();
    });
  }
  $("metric").addEventListener("change", () => {
    chosenMetric = $("metric").value;
    draw();
  });
  for (const button of document.querySelectorAll("[data-shape]")) {
    button.addEventListener("click", () => {
      chosenShape = button.dataset.shape;
      draw();
    });
  }
  for (const [id, set] of [["value-line", (on) => { chosenValue = on; }], ["mean-line", (on) => { chosenMean = on; }], ["median-line", (on) => { chosenMedian = on; }]]) {
    $(id).addEventListener("change", () => {
      set($(id).checked);
      draw();
    });
  }
  $("sortcol").addEventListener("change", () => {
    chosenSortCol = $("sortcol").value;
    draw();
  });
  $("sortdir").addEventListener("change", () => {
    chosenSortDir = $("sortdir").value;
    draw();
  });
  $("trend").addEventListener("change", () => {
    chosenTrend = $("trend").checked;
    draw();
  });
  for (const button of document.querySelectorAll("[data-scope]")) {
    button.addEventListener("click", () => {
      chosenScope = button.dataset.scope;
      draw();
    });
  }
  $("zero-axis").addEventListener("change", () => {
    chosenZero = $("zero-axis").checked;
    draw();
  });
  $("axis-x").addEventListener("change", () => setAxes($("axis-x").value, picked[1]));
  $("axis-y").addEventListener("change", () => setAxes(picked[0], $("axis-y").value));
  $("year").addEventListener("change", () => {
    chosenYear = Number($("year").value);
    draw();
  });
  // Сортировка в «сравнении» (Chart и Table): «Sort by» (Value / Name) и направление — два списка; в адресе одно значение sort (desc, asc, name, namedesc).
  const readSort = () => {
    const order = $("sortorder").value;
    $("sort").value = $("sortfield").value === "value" ? order : order === "desc" ? "namedesc" : "name";
    draw();
  };
  $("sortfield").addEventListener("change", readSort);
  $("sortorder").addEventListener("change", readSort);
  $("csortcol").addEventListener("change", () => {
    chosenSortCol = $("csortcol").value;
    draw();
  });
  $("csortdir").addEventListener("change", () => {
    chosenSortDir = $("csortdir").value;
    draw();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $("nodata-hint").textContent) hideHint();
  });
  for (const button of document.querySelectorAll("[data-form]")) {
    button.addEventListener("click", () => {
      chosenForm = button.dataset.form;
      draw();
    });
  }
  $("stat").addEventListener("change", () => {
    chosenMetric = $("stat").value;
    draw();
  });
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
    if (mode === "compare" || (mode === "time" && chosenDisplay === "stats")) draw();
  }).observe(result);
}

window.addEventListener("unhandledrejection", (event) => showError(event.reason));
start().catch(showError);
