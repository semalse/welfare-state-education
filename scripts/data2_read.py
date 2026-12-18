"""Чтение таблиц для показателей ветки data-2 (блоки, кроме Education): общий читатель и три особых формата.

Только стандартная библиотека. Значения не меняются: пустая ячейка, «..» и коды пропуска источника (например, -88 в ICTWSS)
дают отсутствие года, ноль остаётся нулём. Страны вне набора 72 пропускаются (их названия возвращаются).
Особые форматы: World Bank API (wb_values.csv, длинная таблица), WID (многострочная колонка Indicator), OECD SOCX (страна — только в первой строке блока).
"""

import csv
import re

from read_xlsx import read_sheet
from wb_config import COUNTRIES, ROOT

MISSING_MARKS = {"", "NA", "N/A", "NaN", "nan", "..", "-", ".", "Missing"}
ISO3 = set(COUNTRIES.values())

# Другое написание названий в таблицах источников (в файле автора: Egypt, Czech Republic, South Korea, Russia, Turkey, Iran, Venezuela, Vietnam).
NAME_ALIASES = {
    "Egypt, Arab Rep.": "Egypt", "Czechia": "Czech Republic", "Korea": "South Korea", "Korea, Rep.": "South Korea",
    "Russian Federation": "Russia", "Turkiye": "Turkey", "Türkiye": "Turkey", "Iran, Islamic Rep.": "Iran",
    "Venezuela, RB": "Venezuela", "Viet Nam": "Vietnam", "Slovakia": "Slovak Republic", "United States of America": "United States",
    "Macedonia": "North Macedonia", "Republic of Korea": "South Korea", "Slovak Rep.": "Slovak Republic",
}
# Трёхбуквенные коды SIED, отличающиеся от ISO3.
SIED_ISO = {"GRE": "GRC", "IRE": "IRL", "POR": "PRT"}


def _rows(path, sheet):
    if str(path).lower().endswith(".csv"):
        with open(path, encoding="utf-8-sig", newline="") as fh:
            return [row for row in csv.reader(fh)]
    return read_sheet(path, sheet)


def _number(code, where, cell):
    try:
        return float(cell)
    except ValueError:
        raise ValueError(f"{code}, {where}: не число {cell!r}") from None


def read_table(path, sheet, codes, columns=None, country_col="Country", year_col="Year", by="name", header_row=0,
               missing=(), iso_map=None):
    """Ряды из таблицы «строка — страна и год». columns: код -> имя столбца (если отличается). by: «name» или «iso3»."""
    rows = _rows(path, sheet)
    head = [str(c).strip() for c in rows[header_row]]
    columns = columns or {}
    index = {code: head.index(columns.get(code, code)) for code in codes}
    ci, yi = head.index(country_col), head.index(year_col)
    series, outside, seen = {code: {} for code in codes}, set(), {}
    bad = {float(m) for m in missing}
    for row in rows[header_row + 1:]:
        if len(row) <= max(ci, yi) or not str(row[ci]).strip() or not str(row[yi]).strip():
            continue
        name = str(row[ci]).strip()
        if by == "iso3":
            iso3 = (iso_map or {}).get(name, name)
            iso3 = iso3 if iso3 in ISO3 else None
        else:
            iso3 = COUNTRIES.get(NAME_ALIASES.get(name, name))
        if iso3 is None:
            outside.add(name)
            continue
        try:
            year = str(int(float(row[yi])))
        except ValueError:
            continue
        for code, i in index.items():
            cell = row[i].strip() if len(row) > i else ""
            if cell in MISSING_MARKS:
                continue
            value = _number(code, f"{name} {year}", cell)
            if value in bad:
                continue
            if (code, iso3, year) in seen and seen[(code, iso3, year)] != value:
                raise ValueError(f"{code}, {name} {year}: два разных числа {seen[(code, iso3, year)]} и {value}")
            seen[(code, iso3, year)] = value
            series[code].setdefault(iso3, {})[year] = value
    return series, sorted(outside)


WB_API_FILE = ROOT / "data/raw/worldbank_api/wb_values.csv"


def read_wbapi(codes, path=WB_API_FILE):
    """Длинная таблица World Bank API (iso3, country, year, code, value) -> ряды по кодам."""
    series = {code: {} for code in codes}
    with open(path, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            if row["code"] in series and row["iso3"] in ISO3 and row["value"].strip() not in MISSING_MARKS:
                series[row["code"]].setdefault(row["iso3"], {})[str(int(row["year"]))] = _number(row["code"], row["iso3"], row["value"])
    return series


WID_FILE = ROOT / "data/raw/Неравенство/World inequality database/WID_Data_28012026-143402.xlsx"


def read_wid(wanted, path=WID_FILE):
    """WID: wanted — {наш код: (переменная, группа, суффикс)}, например ("sptinc", "p90p100", "z").
    В колонке Indicator первая строка — код вида sptinc_p90p100_z_DE; страну берём из колонки Country."""
    series = {code: {} for code in wanted}
    keys = {tuple(v): code for code, v in wanted.items()}
    for row in read_sheet(path, "Data")[1:]:
        if len(row) < 5 or not row[4].strip():
            continue
        parts = row[1].split("\n")[0].split("_")
        code = keys.get((parts[0], parts[1], "_".join(parts[2:-1])))
        if code is None:
            continue
        name = row[0].strip()
        iso3 = COUNTRIES.get(NAME_ALIASES.get(name, name))
        if iso3 is not None:
            series[code].setdefault(iso3, {})[str(int(float(row[3])))] = _number(code, f"{name} {row[3]}", row[4])
    return series


SOCX_FILE = ROOT / "data/raw/Социальные расходы/OECD_social spendings.xlsm"


def read_socx(codes, path=SOCX_FILE):
    """OECD SOCX (OECD.Stat export): названия столбцов — в строке «Type of Expenditure», страна стоит в первой строке своего блока."""
    rows = read_sheet(path, "OECD.Stat export")
    head_i = next(i for i, r in enumerate(rows) if r and r[0] == "Type of Expenditure")
    head = rows[head_i]
    index = {code: head.index(code) for code in codes}
    series = {code: {} for code in codes}
    country = None
    for row in rows[head_i + 1:]:
        if not row or len(row) < 2 or not str(row[1]).strip().isdigit():
            continue
        if str(row[0]).strip():
            country = str(row[0]).strip()
        iso3 = COUNTRIES.get(NAME_ALIASES.get(country, country))
        if iso3 is None:
            continue
        for code, i in index.items():
            cell = row[i].strip() if len(row) > i else ""
            if cell not in MISSING_MARKS:
                series[code].setdefault(iso3, {})[str(int(row[1]))] = _number(code, f"{country} {row[1]}", cell)
    return series


# ---- Источники ветки data-2: ключ -> (файл, как читать). Ключ записывается в настройках ряда: "from_data2". ----
GS = ROOT / "data/raw/General statistics/"
SOURCES = {
    "wb_econ": (GS / "economics.xlsx", "table", {"sheet": "Data"}),
    "wb_labour": (GS / "employment and labour force/labour_employment_WB.xlsx", "table", {"sheet": "Data"}),
    "wb_pop": (GS / "Population_demography_migration.xlsx", "table", {"sheet": "Data"}),
    "wbapi": (WB_API_FILE, "wbapi", {}),
    "earnings": (ROOT / "data/raw/Рынок труда/earnings dispersion.xlsx", "table", {"sheet": "OECD.Stat export"}),
    "tenure": (ROOT / "data/raw/Координация/average_job_tenure.xlsx", "table", {"sheet": "Table"}),
    "central": (ROOT / "data/raw/Координация/Centralisation.xlsx", "table", {"sheet": "Лист1", "missing": [-88, -99]}),
    "cwep": (ROOT / "data/raw/Datasets/Welfare State Indicators - CWEP Global 2022.xlsx", "table",
             {"sheet": "CWEP Global", "country_col": "COUNTRYABBREV", "year_col": "YEAR", "by": "iso3"}),
    "sied": (ROOT / "data/raw/Защита труда/SIED 2000–2023 (2025-02).csv", "table",
             {"sheet": None, "country_col": "country", "year_col": "year", "by": "iso3", "iso_map": SIED_ISO}),
    "cpds": (ROOT / "data/raw/Political partisanship/cpds-1960-2021-update-2023 (political parties)_pol.xlsx", "table", {"sheet": "DATA"}),
    "swiid": (ROOT / "data/raw/Неравенство/dataverse_files/swiid9_8/swiid9_8/swiid9_8_summary.csv", "table",
              {"sheet": None, "country_col": "country", "year_col": "year"}),
    "kof": (ROOT / "data/raw/Datasets/2023_KOFGI_globalization_index/KOFGI_2023_public.xlsx", "table",
            {"sheet": "Sheet1", "country_col": "code", "year_col": "year", "by": "iso3"}),
    "wid": (WID_FILE, "wid", {}),
}


def source_file(key):
    return SOURCES[key][0]


def read_source(key, columns):
    """columns: {наш код: имя столбца в файле (для WID — кортеж)}. Возвращает {код: {ISO3: {"год": значение}}}."""
    path, kind, kwargs = SOURCES[key]
    if kind == "wbapi":
        raw = read_wbapi(list(set(columns.values())))
        return {code: raw[col] for code, col in columns.items()}
    if kind == "wid":
        return read_wid(columns)
    kwargs = dict(kwargs)
    sheet = kwargs.pop("sheet")
    names = sorted(set(columns.values()))
    series, outside = read_table(path, sheet, names, **kwargs)
    return {code: series[col] for code, col in columns.items()}
