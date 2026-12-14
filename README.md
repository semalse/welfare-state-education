# Welfare State and Education: Analytics Showcase

A static website for exploring a cross-country dataset on the welfare state and education:
72 countries and 60 indicators, mostly for 1975–2025. Many series are shorter and have gaps.
Gaps are not filled in, apart from the documented exceptions described on the Methodology page.

The site has an Explorer with three modes (time series, country comparison, relationship between
two indicators), statistics tables, CSV export, and an Analyses page with four short studies.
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
node scripts/build_analyses.mjs               # writes web/data/analyses.json
```

The last command works without the raw files, since it only reads `web/data`.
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
| `web/vendor/` | Apache ECharts |
| `scripts/` | Data preparation scripts (Python standard library, one Node.js script) |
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
