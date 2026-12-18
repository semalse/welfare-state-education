// Статистика за период по каждой стране и линия тренда: чистые функции, страницу они не трогают.
import { describe, formatCoordinate, formatStat, isOrdinal, regression, transformStatus } from "./logic.mjs";

/** Для линии тренда и для наклона в таблице нужно не меньше стольких лет с данными. */
export const MIN_TREND_POINTS = 5;

/**
 * Единицы, для которых сумма по годам имеет смысл. Список ПУСТОЙ намеренно: он заполняется только для потоков
 * (суммарных величин за год: например, расходы или число выпускников за год), а таких показателей в наборе нет.
 * Численность населения даёт человеко-годы, а душевые показатели, средние на человека и суммы «на получателя» — это уровни
 * на единицу, а не потоки; их сумма по годам смысла не имеет. Поэтому столбец «Sum over years» на сайте не появляется.
 * Код суммы оставлен (он проверяется тестами на искусственных данных): единицы потока можно передать в isAdditive,
 * metricsFor и statOptions третьим аргументом.
 */
export const ADDITIVE_UNITS = [];

/** Показывать ли сумму по годам для показателя: единица в списке потоков и шкала не порядковая. */
export function isAdditive(item, units = ADDITIVE_UNITS) {
  return !isOrdinal(item) && units.includes(item.unit);
}

export const isNumber = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * Линейный тренд методом наименьших квадратов по годам. obs — пары [год, значение] по возрастанию года.
 * Меньше minPoints точек (или все годы одинаковы) — null. slope — изменение за год, в единицах значения.
 */
export function trendFit(obs, minPoints = MIN_TREND_POINTS) {
  if (obs.length < minPoints) return null;
  const year0 = obs[0][0];
  // Годы отсчитываются от первого: так intercept — значение в первом году, а не в году 0.
  const fit = regression(obs.map(([year]) => year - year0), obs.map(([, value]) => value));
  return fit ? { slope: fit.slope, intercept: fit.intercept, year0, n: obs.length } : null;
}

/** Значение линии тренда в году. */
export function trendAt(fit, year) {
  return fit.intercept + fit.slope * (year - fit.year0);
}

/** Пары [год, значение] из ряда с пропусками (null) по списку лет; пропуски выбрасываются. */
export function observations(data, years) {
  return years.flatMap((year, i) => (isNumber(data[i]) ? [[year, data[i]]] : []));
}

/**
 * Статистика одной страны за период: byYear — значения по годам, years — годы периода.
 * Конечные точки — первый и последний год с данными В ЭТОЙ стране и в этом периоде.
 * options: ordinal — порядковая шкала (среднее, SD и всё, что считается разностями, не считается);
 * percentOk — можно ли процентные показатели (нет отрицательных значений в показателе); additive — считать сумму.
 * Нет значения — null: пропуск не нуль.
 */
export function periodStats(byYear, years, { ordinal = false, percentOk = true, additive = false } = {}) {
  const obs = years.filter((year) => isNumber(byYear?.[year])).map((year) => [year, byYear[year]]);
  const empty = {
    n: 0, firstYear: null, firstValue: null, lastYear: null, lastValue: null, mean: null, median: null, sd: null,
    min: null, minYear: null, max: null, maxYear: null, change: null, changePct: null, avgChange: null, cagr: null, trend: null, sum: null,
  };
  if (!obs.length) return empty;
  const values = obs.map(([, v]) => v);
  const { n, mean, median, sd, min, max } = describe(values);
  // При совпадении берётся самый ранний год.
  const minYear = obs.find(([, v]) => v === min)[0];
  const maxYear = obs.find(([, v]) => v === max)[0];
  const [firstYear, firstValue] = obs[0];
  const [lastYear, lastValue] = obs.at(-1);
  const span = lastYear - firstYear;
  const differences = !ordinal && span > 0;
  const fit = ordinal ? null : trendFit(obs);
  return {
    ...empty,
    n, firstYear, firstValue, lastYear, lastValue, median, min, minYear, max, maxYear,
    mean: ordinal ? null : mean,
    sd: ordinal ? null : sd,
    change: differences ? lastValue - firstValue : null,
    changePct: differences && percentOk && firstValue > 0 ? (lastValue / firstValue - 1) * 100 : null,
    avgChange: differences ? (lastValue - firstValue) / span : null,
    // Среднегодовой темп роста: только если оба конечных значения больше нуля
    cagr: differences && percentOk && firstValue > 0 && lastValue > 0 ? ((lastValue / firstValue) ** (1 / span) - 1) * 100 : null,
    trend: fit ? fit.slope : null,
    sum: additive && !ordinal ? values.reduce((total, v) => total + v, 0) : null,
  };
}

/**
 * Показатели таблицы статистики. kind: count (целое), year, value (в единице показателя), percent (%), rate (единица в год),
 * cagr (% в год). ordinal: показывается и для порядковых шкал. additive: только для единиц потока (сейчас список пуст).
 */
export const STAT_METRICS = [
  { key: "n", label: "Years with data", kind: "count", ordinal: true },
  { key: "firstYear", label: "First year with data", kind: "year", ordinal: true },
  { key: "firstValue", label: "Value in first year", kind: "value", ordinal: true },
  { key: "lastYear", label: "Last year with data", kind: "year", ordinal: true },
  { key: "lastValue", label: "Value in last year", kind: "value", ordinal: true },
  { key: "mean", label: "Mean", kind: "value" },
  { key: "median", label: "Median", kind: "value", ordinal: true },
  { key: "min", label: "Min (year)", kind: "value", ordinal: true, yearKey: "minYear" },
  { key: "max", label: "Max (year)", kind: "value", ordinal: true, yearKey: "maxYear" },
  { key: "sd", label: "SD", kind: "value" },
  { key: "change", label: "Absolute change", kind: "value" },
  { key: "changePct", label: "Change, %", kind: "percent" },
  { key: "avgChange", label: "Average change per year", kind: "rate" },
  { key: "cagr", label: "CAGR", kind: "cagr" },
  { key: "trend", label: "Trend slope", full: "Trend slope per year (linear trend, least squares)", kind: "rate" },
  { key: "sum", label: "Sum over years", kind: "value", additive: true },
];

/** Порядок и подписи статистик в списке «Show» (вкладка Statistics, диаграмма): по важности, «Years with data» последней. */
export const CHART_STATS = [
  ["mean", "Mean"], ["median", "Median"], ["lastValue", "Last value"], ["change", "Change"], ["changePct", "Change %"],
  ["avgChange", "Average change per year"], ["cagr", "CAGR"], ["trend", "Trend slope"], ["sd", "SD"], ["min", "Min"], ["max", "Max"],
  ["firstValue", "First value"], ["n", "Years with data"],
];

/** Статистики для диаграммы в нужном порядке: [{...показатель, short}]; чего нельзя посчитать для показателя (порядковая шкала), нет. */
export function chartStats(metrics) {
  return CHART_STATS.flatMap(([key, short]) => {
    const metric = metrics.find((m) => m.key === key);
    return metric ? [{ ...metric, short }] : [];
  });
}

/**
 * Линия «по выборке» на диаграмме статистики: медиана для статистики Median, иначе среднее значений выбранной статистики
 * по странам, у которых она есть. summary — результат summarizeAcross для этого показателя; нет значения — null.
 */
export function sampleLine(key, summary) {
  const median = key === "median";
  const value = summary?.[median ? "median" : "mean"] ?? null;
  return isNumber(value) ? { label: median ? "Sample median" : "Sample mean", value } : null;
}

/** Колонки, скрытые на странице по умолчанию (открываются кнопкой «+»); в CSV и Excel они есть всегда. */
export const EXTRA_KEYS = ["n", "firstYear", "firstValue", "lastYear", "lastValue"];

/** Какие показатели таблицы нужны для данного показателя (порядковая шкала — меньше; сумма — только для единиц потока, сейчас таких нет). */
export function metricsFor(item, units = ADDITIVE_UNITS) {
  const ordinal = isOrdinal(item);
  return STAT_METRICS.filter((m) => (ordinal ? m.ordinal : true) && (!m.additive || isAdditive(item, units)));
}

/** Параметры periodStats для показателя из метаданных и значений (values: страна → год → значение). */
export function statOptions(item, values, units = ADDITIVE_UNITS) {
  return { ordinal: isOrdinal(item), percentOk: transformStatus(item, values).ok, additive: isAdditive(item, units) };
}

/** Единица показателя таблицы. */
export function metricUnit(metric, unit) {
  if (metric.kind === "count") return "years";
  if (metric.kind === "year") return "";
  if (metric.kind === "percent") return "%";
  if (metric.kind === "cagr") return "% per year";
  if (metric.kind === "rate") return `${unit} per year`;
  return unit;
}

/** Заголовок колонки: название и единица в скобках. */
export function metricHeader(metric, unit) {
  const u = metricUnit(metric, unit);
  const name = metric.full ?? metric.label;
  return u ? `${name} (${u})` : name;
}

/** Знак у наклона и изменения: «+0.12», «-0.05». */
export function formatSigned(value) {
  return value > 0 ? `+${formatStat(value)}` : formatStat(value);
}

/** Ячейка таблицы: нет значения — «—», не ноль. Min и Max — со своим годом. */
export function formatMetric(metric, stats) {
  const value = stats[metric.key];
  if (value === null || value === undefined) return "—";
  if (metric.yearKey) return `${formatCoordinate(value)} (${stats[metric.yearKey]})`;
  if (metric.kind === "count" || metric.kind === "year") return String(value);
  if (metric.kind === "value") return formatCoordinate(value);
  return metric.key === "trend" || metric.key === "avgChange" ? formatSigned(value) : formatStat(value);
}

/** Строки сводки по странам: какая статистика и как подписана. */
export const SUMMARY_ROWS = [
  ["mean", "Mean across countries"], ["median", "Median across countries"], ["min", "Min across countries"],
  ["max", "Max across countries"], ["sd", "SD across countries (sample)"],
];

/**
 * Сводка значений показателя таблицы между странами: среднее, медиана, min, max, SD (выборочное, n − 1).
 * Берутся только страны, у которых показатель есть; годы не сводятся (null). Работает для любого числа стран.
 */
export function summarizeAcross(statRows, metrics) {
  return Object.fromEntries(metrics.map((metric) => {
    if (metric.kind === "year") return [metric.key, null];
    const values = statRows.map((stats) => stats[metric.key]).filter(isNumber);
    return [metric.key, describe(values)];
  }));
}

/** Число из сводки: нет страны с показателем (или одна для SD) — «—». */
export function formatSummary(metric, summary, row) {
  const value = summary?.[row] ?? null;
  if (value === null) return "—";
  if (metric.kind === "count") return formatStat(value);
  if (metric.kind === "value") return formatCoordinate(value);
  return metric.key === "trend" || metric.key === "avgChange" ? formatSigned(value) : formatStat(value);
}

/**
 * Таблица статистики для листа Excel и CSV: числа — числами, пусто — null. Min и Max разворачиваются в значение и год.
 * countries — [{iso3, name}], statRows — periodStats каждой страны в том же порядке.
 */
export function summaryTitle(count, from, to) {
  return `Summary across the selected countries (${count} ${count === 1 ? "country" : "countries"}, ${from}–${to})`;
}

export function statsSheetTable(item, countries, statRows, metrics, from, to, summary = null, count = countries.length) {
  const head = ["Country", "ISO3", ...metrics.flatMap((m) => {
    const header = metricHeader(m, item.unit);
    return m.yearKey ? [header.replace(" (year)", ""), `${(m.full ?? m.label).replace(" (year)", "")}, year`] : [header];
  })];
  const rows = countries.map((country, i) => [country.name, country.iso3, ...metrics.flatMap((m) => {
    const stats = statRows[i];
    return m.yearKey ? [stats[m.key], stats[m.yearKey]] : [stats[m.key]];
  })]);
  // Сводка по странам — отдельный блок под таблицей, с тем же названием, что и на странице; у столбцов-лет и у год-колонки Min / Max пусто.
  const total = summary ? [[], [summaryTitle(count, from, to)], head, ...SUMMARY_ROWS.map(([row, label]) => [label, "", ...metrics.flatMap((m) => {
    const value = summary[m.key]?.[row] ?? null;
    return m.yearKey ? [value, null] : [value];
  })])] : [];
  // Вторая строка заголовка — период (в названия показателей он не входит).
  const period = `${from}–${to}`;
  const head2 = ["Period", "", ...metrics.flatMap((m) => (m.yearKey ? [period, period] : [period]))];
  return { head, head2, rows: [...rows, ...total], period };
}

/** Подпись оси значений на диаграмме: название без пояснения в скобках, единица и период. */
export function chartTitle(metric, unit, from, to) {
  const name = metric.label.replace(/ \([^)]*\)$/, "");
  const u = metricUnit(metric, unit);
  return `${name}${u ? ` (${u})` : ""}, ${from}–${to}`;
}

/**
 * Порядок строк статистики: desc / asc — по значению показателя (страны без значения в конце), name — по названию.
 * rows — [{name, stats}]; возвращается новый список.
 */
export function sortStatRows(rows, key, sort) {
  const byName = (a, b) => a.name.localeCompare(b.name, "en");
  if (sort === "name") return [...rows].sort(byName);
  if (sort === "namedesc") return [...rows].sort((a, b) => byName(b, a));
  const sign = sort === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const [x, y] = [a.stats[key], b.stats[key]];
    if (!isNumber(x) || !isNumber(y)) return isNumber(x) ? -1 : isNumber(y) ? 1 : byName(a, b);
    return x === y ? byName(a, b) : sign * (x - y);
  });
}

// ---------- «Сравнение»: одна статистика за период для нескольких показателей ----------

/** Переключатель статистики в «Сравнении»: ключ periodStats и подпись. Условия расчёта те же, что в Statistics; нет значения — прочерк. */
export const COMPARE_STATS = [
  ["mean", "Mean"], ["median", "Median"], ["sd", "SD"], ["min", "Min"], ["max", "Max"], ["firstValue", "First"], ["lastValue", "Last"],
  ["change", "Change"], ["changePct", "Change, %"], ["avgChange", "Average change per year"], ["cagr", "CAGR"], ["trend", "Trend slope"],
];
export const DEFAULT_COMPARE_STAT = "mean";

/** Описание статистики по ключу (подпись и вид из STAT_METRICS, чтобы единицы считались так же, как в Statistics). */
export function compareStat(key) {
  const [, label] = COMPARE_STATS.find(([k]) => k === key) ?? COMPARE_STATS[0];
  return { ...STAT_METRICS.find((m) => m.key === key), label };
}

/**
 * Статистика за период для каждого показателя и страны: [[{name, value, years}]] — по показателю, внутри в одном порядке стран.
 * Порядок задаёт первый показатель (desc / asc по значению, страны без значения в конце; name — по названию).
 * value — null, если статистику посчитать нельзя (условия те же, что в Statistics); пропуск не нуль.
 * years — число лет с данными в периоде.
 */
export function alignedStatRows(valuesList, items, countries, years, key, sort) {
  const all = valuesList.map((values, i) => countries.map((country) => {
    const stats = periodStats(values[country.iso3], years, statOptions(items[i], values));
    return { name: country.name, value: isNumber(stats[key]) ? stats[key] : null, years: stats.n };
  }));
  const order = sortStatRows(all[0].map((row) => ({ name: row.name, stats: { [key]: row.value } })), key, sort).map((row) => row.name);
  return all.map((rows) => order.map((name) => rows.find((row) => row.name === name)));
}

/** CSV «Сравнения» со статистикой: строка на страну и показатель. */
export function compareStatsCsv(items, panels, countries, from, to, metric) {
  const columns = ["country_code", "country", "period", "indicator_code", "indicator", "statistic", "value", "unit", "source", "license", "years_used"];
  const byName = new Map(countries.map((country) => [country.name, country]));
  const rows = items.flatMap((item, i) => panels[i].map((row) => ({
    country_code: byName.get(row.name).iso3, country: row.name, period: `${from}–${to}`, indicator_code: item.code, indicator: item.name,
    statistic: metric.label, value: row.value, unit: metricUnit(metric, item.unit), source: item.source, license: item.license,
    years_used: `${row.years}/${to - from + 1}`,
  })));
  return { rows, columns };
}

/** Лист Excel «Сравнения» со статистикой: строка на страну; у показателя значение и число лет с данными. */
export function compareStatsSheetTable(items, panels, metric, from, to) {
  const head = ["Country"];
  const head2 = ["Period"];
  items.forEach((item) => {
    head.push(`${item.name} (${metricUnit(metric, item.unit) || "year"})`, `Years used, ${item.code}`);
    head2.push(`${metric.label} ${from}–${to}`, `number of years with data (of ${to - from + 1})`);
  });
  const rows = panels[0].map((row, r) => [row.name, ...panels.flatMap((panel) => [panel[r].value, panel[r].years])]);
  return { head, head2, rows };
}

/** CSV статистики за период: строка на страну; Min и Max со своим годом. */
export function statsCsv(item, countries, statRows, metrics, from, to, summary = null, count = countries.length) {
  const keys = metrics.flatMap((m) => (m.yearKey ? [m.key, m.yearKey] : [m.key]));
  const columns = ["country_code", "country", "indicator_code", "period_start", "period_end", "unit", ...keys];
  const rows = countries.map((country, i) => ({
    country_code: country.iso3, country: country.name, indicator_code: item.code, period_start: from, period_end: to, unit: item.unit,
    ...Object.fromEntries(keys.map((key) => [key, statRows[i][key]])),
  }));
  // Сводка по странам: строки с тем же названием, что и на странице; годы и год у Min / Max не сводятся (пусто).
  if (summary) {
    const title = summaryTitle(count, from, to);
    for (const [row, label] of SUMMARY_ROWS) {
      rows.push({
        country_code: "", country: `${title}: ${label}`, indicator_code: item.code, period_start: from, period_end: to, unit: item.unit,
        ...Object.fromEntries(keys.map((key) => [key, metrics.find((m) => m.key === key)?.kind === "year" ? null : summary[key]?.[row] ?? null])),
      });
    }
  }
  return { rows, columns };
}

/** Пояснения под таблицей статистики: что и как посчитано, чего нет и почему. */
export function statsNotes({ ordinal = false, percentOk = true, additive = false, from, to, transformed = false }) {
  const notes = [
    `Statistics cover ${from}–${to} and use only the years with data in each country; gaps are not filled and are not zero. ` +
    "The first and last year are taken for each country separately. A dash means the value cannot be calculated.",
  ];
  if (transformed) notes.push("Statistics always use the original values, not the transformed ones.");
  if (ordinal) {
    notes.push("Ordinal scale: only the number of years, the values at both ends, the median, the minimum and the maximum are shown. " +
      "Means, differences and trends are not calculated for a scale whose steps are not equal quantities.");
    return notes;
  }
  notes.push("Absolute change = last value − first value. Average change per year = absolute change ÷ the years between the first and last year with data " +
    "(not the number of observations). SD is the sample standard deviation (n − 1) and needs at least 2 years.");
  notes.push(percentOk
    ? "Change, % = (last ÷ first − 1) × 100, only if the first value is above zero. " +
      "CAGR = ((last ÷ first)^(1 ÷ years between) − 1) × 100, only if both values are above zero."
    : "Change, % and CAGR are not calculated: this indicator has negative values.");
  notes.push(`Trend slope is the slope of a linear trend (least squares) over the years with data, in the unit of the indicator per year; at least ${MIN_TREND_POINTS} years are needed. No significance test is applied.`);
  // Сумма включается только для потоков (список ADDITIVE_UNITS пуст), на сайте этой строки нет.
  if (additive) notes.push("Sum over years adds the values of the years with data; a missing year adds nothing, so countries with different numbers of years are not directly comparable.");
  notes.push("The second table summarizes the countries shown (those with data): mean, median, minimum, maximum and sample SD of each column.");
  return notes;
}

// ---------- «Сравнение»: статистика по выбранным странам для каждого показателя ----------

/** Столбцы блока «Statistics for the selected countries»: число стран со значением, среднее, медиана, SD (выборочное), min, max. */
export const ACROSS_COLUMNS = [["n", "Countries with data (n)"], ["mean", "Mean"], ["median", "Median"], ["sd", "SD"], ["min", "Min"], ["max", "Max"]];

export const acrossTitle = (when) => `Statistics across the selected countries: ${when}`;

/** Строки блока: по показателю — describe значений стран (panels[i] — [{name, value}]); нет значения — null. unitOf даёт единицу показателя. */
export function acrossStats(items, panels, unitOf) {
  return items.map((item, i) => ({ item, unit: unitOf(item), stats: describe(panels[i].map((row) => row.value).filter(isNumber)) }));
}

/** Число из блока: нет значения (нет стран, для SD меньше двух) — «—». */
export function formatAcross(key, value) {
  if (value === null || value === undefined) return "—";
  return key === "n" ? String(value) : formatCoordinate(value);
}

/** Блок для CSV и Excel: заголовок, шапка и строки (числа — числами). */
export function acrossBlock(rows, when) {
  return {
    title: acrossTitle(when),
    head: ["Indicator", "Unit", ...ACROSS_COLUMNS.map(([, label]) => label)],
    rows: rows.map(({ item, unit, stats }) => [item.name, unit, ...ACROSS_COLUMNS.map(([key]) => stats[key])]),
  };
}

/** Лист Excel: таблица значений и под ней отдельный блок с тем же названием, что и на странице. */
export function withAcross(table, block) {
  return { ...table, rows: [...table.rows, [], [block.title], block.head, ...block.rows] };
}

/** Строки CSV для блока: по строке на показатель и статистику; название блока — в поле country, как у сводки в Statistics. */
export function acrossCsvRows(rows, when) {
  const title = acrossTitle(when);
  return rows.flatMap(({ item, unit, stats }) => ACROSS_COLUMNS.map(([key, label]) => ({
    country_code: "", country: `${title}: ${label}`, year: when, indicator_code: item.code, indicator: item.name,
    value: stats[key], transform: "", value_transformed: null, unit: key === "n" ? "countries" : unit, source: item.source, license: item.license, years_used: "",
  })));
}
