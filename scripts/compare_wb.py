"""Сверить снимок Всемирного банка с локальными файлами автора (только чтение).

Запуск:  python -X utf8 scripts/compare_wb.py
Результат: таблица на экране и подробности в data/processed/wb_compare.csv.
"""

import csv
import json
import re

from read_xlsx import read_sheet
from wb_config import COUNTRIES, ROOT, SERIES, SNAPSHOT, YEAR_FROM, YEAR_TO

RAW = ROOT / "data/raw"
GENERAL = RAW / "General statistics"
EXCEL = [
    (GENERAL / "control_econ_svod.xlsx", "Sheet1"),
    (GENERAL / "economics.xlsx", "Data"),
    (GENERAL / "Population_demography_migration.xlsx", "Data"),
    (GENERAL / "employment and labour force/labour_employment_WB.xlsx", "Data"),
    (RAW / "WB_all development indicators_all countriers of ESS, ISSP, LIT/World_Development_Indicators.xlsx", "Data"),
]
REPORT = ROOT / "data/processed/wb_compare.csv"


def number(text):
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def table_values(rows):
    """{код: {(iso3, год): значение}} из таблицы «страна — год — столбцы-ряды»."""
    rows = iter(rows)
    header = [str(h).strip() for h in next(rows)]
    codes = [(re.findall(r"\[([^\]]+)\]$", h) or [h])[0] for h in header]
    year_col = header.index("Year" if "Year" in header else "Time")
    by_iso = "Country Code" in header
    country_col = header.index("Country Code" if by_iso else "Country")
    wanted = set(COUNTRIES.values())
    found = {}
    for row in rows:
        row = list(row) + [""] * (len(header) - len(row))
        iso3 = row[country_col] if by_iso else COUNTRIES.get(str(row[country_col]).strip())
        year = number(row[year_col])
        if iso3 not in wanted or year is None or not YEAR_FROM <= year <= YEAR_TO:
            continue
        for i, code in enumerate(codes):
            value = number(row[i])
            if code in SERIES and value is not None:
                found.setdefault(code, {})[(iso3, int(year))] = value
    return found


def api_values(path):
    found = {}
    with open(path, encoding="utf-8-sig", newline="") as fh:
        for r in csv.DictReader(fh):
            if r["code"] in SERIES and r["iso3"] in set(COUNTRIES.values()):
                found.setdefault(r["code"], {})[(r["iso3"], int(r["year"]))] = float(r["value"])
    return found


def compare(new, old, tolerance=1e-9):
    """Счётчики расхождений. close — разница до 0,1%, differ — больше."""
    result = {"same": 0, "close": 0, "differ": 0, "only_local": 0, "only_snapshot": 0}
    for key in new.keys() | old.keys():
        if key not in new:
            result["only_local"] += 1
        elif key not in old:
            result["only_snapshot"] += 1
        else:
            scale = max(abs(new[key]), abs(old[key]))
            gap = abs(new[key] - old[key])
            kind = "same" if gap <= tolerance * scale else "close" if gap <= 1e-3 * scale else "differ"
            result[kind] += 1
    return result


def main():
    snapshot = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    sources = {"wb_values.csv": api_values(RAW / "worldbank_api/wb_values.csv")}
    with open(RAW / "welfare_df.csv", encoding="utf-8-sig", newline="") as fh:
        sources["welfare_df.csv"] = table_values(csv.reader(fh))
    for path, sheet in EXCEL:
        sources[path.name] = table_values(read_sheet(path, sheet))

    report = []
    for code in SERIES:
        new = {(iso3, int(year)): float(value)
               for iso3, by_year in snapshot["series"].get(code, {}).get("values", {}).items()
               for year, value in by_year.items()}
        checked = [name for name, data in sources.items() if code in data]
        if not checked:
            report.append({"code": code, "file": "НЕ С ЧЕМ СВЕРИТЬ"})
        for name in checked:
            report.append({"code": code, "file": name, **compare(new, sources[name][code])})

    with open(REPORT, "w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.DictWriter(fh, ["code", "file", "same", "close", "differ", "only_local", "only_snapshot"])
        writer.writeheader()
        writer.writerows(report)
    for row in report:
        print(" | ".join(str(v) for v in row.values()))


if __name__ == "__main__":
    main()
