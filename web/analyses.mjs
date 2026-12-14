// Страница Analyses: тексты — в analyses.html, числа — из data/analyses.json (scripts/build_analyses.mjs).
import { element } from "./dom.mjs";
import { formatStat } from "./logic.mjs";

const COLUMNS = ["Years", "n", "Pearson r", "Spearman ρ", "R²", "Slope", "r without top 3", "ρ without top 3",
  "Most influential", "Explorer"];
const METHOD = { common: "common years", own: "own years" };

const years = (row) => (row.year ? `${row.year}, one year` : `${row.start}–${row.end}, ${METHOD[row.avg]}`);
const range = ([low, high]) => `${formatStat(low)} to ${formatStat(high)}`;

function table(pair, minCountries) {
  const box = element("table", "", "results");
  const head = element("tr");
  head.append(...COLUMNS.map((name) => element("th", name)));
  const thead = element("thead");
  thead.append(head);
  const body = element("tbody");
  body.append(...pair.rows.map((row) => {
    const { stats } = row;
    const cells = [years(row), String(row.n), ...(stats
      ? [formatStat(stats.r), formatStat(stats.rho), formatStat(stats.r2), formatStat(stats.slope),
        range(row.range.r), range(row.range.rho), row.influential.map((c) => c.name).join(", ")]
      : [`not shown: fewer than ${minCountries} countries`, "–", "–", "–", "–", "–", "–"])];
    const line = element("tr");
    line.append(...cells.map((text, i) => {
      const cell = element("td", text);
      // На узком экране строка таблицы становится карточкой, и подпись берётся отсюда.
      cell.dataset.label = COLUMNS[i];
      return cell;
    }));
    const link = element("a", "Open in Explorer");
    link.href = row.href;
    const cell = element("td");
    cell.append(link);
    line.append(cell);
    return line;
  }));
  box.append(thead, body);
  return box;
}

function fill(selector, text) {
  for (const node of document.querySelectorAll(selector)) node.textContent = text;
}

function show(data, indicators) {
  const items = new Map(indicators.map((item) => [item.code, item]));
  for (const node of document.querySelectorAll("[data-count]")) node.textContent = data.considered[node.dataset.count];
  fill("[data-min-countries]", data.minCountries);
  fill("[data-left-out]", `${data.leftOut.n[0]}–${data.leftOut.n[1]}`);

  for (const analysis of data.analyses) {
    const section = document.getElementById(analysis.id);
    const top = analysis.frequent.countries.slice(0, 3).map((c) => `${c.name} (${c.times})`).join(", ");
    section.querySelector(".frequent").textContent =
      `Most often among the three most influential countries here: ${top}. ` +
      `The number shows in how many of ${analysis.frequent.calculations} calculations.`;
    for (const pair of analysis.pairs) {
      const block = section.querySelector(`[data-pair="${pair.x}|${pair.y}"]`);
      const x = items.get(pair.x);
      const y = items.get(pair.y);
      const units = element("p", `X: ${pair.x} (${x.unit}). Y: ${pair.y} (${y.unit}). ` +
        "Slope is the change in Y per 1 unit of X.", "meta");
      const note = block.querySelector(".source-note");
      if (note) note.before(units, table(pair, data.minCountries));
      else block.append(units, table(pair, data.minCountries));
    }
  }

  const unstable = data.analyses.find((a) => a.id === "labour-inequality").pairs.filter((p) => p.y === "SL.UEM.TOTL.ZS");
  document.getElementById("unstable-summary").replaceChildren(...unstable.map((pair) => {
    const [first, second] = pair.rows.filter((r) => r.avg === "common");
    return element("li", `${items.get(pair.x).name}, common years: r = ${formatStat(first.stats.r)} in ${first.start}–${first.end} ` +
      `and ${formatStat(second.stats.r)} in ${second.start}–${second.end}.`);
  }));

  // Таблицы появились после загрузки: переход по якорю нужно повторить.
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}

async function load(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

Promise.all([load("data/analyses.json"), load("data/indicators.json")])
  .then(([data, indicators]) => show(data, indicators))
  .catch((error) => {
    document.getElementById("load-error").textContent = `Could not load data (${error.message}).`;
  });
