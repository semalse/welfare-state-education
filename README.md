# Welfare State and Education: Analytics Showcase

A static website for exploring a cross-country dataset on the welfare state and education:
72 countries and 152 indicators, mostly for 1975–2025. Many series are shorter and have gaps.
Gaps are not filled in, apart from the documented exceptions described on the Methodology page.

The site has an Explorer with three modes (time series, country comparison, relationship between
two indicators). Time series can be shown as a chart, a table or period statistics, with an optional
trend line and the change vs previous year. Every mode has statistics tables, CSV and Excel (.xlsx) export;
the Excel file is built in the browser by the site's own small writer, with no library.
In Compare, Relationship and Statistics the Excel header has two frozen rows (indicator names with units; then the year or period), and in CSV the year or period has its own column.
Compare countries has two forms: a table without limits (it opens by itself when there are too many countries), and bar charts (a grouped chart of countries × indicators, up to 12 countries and 6 indicators, and a chart per indicator), with a choice of period statistic (Mean by default) and a block of statistics across the selected countries. Time series can be drawn as lines, points or both, with Value, Mean, Median and Trend flags; the Statistics tab has sorting and a separate summary table. Education indicators are split into subsections. Choosing a country without enough data shows a short hint and a mark next to the country.
In Relationship the regression line and the coefficients (r, ρ, R², slope) appear only when at least 25 countries are on the chart (constant `MIN_COUNTRIES` in `web/logic.mjs`); below that the points and n are shown.
Explanations are kept off the page: each Explorer mode has one “ⓘ How to read this page” button with two tabs, “This page” and “This chart / This table” (texts in `web/help.mjs`); every chart and table has a visible title, and long indicator names in tables fold to about 90 characters with a faint arrow ▾ (constant `NAME_LIMIT`; 160 in Compare, `COMPARE_NAME_LIMIT`; “+” is only for adding columns); the tabs are always in the order Table, Chart, Statistics, plus indicator cards and, in Relationship, a list of the countries that are not on the chart.
It is a non-commercial publication of research results.

- Site: <https://semalse.github.io/welfare-state-education/>
- Repository: <https://github.com/semalse/welfare-state-education>

## Run locally

No build step and no packages to install. You only need Python:

```
python -m http.server 8000 --bind 127.0.0.1 --directory web
```

Then open <http://localhost:8000>. Opening the HTML files directly from disk does not work,
because the pages load their data with `fetch`.

All paths in the site are relative, so it can also be served from a subfolder.

## Rebuild the data

The ready data files are committed in `web/data`, so the site runs as it is.

Rebuilding them from scratch needs source files that are **not published**: the author's raw files
in `data/raw`. With those files in place:

```
python -X utf8 scripts/fetch_wb_snapshot.py   # World Bank series, needs internet
python -X utf8 scripts/build_web_data.py      # writes web/data
```

A new World Bank snapshot may contain revised values.

## Tests

Node.js and Python are needed:

```
node --test "tests/*.test.mjs"
python -X utf8 -m unittest discover -s tests -v
```

Tests that need the raw files are skipped when the files are absent.

## Folders

| Path | Contents |
|---|---|
| `web/` | The website: pages, scripts, styles |
| `web/data/` | Generated JSON data used by the site |
| `web/vendor/` | Apache ECharts; `flags/` with the country flags from flag-icons (MIT) |
| `scripts/` | Data preparation scripts (Python standard library) |
| `tests/` | Tests, including independent Python re-calculations of the site's statistics |
| `docs/` | Specification, architecture, indicator catalog (in Russian) |

## License and data

The **code** is released under the MIT License, see [LICENSE](LICENSE).

The **data are not covered by the MIT License**. They belong to their original sources and are
subject to their terms; some of those terms restrict commercial use or require share-alike.
See the Sources page of the site (`web/sources.html`) and credit the original source when you
reuse data. Not all license terms have been verified.

Some series may contain breaks, revisions or errors inherited from the original sources. Please check the original source before relying on individual values.

The author's raw source files are not published.

Apache ECharts in `web/vendor` is distributed under the Apache License 2.0,
see `web/vendor/ECHARTS-LICENSE` and `web/vendor/ECHARTS-NOTICE`.

The country flags in `web/vendor/flags` (72 SVG files, unchanged) come from
[flag-icons](https://github.com/lipis/flag-icons) 7.9.0 by Panayiotis Lipiridis and are distributed
under the MIT License, see `web/vendor/FLAGS-LICENSE` and `web/vendor/FLAGS-NOTICE`.
