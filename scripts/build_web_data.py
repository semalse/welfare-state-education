"""Собрать JSON для сайта: снимок Всемирного банка + ряды из файлов автора. Интернет не нужен.

Запуск:  python -X utf8 scripts/build_web_data.py
Результат: web/data/indicators.json, countries.json, missing.json, values/<код>.json.
Пропуск — это отсутствующий год: он не заменяется ни нулём, ни соседним значением.
Один и тот же снимок и тот же файл автора всегда дают одинаковые файлы.
"""

import csv
import json
import sys

from author_corrections import (KNOWN_SOURCE_ERRORS_NOTE, SENTINEL_VALUES, SWIID_FILL_NOTE)
from author_data import AUTHOR_FILE, AUTHOR_SERIES, CHECKED_LICENCES, load_author
from wb_config import (COUNTRIES, COVERAGE_FROM, COVERAGE_TO, OUT, SERIES, SNAPSHOT,
                       WB_KNOWN_ERRORS, WB_KNOWN_ERRORS_NOTE, CATALOG, catalog_rows)


def dump(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    path.write_bytes((text + "\n").encode("utf-8"))


def coverage_fields(values):
    """Годы, заполненность и число стран: одинаково для рядов банка и рядов автора."""
    years = sorted(int(y) for by_year in values.values() for y in by_year)
    in_period = [sum(COVERAGE_FROM <= int(y) <= COVERAGE_TO for y in by_year)
                 for by_year in values.values()]
    cells = len(COUNTRIES) * (COVERAGE_TO - COVERAGE_FROM + 1)
    return {
        "year_min": years[0] if years else None,
        "year_max": years[-1] if years else None,
        "coverage": round(sum(in_period) / cells, 4),
        "coverage_period": [COVERAGE_FROM, COVERAGE_TO],
        "countries": sum(n > 0 for n in in_period),
    }


def describe_author(code, values, row, author):
    """Метаданные показателя из файла автора. Название, блок, источник — из catalog_key.csv."""
    cfg = AUTHOR_SERIES[code]
    report = author.get("report", {}).get(code, {})
    corrections = {}
    if report.get("scaled"):
        corrections["value_transform"] = report["scaled"]
    if report.get("to_gap"):
        corrections["known_source_errors"] = {
            "note": KNOWN_SOURCE_ERRORS_NOTE[code],
            "values_set_to_gap": [{"country": c, "year": y, "original": 0} for c, y in report["to_gap"]]}
    if report.get("sentinel"):
        corrections["sentinel_values_set_to_gap"] = {
            "value": SENTINEL_VALUES[code][0], "cells": len(report["sentinel"]),
            "countries": sorted({c for c, _ in report["sentinel"]})}
    if report.get("filled"):
        corrections["filled_from_source"] = {
            "note": SWIID_FILL_NOTE,
            "source": "SWIID 9.8 summary file",
            "years_by_country": {c: sorted(y) for c, y in sorted(report["filled"].items())},
            "values_added": sum(len(y) for y in report["filled"].values())}
    # Поля второй порции: допустимый диапазон порядковой шкалы, исходные файлы, пометки индекса автора.
    extra = {key: cfg[key] for key in ("valid_range", "original_source_files", "author_index", "inputs_gap_filled",
                                       "derived_from", "note", "observation_frequency") if key in cfg}
    source_file, checksum = author.get("files", {}).get(code, (author["file"], author["sha256"]))
    return {
        "code": code,
        "name": row["name"],
        "block": row["block"],
        "unit": cfg["unit"],
        "unit_verified": cfg["unit_verified"],
        "unit_note": cfg["unit_note"],
        "type": cfg["type"],
        "source": cfg.get("source", row["source"]),
        "source_organization": cfg["source_organization"],
        "source_url": cfg["source_url"],
        "source_version": cfg["source_version"],
        "license": cfg["license"],
        "license_verified": cfg["license"] in CHECKED_LICENCES,
        "definition": cfg["definition"],
        "definition_note": cfg["definition_note"],
        **coverage_fields(values),
        "downloaded": "author's file, date not recorded",
        "origin": "author_file",
        "source_file": source_file,
        "source_file_sha256": checksum,
        **extra,
        **corrections,
    }


def correct_series(code, values):
    """Значения ряда банка с нулями-заглушками, переведёнными в пропуски. Снимок не меняется: правим копию."""
    errors = WB_KNOWN_ERRORS.get(code)
    if not errors:
        return values, []
    values = {iso3: dict(by_year) for iso3, by_year in values.items()}
    to_gap = []
    for iso3, years in errors.items():
        for year in years:
            value = values.get(iso3, {}).get(str(year))
            if value != 0:
                raise ValueError(f"{code} {iso3} {year}: по списку здесь должен быть 0, а в снимке {value!r}")
            del values[iso3][str(year)]
            if not values[iso3]:
                del values[iso3]
            to_gap.append({"country": iso3, "year": year, "original": 0})
    return values, to_gap


def describe(code, series, values, block, downloaded):
    unit, kind = SERIES[code]
    return {
        "code": code,
        "name": series["name"],
        "block": block,
        "unit": unit,
        "type": kind,
        "source": f"World Bank, {series['database']}",
        "source_organization": series["source_organization"],
        "source_url": f"https://data.worldbank.org/indicator/{code}",
        "license": series["license"],
        **coverage_fields(values),
        "downloaded": downloaded,
    }


def add_subblocks(indicators):
    """Подрубрика второго уровня (колонка subblock в docs/catalog_key.csv): сейчас только у блока Education."""
    with open(CATALOG, encoding="utf-8-sig", newline="") as fh:
        sub = {row["code"]: row.get("subblock", "") for row in csv.DictReader(fh)}
    for position, item in enumerate(indicators):
        if sub.get(item["code"]):
            rebuilt = {}
            for key, value in item.items():
                rebuilt[key] = value
                if key == "block":
                    rebuilt["subblock"] = sub[item["code"]]
            indicators[position] = rebuilt


def build(snapshot, blocks, out, author=None):
    indicators, without_values = [], {}
    for code in SERIES:
        series = snapshot["series"].get(code)
        if series is None:
            continue
        values, to_gap = correct_series(code, series["values"])
        item = describe(code, series, values, blocks[code], snapshot["downloaded"])
        if to_gap:
            item["known_source_errors"] = {"note": WB_KNOWN_ERRORS_NOTE[code], "values_set_to_gap": to_gap}
        indicators.append(item)
        dump(out / "values" / f"{code}.json", values)
        empty = sorted(set(COUNTRIES.values()) - set(values))
        if empty:
            without_values[code] = empty
    for code in AUTHOR_SERIES if author else ():
        values = author["series"].get(code)
        row = author["catalog"].get(code)
        if values is None or row is None:
            continue
        indicators.append(describe_author(code, values, row, author))
        dump(out / "values" / f"{code}.json", values)
        empty = sorted(set(COUNTRIES.values()) - set(values))
        if empty:
            without_values[code] = empty
    missing = {
        "series": sorted(set(SERIES) - set(snapshot["series"])),
        "author_series": sorted(set(AUTHOR_SERIES) - {i["code"] for i in indicators}) if author else [],
        "countries": snapshot["missing_countries"],
        "license": snapshot["missing_license"],
        "countries_without_values": without_values,
    }
    add_subblocks(indicators)
    dump(out / "indicators.json", indicators)
    dump(out / "countries.json",
         [{"iso3": iso3, "name": name} for name, iso3 in sorted(COUNTRIES.items())])
    dump(out / "missing.json", missing)
    return missing


def main():
    snapshot = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    blocks = {code: row["block"] for code, row in catalog_rows().items()}
    if not AUTHOR_FILE.exists():
        sys.exit(f"Нет файла автора {AUTHOR_FILE}: без него ряды автора не соберутся.")
    missing = build(snapshot, blocks, OUT, load_author())
    print("Нет рядов:", missing["series"] or "нет")
    print("Нет рядов автора:", missing["author_series"] or "нет")
    print("Нет стран в API:", missing["countries"] or "нет")
    print("Нет лицензии:", missing["license"] or "нет")
    for code, countries in missing["countries_without_values"].items():
        print(f"Без значений {code} ({len(countries)}): {' '.join(countries)}")


if __name__ == "__main__":
    main()
