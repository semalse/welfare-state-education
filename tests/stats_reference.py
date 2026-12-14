"""Независимый расчёт таблицы статистики: только стандартная библиотека Python.

Запуск (из корня проекта):
    python -I tests/stats_reference.py '[{"code": "КОД", "country": "ISO3", "from": 2000, "to": 2020}, {"code": "КОД", "year": 2019}]'

Случай с "country" — ряд одной страны за годы from–to; случай с "year" — все страны за один год.
Печатает JSON: n, mean, median, sd (выборочное, n − 1), min, max для каждого случая.
Его читает tests/stats_vs_python.test.mjs и сравнивает с web/logic.mjs.
"""
import json
import statistics
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "web" / "data"


def values_of(case):
    series = json.loads((DATA / "values" / f"{case['code']}.json").read_text(encoding="utf-8"))
    if "country" in case:
        years = [str(y) for y in range(case["from"], case["to"] + 1)]
        return [series[case["country"]][y] for y in years if y in series.get(case["country"], {})]
    return [by_year[str(case["year"])] for by_year in series.values() if str(case["year"]) in by_year]


def describe(values):
    n = len(values)
    return {
        "n": n,
        "mean": statistics.mean(values) if n else None,
        "median": statistics.median(values) if n else None,
        "sd": statistics.stdev(values) if n > 1 else None,
        "min": min(values) if n else None,
        "max": max(values) if n else None,
    }


print(json.dumps([describe(values_of(case)) for case in json.loads(sys.argv[1])]))
