// Чистые функции без обращения к странице: их проверяют тесты.

/** Список лет от from до to включительно. */
export function yearRange(from, to) {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** Значения страны по годам. Нет года — null (разрыв на графике), ноль остаётся нулём. */
export function seriesData(byYear, years) {
  return years.map((year) => byYear?.[year] ?? null);
}

/** Показатели, подходящие под запрос, сгруппированные по блокам. */
export function groupIndicators(indicators, query) {
  const q = query.trim().toLowerCase();
  const groups = new Map();
  for (const item of indicators) {
    if (!`${item.name} ${item.code} ${item.block}`.toLowerCase().includes(q)) continue;
    if (!groups.has(item.block)) groups.set(item.block, []);
    groups.get(item.block).push(item);
  }
  return groups;
}

/** Заполненность и годы показателя одной строкой. */
export function availability(item) {
  const [from, to] = item.coverage_period;
  return `Data years: ${item.year_min}–${item.year_max}. ` +
    `Coverage ${from}–${to}: ${Math.round(item.coverage * 100)}% of country-years, ` +
    `${item.countries} countries with data.`;
}

/**
 * Настройки из адреса страницы. Всё неверное отбрасывается:
 * mode — "time", "compare" или "relation"; indicators (не больше 4; в «связи» это [x, y] из параметров x и y), from, to, year, sort, view, start, end — null, если значения нет; countries — null, если нужен набор по умолчанию,
 * и пустой список, если пользователь сам убрал все страны.
 */
export function readState(search, indicatorCodes, countryCodes, relationCodes = indicatorCodes) {
  const params = new URLSearchParams(search);
  const mode = ["compare", "relation"].includes(params.get("mode")) ? params.get("mode") : "time";
  // В «связи» показатели берутся из x и y, допустимы только пригодные для связи, и они разные.
  const codes = mode === "relation"
    ? [params.get("x"), params.get("y")].filter((c) => relationCodes.includes(c))
    : (params.get("indicator") ?? "").split(",").filter((c) => indicatorCodes.includes(c));
  const picked = [...new Set(codes)].slice(0, MAX_INDICATORS);
  const year = (name) => (/^\d{4}$/.test(params.get(name) ?? "") ? Number(params.get(name)) : null);
  const raw = params.get("countries");
  const valid = [...new Set((raw ?? "").split(",").filter((c) => countryCodes.includes(c)))];
  const sort = params.get("sort");
  const view = params.get("view");
  // Преобразования есть только в «динамике»; в других режимах эти параметры игнорируются.
  const time = mode === "time";
  // Способ усреднения есть только в «связи» за период; строгий (по умолчанию) в состояние не пишется.
  const own = mode === "relation" && view === "average" && params.get("avg") === "own";
  const transform = time && ["index", "change"].includes(params.get("transform")) ? params.get("transform") : "none";
  return {
    mode,
    indicators: picked.length ? picked : null,
    countries: raw === null || (raw !== "" && !valid.length) ? null : valid,
    from: year("from"),
    to: year("to"),
    year: year("year"),
    sort: SORTS.includes(sort) ? sort : null,
    view: ["single", "average"].includes(view) ? view : null,
    start: year("start"),
    end: year("end"),
    transform,
    base: transform === "index" ? year("base") : null,
    // Логарифмическая шкала с «Annual change» невозможна (там бывают отрицательные значения).
    scale: time && transform !== "change" && params.get("scale") === "log" ? "log" : "linear",
    ...(own && { avg: "own" }),
  };
}

/** Строка адреса. year, view, start, end пишутся, только если не null: их выбрал пользователь. */
export function writeState({
  mode, indicators, countries, from, to, year, sort, view, start, end, transform = "none", base = null, scale = "linear", avg = "common",
}) {
  const baseYear = base;
  const list = `countries=${countries.join(",")}`;
  const chosen = Object.entries({ view, year, start, end })
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([key, v]) => `&${key}=${v}`)
    .join("");
  if (mode === "relation") {
    const [x, y] = indicators.map(encodeURIComponent);
    const own = view === "average" && avg === "own" ? "&avg=own" : "";
    return `?mode=relation&x=${x}&y=${y}&${list}${chosen}${own}`;
  }
  const head = `?mode=${mode}&indicator=${indicators.map(encodeURIComponent).join(",")}&${list}`;
  if (mode === "compare") return `${head}&sort=${sort}${chosen}`;
  // «Динамика»: преобразование, базовый год и шкала — только если выбраны (none и linear не пишутся).
  const shape = (transform !== "none" ? `&transform=${transform}` : "") +
    (transform === "index" && baseYear !== null ? `&base=${baseYear}` : "") +
    (scale === "log" && transform !== "change" ? "&scale=log" : "");
  return `${head}&from=${from}&to=${to}${shape}`;
}

const SORTS = ["desc", "asc", "name"];
export const MAX_INDICATORS = 4;

/** Самый поздний год, где стран с данными не меньше 80% от самого полного года. */
export function defaultYear(values) {
  const years = fullYears(values);
  return years.length ? Math.max(...years) : null;
}

/** Самый поздний год, который проходит этот порог у каждого показателя; нет такого — null. */
export function commonYear(valuesList) {
  const [first, ...rest] = valuesList.map(fullYears);
  const common = first.filter((year) => rest.every((years) => years.includes(year)));
  return common.length ? Math.max(...common) : null;
}

function fullYears(values) {
  const counts = new Map();
  for (const byYear of Object.values(values)) {
    for (const year of Object.keys(byYear)) counts.set(Number(year), (counts.get(Number(year)) ?? 0) + 1);
  }
  const best = Math.max(0, ...counts.values());
  return [...counts].filter(([, n]) => n >= best * 0.8).map(([year]) => year);
}

/**
 * Строки для панелей нескольких показателей. Порядок стран задаёт первый показатель,
 * страны без значения по нему идут в конце по названию. Строка без данных остаётся с value: null.
 * Один год — это период из одного года.
 */
export function alignedRows(valuesList, countries, from, to, sort) {
  const first = averageRows(valuesList[0], countries, from, to, sort).rows.map((r) => r.name);
  const rank = (name) => (sort === "name" || !first.includes(name) ? first.length : first.indexOf(name));
  const ordered = [...countries].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, "en"));
  const period = yearRange(from, to);
  return valuesList.map((values) => {
    const found = new Map(averageRows(values, countries, from, to, "name").rows.map((r) => [r.name, r]));
    return ordered.map(({ iso3, name }) => found.get(name)
      ?? { name, value: null, years: seriesData(values[iso3], period).filter((v) => v !== null).length });
  });
}

/** Строки сравнения за год и названия стран без данных. Ноль — это данные. */
export function comparisonRows(values, countries, year, sort) {
  const rows = [];
  const empty = [];
  for (const { iso3, name } of countries) {
    const value = values[iso3]?.[year] ?? null;
    if (value === null) empty.push(name);
    else rows.push({ name, value });
  }
  return { rows: sortRows(rows, sort), empty };
}

function sortRows(rows, sort) {
  const byName = (a, b) => a.name.localeCompare(b.name, "en");
  const order = {
    desc: (a, b) => b.value - a.value || byName(a, b),
    asc: (a, b) => a.value - b.value || byName(a, b),
    name: byName,
  };
  return rows.sort(order[sort]);
}

/** Шесть лет, заканчивающихся годом по умолчанию, но не раньше начала ряда. */
export function defaultPeriod(year, min) {
  return [Math.max(year - 5, min), year];
}

/**
 * Среднее по имеющимся годам периода. Страна участвует, если данные есть не менее чем за половину лет;
 * остальные перечисляются с числом лет. Пропуски не заполняются.
 */
export function averageRows(values, countries, from, to, sort) {
  const period = yearRange(from, to);
  const rows = [];
  const empty = [];
  for (const { iso3, name } of countries) {
    const present = seriesData(values[iso3], period).filter((v) => v !== null);
    if (present.length * 2 < period.length) empty.push(`${name} (${present.length}/${period.length})`);
    else rows.push({ name, value: present.reduce((sum, v) => sum + v, 0) / present.length, years: present.length });
  }
  return { rows: sortRows(rows, sort), empty };
}

/** Годы в пределах ряда и по порядку. */
export function fitYears(from, to, min, max) {
  const clamp = (y) => Math.min(Math.max(y, min), max);
  return [clamp(from), clamp(to)].sort((a, b) => a - b);
}

// Запас знаков нужен, чтобы соседние деления (11,2 и 11,4) не округлялись в одно и то же.
const axisFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 6 });

/** Подпись деления вертикальной оси: коротко (45K, 83.2M), но без потери различий. */
export function axisLabel(value) {
  return axisFormat.format(value);
}

const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const tiny = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });

/** Подпись значения. Маленькое ненулевое не должно выглядеть как ноль. */
export function formatValue(value) {
  const size = Math.abs(value);
  if (size >= 1e6) return compact.format(value);
  return (size > 0 && size < 0.01 ? tiny : plain).format(value);
}

// ---------- Режим «связь»: точки-страны, корреляция и регрессия ----------

/** Меньше стольких стран — линия и коэффициенты скрыты. */
export const MIN_COUNTRIES = 30;
/** Для среднего за период нужно столько лет, где есть и X, и Y. */
export const MIN_YEARS = 5;
/** Для среднего «по своим годам» столько лет нужно каждому показателю отдельно. */
export const MIN_OWN_YEARS = 3;

/** Порядковая шкала (Level, Coord, gov_party): для неё корреляция и регрессия отключены. Берётся из метаданных. */
export function isOrdinal(item) {
  return item.type === "ordinal";
}

/** Коды показателей, которые можно ставить на оси. */
export function relationCodes(indicators) {
  return indicators.filter((item) => !isOrdinal(item)).map((item) => item.code);
}

/**
 * Пара осей [X, Y]: берём подходящие коды по порядку, недостающее добираем из запасных
 * и из любых допустимых. Один показатель дважды не бывает.
 */
export function relationPair(codes, allowed, fallback) {
  const pool = [...codes, ...fallback, ...allowed].filter((code) => allowed.includes(code));
  return [...new Set(pool)].slice(0, 2);
}

const has = (v) => v !== undefined && v !== null;

/** Сколько стран имеют оба значения в каждом году: Map год → число. Ноль — это значение. */
export function jointCounts(valuesX, valuesY, countries) {
  const counts = new Map();
  for (const { iso3 } of countries) {
    for (const [year, x] of Object.entries(valuesX[iso3] ?? {})) {
      if (has(x) && has(valuesY[iso3]?.[year])) counts.set(Number(year), (counts.get(Number(year)) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Год по умолчанию: самый поздний, где у обоих показателей вместе не меньше 30 стран;
 * если такого нет — год с наибольшим числом стран (при равенстве поздний). Нет данных — year: null.
 */
export function defaultRelationYear(valuesX, valuesY, countries) {
  const counts = [...jointCounts(valuesX, valuesY, countries)].sort((a, b) => b[0] - a[0]);
  if (!counts.length) return { year: null, n: 0, enough: false };
  const [year, n] = counts.find(([, count]) => count >= MIN_COUNTRIES)
    ?? counts.reduce((best, item) => (item[1] > best[1] ? item : best));
  return { year, n, enough: n >= MIN_COUNTRIES };
}

/** Наблюдения за один год. points — страны с обоими значениями, missing — названия остальных. */
export function singleObservations(valuesX, valuesY, countries, year) {
  const points = [];
  const missing = [];
  for (const { iso3, name } of countries) {
    const x = valuesX[iso3]?.[year];
    const y = valuesY[iso3]?.[year];
    if (has(x) && has(y)) points.push({ iso3, name, x, y, years: 1 });
    else missing.push(name);
  }
  return { points, missing };
}

/**
 * Наблюдения за период: среднее X и среднее Y по одним и тем же годам, где есть оба значения.
 * Нужно не меньше MIN_YEARS таких лет; остальные страны уходят в missing с числом общих лет.
 */
export function averageObservations(valuesX, valuesY, countries, start, end) {
  const points = [];
  const missing = [];
  for (const { iso3, name } of countries) {
    const common = yearRange(start, end).filter((y) => has(valuesX[iso3]?.[y]) && has(valuesY[iso3]?.[y]));
    if (common.length < MIN_YEARS) {
      missing.push(common.length ? `${name} (${common.length} common years)` : name);
      continue;
    }
    const mean = (values) => common.reduce((sum, y) => sum + values[iso3][y], 0) / common.length;
    points.push({ iso3, name, x: mean(valuesX), y: mean(valuesY), years: common.length });
  }
  return { points, missing };
}

/**
 * Наблюдения за период, «каждый показатель по своим годам»: X и Y усредняются каждый по тем годам периода,
 * где есть он сам. Обоим нужно не меньше MIN_OWN_YEARS лет; остальные страны уходят в missing.
 */
export function averageOwnObservations(valuesX, valuesY, countries, start, end) {
  const points = [];
  const missing = [];
  const period = yearRange(start, end);
  for (const { iso3, name } of countries) {
    const yearsX = period.filter((y) => has(valuesX[iso3]?.[y]));
    const yearsY = period.filter((y) => has(valuesY[iso3]?.[y]));
    if (yearsX.length < MIN_OWN_YEARS || yearsY.length < MIN_OWN_YEARS) {
      missing.push(yearsX.length || yearsY.length ? `${name} (X: ${yearsX.length}, Y: ${yearsY.length} years)` : name);
      continue;
    }
    const over = (values, years) => mean(years.map((y) => values[iso3][y]));
    points.push({ iso3, name, x: over(valuesX, yearsX), y: over(valuesY, yearsY), yearsX, yearsY });
  }
  return { points, missing };
}

/** Список лет по порядку коротко: «2003–2005, 2007». */
export function formatYears(years) {
  const runs = [];
  for (const year of years) {
    if (runs.length && year === runs.at(-1)[1] + 1) runs.at(-1)[1] = year;
    else runs.push([year, year]);
  }
  return runs.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(", ");
}

/**
 * Допуск, с которым значения при ранжировании считаются равными (относительный; около нуля — абсолютный,
 * в 1000 раз меньше). Средние одинаковых по сути чисел расходятся в 16–17-м знаке: 0.1 + 0.2 не равно 0.3,
 * а среднее постоянного ряда зависит от числа лет. Без допуска равные страны получали бы разные ранги
 * в корреляции Спирмена. 1e-12 заметно больше такого шума и намного меньше различий в самих данных.
 */
export const TIE_TOLERANCE = 1e-12;

const tied = (a, b) =>
  Math.abs(a - b) <= Math.max(TIE_TOLERANCE * Math.max(Math.abs(a), Math.abs(b)), TIE_TOLERANCE / 1000);

/** Ранги по возрастанию, начиная с 1; при совпадениях (с допуском TIE_TOLERANCE) — средний ранг. */
export function ranks(values) {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const result = new Array(values.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    // Сравнение с первым в группе, а не с соседом: цепочка близких значений не склеивается.
    while (j + 1 < order.length && tied(order[j + 1].value, order[i].value)) j++;
    for (let k = i; k <= j; k++) result[order[k].index] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return result;
}

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

// Суммы отклонений от средних; из них считаются и корреляция, и наклон.
function moments(xs, ys) {
  const mx = mean(xs);
  const my = mean(ys);
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  xs.forEach((x, i) => {
    sxx += (x - mx) ** 2;
    syy += (ys[i] - my) ** 2;
    sxy += (x - mx) * (ys[i] - my);
  });
  return { mx, my, sxx, syy, sxy };
}

/** Корреляция Пирсона. Меньше двух точек или нет разброса — null. */
export function pearson(xs, ys) {
  if (xs.length < 2) return null;
  const { sxx, syy, sxy } = moments(xs, ys);
  return sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy);
}

/** Корреляция Спирмена: Пирсон по рангам со средним рангом при совпадениях. */
export function spearman(xs, ys) {
  return pearson(ranks(xs), ranks(ys));
}

/** Простая линейная регрессия y = intercept + slope · x. Нет разброса по X — null. */
export function regression(xs, ys) {
  if (xs.length < 2) return null;
  const { mx, my, sxx, sxy } = moments(xs, ys);
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

/**
 * Коэффициенты по точкам. До 30 стран (MIN_COUNTRIES) stats: null — их не показывают.
 * Если у X или Y нет разброса, отдельный коэффициент равен null.
 */
export function relationStats(points) {
  const n = points.length;
  if (n < MIN_COUNTRIES) return { n, enough: false, stats: null };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const r = pearson(xs, ys);
  const line = regression(xs, ys);
  return {
    n,
    enough: true,
    stats: { r, rho: spearman(xs, ys), r2: r === null ? null : r * r, slope: line?.slope ?? null, intercept: line?.intercept ?? null },
  };
}

const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const statNumber = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4 });

/** Значение на оси или в подсказке: от 1000 без дробной части, иначе как в других режимах. */
export function formatCoordinate(value) {
  return Math.abs(value) >= 1000 ? wholeNumber.format(value) : formatValue(value);
}

/** Коэффициент: 4 значащие цифры; нет значения — «n/a», не ноль. */
export function formatStat(value) {
  return value === null ? "n/a" : statNumber.format(value);
}

// ---------- Таблица со статистикой ----------

/**
 * n, среднее, медиана, выборочное SD (делитель n − 1), min, max. В расчёт идут только числа:
 * null и undefined пропускаются, ноль — значение. Нет значений — всё null; SD при n < 2 — null.
 */
export function describe(values) {
  const used = values.filter((v) => typeof v === "number" && !Number.isNaN(v));
  const n = used.length;
  if (!n) return { n, mean: null, median: null, sd: null, min: null, max: null };
  const sorted = [...used].sort((a, b) => a - b);
  const mid = n >> 1;
  const avg = mean(used);
  return {
    n,
    mean: avg,
    median: n % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    sd: n < 2 ? null : Math.sqrt(used.reduce((sum, v) => sum + (v - avg) ** 2, 0) / (n - 1)),
    min: sorted[0],
    max: sorted[n - 1],
  };
}

/** Статистики показателя: у порядковой шкалы (type = "ordinal") среднее и SD отключены. */
export function statsFor(values, ordinal = false) {
  const stats = describe(values);
  return ordinal ? { ...stats, mean: null, sd: null } : stats;
}

/** Какие колонки статистики показывать. */
export function statColumns(ordinal = false) {
  return ordinal ? ["n", "median", "min", "max"] : ["n", "mean", "median", "sd", "min", "max"];
}

const STAT_NAMES = { n: "n", mean: "Mean", median: "Median", sd: "SD", min: "Min", max: "Max" };

/** Название статистики без единицы (для таблицы, где единица стоит в подписи строки). */
export function statName(key) {
  return STAT_NAMES[key];
}

/** Заголовок колонки; у всего, кроме n, в скобках единица измерения. */
export function statHeader(key, unit) {
  return key === "n" ? "n" : `${STAT_NAMES[key]} (${unit})`;
}

/** Ячейка статистики: n — целое, нет значения — «–», крупные числа без дробной части. */
export function statCell(key, stats) {
  const value = stats[key];
  if (value === null) return "–";
  return key === "n" ? String(value) : formatCoordinate(value);
}

// ---------- Экспорт CSV ----------

export const CSV_COLUMNS = [
  "country_code", "country", "year", "indicator_code", "indicator", "value", "transform", "value_transformed",
  "unit", "source", "license", "years_used",
];

/** Поле CSV: пусто для null, кавычки только если есть запятая, кавычка или перевод строки. */
export function csvField(value) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Текст файла: BOM (чтобы Excel узнал UTF-8), заголовок, строки, CRLF. */
export function toCsv(rows, columns = CSV_COLUMNS) {
  const lines = [columns.join(","), ...rows.map((row) => columns.map((c) => csvField(row[c])).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

function csvRow(item, country, year, value, yearsUsed = "", transform = "none", transformed = null) {
  return {
    country_code: country.iso3, country: country.name, year,
    indicator_code: item.code, indicator: item.name,
    value, transform, value_transformed: transformed, unit: item.unit, source: item.source, license: item.license, years_used: yearsUsed,
  };
}

/**
 * «Динамика»: строка на страну и год. Нет значения — пустая ячейка. value — исходное значение;
 * при преобразовании добавляются transform и value_transformed (пусто, если посчитать нельзя).
 * Логарифмическая шкала данные не меняет и в файл не попадает.
 */
export function csvRowsTimeSeries(item, values, countries, years, transform = "none", base = null) {
  const label = transformCode(transform, base);
  return countries.flatMap((country) => {
    const { data } = transformedSeries(values[country.iso3], years, transform, base);
    return years.map((year, i) => csvRow(item, country, year, values[country.iso3]?.[year] ?? null, "", label,
      transform === "none" ? null : data[i]));
  });
}

/**
 * «Сравнение»: строка на страну и показатель — как в панелях. Для года years_used пусто;
 * для периода year = «2014–2019», years_used = «5/6». Значение среднего не округляется.
 */
export function csvRowsCompare(items, valuesList, countries, from, to, sort, average) {
  const panels = alignedRows(valuesList, countries, from, to, sort);
  const byName = new Map(countries.map((c) => [c.name, c]));
  const label = average ? `${from}–${to}` : from;
  return items.flatMap((item, i) => panels[i].map((row) =>
    csvRow(item, byName.get(row.name), label, row.value, average ? `${row.years}/${to - from + 1}` : "")));
}

/**
 * «Связь»: две строки на страну (X, затем Y), год или период общие. start/end — null для одного года.
 * avg "own": years_used — сами годы своего показателя, и добавляется поле averaging.
 */
export function csvRowsRelation(items, points, year, start = null, end = null, avg = "common") {
  const average = start !== null && end !== null;
  const label = average ? `${start}–${end}` : year;
  const own = average && avg === "own";
  return points.flatMap((p) => items.map((item, i) => {
    const used = own ? formatYears(i === 0 ? p.yearsX : p.yearsY) : average ? `${p.years}/${end - start + 1}` : "";
    const row = csvRow(item, p, label, i === 0 ? p.x : p.y, used);
    return own ? { ...row, averaging: "own_years" } : row;
  }));
}

// ---------- Преобразования значений («Динамика») ----------

export const TRANSFORMS = ["none", "index", "change"];

/** Есть ли в данных показателя отрицательные значения (values: страна → год → значение). */
export function hasNegative(values) {
  return Object.values(values).some((byYear) => Object.values(byYear).some((v) => typeof v === "number" && v < 0));
}

/**
 * Можно ли для показателя включать Index, Annual change и Log scale.
 * Нет — у порядковых шкал (type = "ordinal") и у показателей с отрицательными значениями. reason — для интерфейса.
 */
export function transformStatus(item, values) {
  if (isOrdinal(item)) {
    return { ok: false, reason: "Transformations are not available for ordinal scales (1–5): the distance between steps is not a real quantity." };
  }
  if (hasNegative(values)) {
    return { ok: false, reason: "Transformations are not available: this indicator has negative values, so ratios, percentage change and a log scale are not defined." };
  }
  return { ok: true, reason: "" };
}

/**
 * Можно ли в «Сравнении» показывать среднее за период. Нет, если среди выбранных показателей есть порядковая шкала
 * (type = "ordinal"): среднее по ступеням шкалы 1–5 не имеет смысла. reason — для интерфейса.
 */
export function averageStatus(items) {
  if (items.some(isOrdinal)) {
    return { ok: false, reason: "Period average is not available for ordinal scales (1–5): the distance between steps is not a real quantity. A single year is shown." };
  }
  return { ok: true, reason: "" };
}

/** Преобразование и шкала, которые действуют на самом деле: недоступное превращается в none / linear. */
export function effectiveSettings(transform, scale, status) {
  if (!status.ok) return { transform: "none", scale: "linear" };
  return { transform, scale: transform === "change" ? "linear" : scale };
}

/**
 * Базовый год по умолчанию: первый год из years, где значения есть у всех выбранных стран;
 * такого нет — год с наибольшим числом стран (при равенстве ранний). Нет данных вообще — null.
 */
export function defaultBaseYear(values, countries, years) {
  let best = null;
  let bestCount = 0;
  for (const year of years) {
    const count = countries.filter(({ iso3 }) => has(values[iso3]?.[year])).length;
    if (countries.length && count === countries.length) return year;
    if (count > bestCount) [best, bestCount] = [year, count];
  }
  return best;
}

/** Подпись в колонке transform в CSV. */
export function transformCode(transform, base) {
  return transform === "index" ? `index_base_${base}` : transform === "change" ? "annual_change_pct" : "none";
}

/** Подпись оси Y и единицы после преобразования; без преобразования — единица показателя. */
export function transformLabel(transform, base, unit) {
  if (transform === "index") return `Index (${base} = 100)`;
  if (transform === "change") return "Annual change, % (relative)";
  return unit;
}

/**
 * Ряд одной страны после преобразования: массив по years, null — нет значения (разрыв, не ноль).
 * index: значение / значение базового года × 100; нет базы или она ≤ 0 — excluded, ряд пустой.
 * change: (v_t / v_{t-1} − 1) × 100 только между соседними годами; нет предыдущего года или он ≤ 0 — null.
 */
export function transformedSeries(byYear, years, transform, base = null) {
  const get = (year) => byYear?.[year] ?? null;
  if (transform === "index") {
    const origin = get(base);
    if (origin === null) return { data: years.map(() => null), excluded: "no value in the base year" };
    if (origin <= 0) return { data: years.map(() => null), excluded: origin === 0 ? "base value is 0" : "base value is negative" };
    return { data: years.map((y) => (get(y) === null ? null : (get(y) / origin) * 100)), excluded: null };
  }
  if (transform === "change") {
    const data = years.map((y) => {
      const now = get(y);
      const before = get(y - 1);
      return now === null || before === null || before <= 0 ? null : (now / before - 1) * 100;
    });
    return { data, excluded: null };
  }
  return { data: years.map(get), excluded: null };
}

/** Логарифмическая шкала: значения ≤ 0 не показываются (null); возвращает ряд и число скрытых точек. */
export function hideNonPositive(data) {
  let hidden = 0;
  const shown = data.map((v) => {
    if (v !== null && v <= 0) {
      hidden++;
      return null;
    }
    return v;
  });
  return { data: shown, hidden };
}

// ---------- Сведения о показателе и страницы сайта ----------

export const NOT_STATED = "not stated";

/** Что показывать о показателе: только то, что есть в метаданных; чего нет — «not stated». */
export function indicatorFacts(item) {
  const mark = (flag) => (flag === false ? " [not verified]" : "");
  return {
    definition: item.definition || NOT_STATED,
    unit: (item.unit || NOT_STATED) + (item.unit_verified === false ? " [unit not verified]" : ""),
    source: item.source || NOT_STATED,
    version: item.source_version || NOT_STATED,
    license: (item.license || NOT_STATED) + mark(item.license_verified),
    url: item.source_url || "",
  };
}

/** Строки таблицы источников: одна на сочетание источник + версия + лицензия, в порядке метаданных. */
export function groupSources(indicators) {
  const groups = new Map();
  for (const item of indicators) {
    const { source, version, license, url } = indicatorFacts(item);
    const key = JSON.stringify([source, version, license]);
    if (!groups.has(key)) groups.set(key, { source, version, license, organizations: [], urls: [], indicators: [] });
    const group = groups.get(key);
    const organization = item.source_organization || NOT_STATED;
    if (!group.organizations.includes(organization)) group.organizations.push(organization);
    if (url && !group.urls.includes(url)) group.urls.push(url);
    group.indicators.push({ code: item.code, name: item.name, url });
  }
  return [...groups.values()];
}
