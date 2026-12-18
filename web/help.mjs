// Общее окошко «How to read this page»: по одному блоку на режим, всё в одном месте, чтобы тексты было легко править.
// Блок — список разделов {title, items}; items — короткие тезисы. Числа порогов берутся из кода, а не пишутся руками.
import { END_LABEL_MAX, MAX_BAR_COUNTRIES, MAX_BAR_INDICATORS, MIN_COUNTRIES, MIN_OWN_YEARS, MIN_YEARS } from "./logic.mjs";
import { MIN_TREND_POINTS } from "./stats.mjs";

const LIMITS = {
  title: "Limits",
  items: [
    "Missing values are never replaced by zeros or filled in: a gap is a gap, and a dash or an empty cell means no value.",
    "Correlation is not causation.",
    "Definitions, units and country coverage can differ between sources; check the indicator card (ⓘ next to the title) and the Sources page.",
    "Series can contain breaks, revisions or errors inherited from the original sources. More on the Methodology page.",
  ],
};

// Блок режима: sections — вкладка «This page» (что есть на странице, переключатели); views.chart и views.table — вкладка
// «This chart» или «This table»: что означает именно показанный сейчас график или таблица и как считается показанная величина.
export const HELP = {
  time: {
    title: "How to read this page: Time series",
    sections: [
      { title: "What you see", items: [
        "The title names the indicator; the line under it gives its unit. Below it you choose how to see the same selection: Table, Chart or Statistics.",
        "The countries are chosen in Settings; each country keeps its own colour. The legend under the chart lists every country: click a name to hide or show it.",
      ] },
      { title: "What the switches mean", items: [
        "Table / Chart / Statistics: the same selection shown as a table of values, as lines, or as statistics for a period.",
        "From / To: the first and last year shown.",
        "Transformation: None, Index (base year = 100), Change vs previous year in % or in the unit of the indicator.",
        "Log scale: draws the vertical axis on a logarithmic scale; the data do not change. Values that are zero or negative cannot be shown on it.",
        "Show on the chart: Value (the values themselves), Mean, Median and Trend. They are calculated from the same data and work independently of each other, so you can hide Value and keep only Mean, Median or Trend. A flag is greyed out only when it cannot be calculated; the reason is in its tooltip.",
        "Lines / Points / Lines + points: the shape of the values. Points is a scatter by year (markers only).",
      ] },
      LIMITS,
    ],
    views: {
      table: { tab: "This table", sections: [
        { title: "What you see", items: [
          "One row per year and one column per country; the values are the same as on the chart, after the chosen transformation. A dash means no value.",
        ] },
        { title: "How it is calculated", items: [
          "Nothing is calculated except the chosen transformation (see “This chart”). CSV and Excel contain the same table.",
        ] },
      ] },
      chart: { tab: "This chart", sections: [
        { title: "What you see", items: [
          "The horizontal axis is the year, the vertical axis is the value in the unit of the indicator (or of the transformation). Each line is one country; each dot is one year with data. A line is broken where a year has no value.",
          `The code at the end of a line is the country (ISO 3166-1 alpha-3). It is shown only while there are at most ${END_LABEL_MAX} countries on the chart; with more, use the legend and the tooltip on hover.`,
          "Mean and Median: one horizontal line per country (long dashes for the mean, dots for the median) in the colour of the country. Trend: a dashed straight line per country.",
        ] },
        { title: "How it is calculated", items: [
          "The values are the original values of the source; nothing is calculated unless you choose a transformation.",
          "Index: value ÷ value in the base year × 100, so the base year is 100 (needs a non-zero base value).",
          "Change vs previous year, %: (value ÷ previous year's value − 1) × 100, only between neighbouring years with values; it is a relative change, not percentage points.",
          "Change vs previous year (absolute): value − previous year's value, in the unit of the indicator. No change is calculated across a gap.",
          "Mean and median: of the values drawn on the chart for the selected years (after the transformation); both are also drawn on a log scale.",
          `Trend: a straight line fitted by least squares through the years with data, drawn between the first and last of them; it needs at least ${MIN_TREND_POINTS} years and is not drawn on a log scale. Its slope per year is in the tooltip. It describes the plotted values and is not a forecast; no significance test is applied.`,
        ] },
      ] },
    },
  },
  stats: {
    title: "How to read this page: Statistics",
    sections: [
      { title: "What you see", items: [
        "Statistics of the chosen indicator for the chosen period, one row (or bar) per country. They always use the original values, not transformed ones.",
        "A dash means the value cannot be calculated. It is not zero.",
      ] },
      { title: "What the switches mean", items: [
        "Table / Chart: the statistics as a table or as bars.",
        "Sort by and the second list (table): the column and the direction (Ascending or Descending). Countries without a value stay at the end.",
        "Show (chart): which statistic the bars show.",
        "+ / − in the table header, on the border between the country column and the added columns: shows or hides the columns Years with data, First year with data, Value in first year, Last year with data and Value in last year. They are hidden by default; the CSV and Excel files always contain them.",
        "From / To: the first and last year of the period.",
      ] },
      LIMITS,
    ],
    views: {
      table: { tab: "This table", sections: [
        { title: "What you see", items: [
          "First table: one row per country, one column per statistic for the period. Second table: a summary across the selected countries (mean, median, minimum, maximum and sample SD of each column) for the countries that have data.",
        ] },
        { title: "How it is calculated", items: [
          "Only the years with data in the period are used; gaps are not filled. The first and last year are taken for each country separately.",
          "Mean, median, min and max: over the years with data. SD: sample standard deviation (n − 1), needs at least 2 years.",
          "Absolute change = last value − first value. Change, % = (last ÷ first − 1) × 100, only if the first value is above zero.",
          "Average change per year = absolute change ÷ the number of years between the first and last year with data (not the number of observations).",
          "CAGR = ((last ÷ first)^(1 ÷ years between) − 1) × 100, only if both values are above zero.",
          `Trend slope (the unit is shown under the column name, “per year”): slope of a linear trend (least squares) over the years with data, in the unit of the indicator per year; at least ${MIN_TREND_POINTS} years are needed. No significance test is applied.`,
          "For an ordinal scale only counts, end values, median, min and max are shown.",
        ] },
      ] },
      chart: { tab: "This chart", sections: [
        { title: "What you see", items: [
          "One bar per country for the statistic chosen under “Show”, sorted from the largest to the smallest; the length of a bar is the value in the unit shown on the axis.",
          "The thin red dashed line is the mean of the shown statistic across the selected countries that have it (for the Median statistic, the median across them). Bars to its right are above that value, bars to its left are below it. The line has no label; the number is in the summary table under “This table”.",
        ] },
        { title: "How it is calculated", items: [
          "Each bar is the statistic of one country over the years with data in the period (formulas under “This table”). The line is calculated from the bars, not from the raw values.",
        ] },
      ] },
    },
  },
  compare: {
    title: "How to read this page: Compare countries",
    sections: [
      { title: "What you see", items: [
        "The chosen countries and indicators for one year or for a period. Above the result, on the right, three tabs choose how it is shown: Table, Chart or Statistics.",
        "Countries without data are listed, not drawn as zero. An indicator with no observation among the selected countries and period is left out of the charts and the limits, and the page says so.",
      ] },
      { title: "What the switches mean", items: [
        "View: Single year or Period average.",
        "Sort by (Table and Chart): Value or Name, and the direction (Ascending or Descending); the first indicator sets the country order.",
        "Statistic, Sort by and the direction list (Statistics): which statistic of the period is shown, and the column and direction of the sorting.",
        "Select all / Clear: select or remove every country in the list.",
      ] },
      LIMITS,
    ],
    views: {
      table: { tab: "This table", sections: [
        { title: "What you see", items: [
          "One row per country and one column per indicator, with no limit on countries or indicators; a dash means the value cannot be calculated. The values are the same as on the charts, for a single year or the period average.",
          "For a period, + in the table header, on the border after the first indicator column, shows the columns with the number of years used out of the years in the period (for example 5/6). They are hidden by default; CSV and Excel always contain them.",
        ] },
        { title: "How it is calculated", items: [
          "Single year: the value of the chosen year. Period average: the arithmetic mean of the years with data in the period; a country needs data for at least half of the years.",
        ] },
      ] },
      chart: { tab: "This chart", sections: [
        { title: "What you see", items: [
          "Bars: one bar per country; the length is the value in the unit shown on the axis. With several indicators the large chart groups the bars by country and below it each indicator has its own chart, two in a row.",
          "Under each chart a line “No data: …” lists the countries without a value; they are not drawn as zero.",
          `Bar charts show at most ${MAX_BAR_COUNTRIES} countries and ${MAX_BAR_INDICATORS} indicators. With more, the Table opens by itself; if you press Chart anyway, the page says how many to remove. The Table has no limit.`,
        ] },
        { title: "How it is calculated", items: [
          "Single year: the value of the chosen year. Period average: the arithmetic mean of the years with data in the period; a country needs data for at least half of the years.",
          "Grouped chart: if all indicators have the same unit, the bars show the original values; if the units differ, the bars show z-scores across the selected countries, so that different units can sit on one axis (a z-score is the value minus the mean, divided by the sample standard deviation). Hover for the original value.",
        ] },
      ] },
      stats: { tab: "This statistics", sections: [
        { title: "What you see", items: [
          "First table: one row per country, one column per indicator, the chosen statistic of the period. Second table: for each indicator the number of countries with data (n), mean, median, SD, min and max across the selected countries of the values in the first table.",
          "Statistics need a period. With a single year the page only asks you to choose a period (View: Period average) and calculates nothing.",
        ] },
        { title: "How it is calculated", items: [
          "Each statistic is calculated as on the Statistics page, over the years with data of each country in the period; a dash means it cannot be calculated. Mean, median, min and max of the second table are taken over the countries that have a value; SD is the sample standard deviation (n − 1) and needs at least 2 countries.",
        ] },
      ] },
    },
  },
  relation: {
    title: "How to read this page: Relationship",
    sections: [
      { title: "What you see", items: [
        "Two indicators, X and Y, for the same countries. Selected countries are highlighted; the others are paler.",
        "Above the chart a short line with “!” says which countries the line and the coefficients use and how many are needed.",
      ] },
      { title: "What the switches mean", items: [
        "Selected countries only: the line and coefficients use only the selected countries.",
        "All countries (the default): the line and coefficients use every country that has both values; the countries you select are only highlighted.",
        "Include zero (a small checkbox in the row of the axis title, next to the note “axis does not start at zero”): both axes start at or below zero and lines are drawn through zero. With zero the cloud of points may shrink if the values are far from zero.",
        "Year / Period: a single year, or an average over a period.",
        "Strict / Own years: how the period average is taken (see “This chart”).",
        "ⓘ next to “Countries on the chart”: the countries that are not on the chart and why.",
      ] },
      LIMITS,
    ],
    views: {
      table: { tab: "This table", sections: [
        { title: "What you see", items: [
          "Under the chart: statistics of X and Y over the countries on the chart, and a table with one row per country with its X and Y values (and the years used for a period).",
        ] },
        { title: "How it is calculated", items: [
          "The values are those of the chart. The statistics are calculated over the countries on the chart only.",
        ] },
      ] },
      chart: { tab: "This chart", sections: [
        { title: "What you see", items: [
          "Scatter plot: the horizontal axis is indicator X, the vertical axis is indicator Y, both in their own units. Each point is one country. The line is the least-squares straight line through the points.",
          "The axes are fitted to the data, as usual for scatter plots, and they are drawn along the left and bottom edges of the plot, with the first and the last tick labelled. If an axis does not start at zero, a small note “axis does not start at zero” stands next to its title. The Include zero switch makes both axes include 0 and draws the lines through 0.",
          "The plot area has a fixed size, the same for every pair of indicators; only the ticks, units and ranges change. The title of the Y axis runs along the axis (hover to read it in full); the title of the X axis is under the plot, and a very long one is shortened with a small ▾ that shows it in full.",
        ] },
        { title: "How it is calculated", items: [
          "Single year: each country's X and Y in that year. Period average: the mean of X and the mean of Y over the period.",
          `Strict (common years only): both means use the same years, those where X and Y both have a value; a country needs at least ${MIN_YEARS} such years.`,
          `Own years: X and Y are each averaged over the years in which that indicator has a value; a country needs at least ${MIN_OWN_YEARS} years for each, and the years can differ between X and Y, so for fast-changing series the comparison is less strict.`,
          "Least squares: the line minimises the sum of squared vertical distances from the points. Slope: the change in Y for 1 unit of X. R²: the share of the variation of Y explained by the line.",
          "r is the Pearson (linear) correlation; ρ is the Spearman (rank) correlation. n is the number of countries on the chart.",
          `The line and the coefficients are shown only for at least ${MIN_COUNTRIES} countries. No p-value or significance test is calculated.`,
        ] },
      ] },
    },
  },
};

// ---------- Окно ----------

let panel = null;
let opener = null;

function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement("div");
  panel.className = "help-panel";
  panel.hidden = true;
  panel.innerHTML = '<div class="help-backdrop"></div><div class="help-window" role="dialog" aria-modal="true" aria-labelledby="help-title" tabindex="-1">' +
    '<div class="help-top"><h2 id="help-title"></h2><button type="button" class="help-close" aria-label="Close">×</button></div><div class="help-body"></div></div>';
  document.body.append(panel);
  panel.querySelector(".help-backdrop").addEventListener("click", () => closePanel());
  panel.querySelector(".help-close").addEventListener("click", () => closePanel());
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      closePanel();
    } else if (event.key === "Tab") {
      const focusable = [...panel.querySelectorAll("button, a[href]")];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  return panel;
}

/** Открыть окно: заголовок и содержимое (узел). Закрывается кнопкой, Esc и щелчком вне окна; фокус возвращается на кнопку. */
export function openPanel(button, title, content) {
  ensurePanel();
  opener = button;
  panel.querySelector("#help-title").textContent = title;
  panel.querySelector(".help-body").replaceChildren(content);
  panel.hidden = false;
  document.body.classList.add("help-open");
  button?.setAttribute("aria-expanded", "true");
  panel.querySelector(".help-window").focus();
}

export function closePanel() {
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  helpSession = null;
  document.body.classList.remove("help-open");
  opener?.setAttribute("aria-expanded", "false");
  if (opener?.isConnected) opener.focus();
  opener = null;
}

function sectionNodes(sections) {
  const root = document.createDocumentFragment();
  for (const section of sections) {
    const heading = document.createElement("h3");
    heading.textContent = section.title;
    const list = document.createElement("ul");
    for (const text of section.items) {
      const item = document.createElement("li");
      item.textContent = text;
      list.append(item);
    }
    root.append(heading, list);
  }
  return root;
}

/** Две вкладки: «This page» и «This chart» / «This table» (по показанному сейчас виду); внизу ссылка на Methodology. selected — "page" или "view". */
export function helpContent(key, view = "chart", selected = "view") {
  const block = HELP[key];
  const second = block.views[view] ?? block.views.chart ?? block.views.table;
  const tabs = [["page", "This page", block.sections], ["view", second.tab, second.sections]];
  const root = document.createElement("div");
  const list = document.createElement("div");
  list.className = "help-tabs";
  list.setAttribute("role", "tablist");
  const panels = tabs.map(([id, label, sections]) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = `help-tab-${id}`;
    tab.className = "help-tab";
    tab.dataset.tab = id;
    tab.textContent = label;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `help-panel-${id}`);
    const body = document.createElement("div");
    body.id = `help-panel-${id}`;
    body.setAttribute("role", "tabpanel");
    body.setAttribute("aria-labelledby", tab.id);
    body.append(sectionNodes(sections));
    list.append(tab);
    return { id, tab, body };
  });
  const show = (id, focus = false) => {
    for (const panelItem of panels) {
      const on = panelItem.id === id;
      panelItem.tab.setAttribute("aria-selected", String(on));
      panelItem.tab.tabIndex = on ? 0 : -1;
      panelItem.body.hidden = !on;
      if (on && focus) panelItem.tab.focus();
    }
    helpTab = id;
  };
  list.addEventListener("click", (event) => {
    const tab = event.target.closest(".help-tab");
    if (tab) show(tab.dataset.tab);
  });
  list.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    show(panels[(event.key === "Home" ? 0 : event.key === "End" ? 1 : panels.findIndex((p) => p.tab === document.activeElement) + (event.key === "ArrowRight" ? 1 : 3)) % 2].id, true);
  });
  const more = document.createElement("p");
  const link = document.createElement("a");
  link.href = "methodology.html";
  link.textContent = "Methodology";
  more.append("Full description: ", link, ".");
  root.append(list, ...panels.map((p) => p.body), more);
  show(selected);
  return root;
}

let helpTab = "view"; // выбранная вкладка в открытом окне справки
let helpSession = null; // кнопка справки и функция, которая говорит, что показано сейчас

/** Если окно справки открыто, а вид изменился, обновить его содержимое (вкладка остаётся той же). */
export function refreshHelp() {
  if (!helpSession || !panel || panel.hidden) return;
  const { key, view } = helpSession.getContext();
  panel.querySelector("#help-title").textContent = HELP[key].title;
  panel.querySelector(".help-body").replaceChildren(helpContent(key, view, helpTab));
}

/** Подключить кнопку «ⓘ How to read this page»; getContext вернёт {key, view}: блок режима и показанный сейчас вид ("chart" или "table"). */
export function bindHelpButton(button, getContext) {
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => {
    const { key, view } = getContext();
    helpSession = { getContext };
    helpTab = "view";
    openPanel(button, HELP[key].title, helpContent(key, view, helpTab));
  });
}
