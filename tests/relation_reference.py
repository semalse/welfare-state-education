"""Независимый расчёт для режима «связь»: только стандартная библиотека Python.

Запуск (из корня проекта):
    python -I tests/relation_reference.py '[{"x": "КОД", "y": "КОД", "year": 2019}, {"x": ..., "y": ..., "start": 2015, "end": 2020}]'

Печатает JSON: для каждого случая n, точки (iso3, x, y) и коэффициенты (r, rho, r2, slope, intercept).
"avg": "own" — каждый показатель усредняется по своим годам.
Значения читаются и усредняются точными дробями (fractions), поэтому равенство стран при ранжировании
определяется точно, без округления.
Его читает tests/relation_vs_python.test.mjs и сравнивает с web/logic.mjs.
"""
import json
import statistics
import sys
from fractions import Fraction
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "web" / "data"
MIN_COUNTRIES = 30
MIN_YEARS = 5
MIN_OWN_YEARS = 3


def load(code):
    text = (DATA / "values" / f"{code}.json").read_text(encoding="utf-8")
    # Число берётся ровно таким, как записано в файле: без перевода в float.
    return json.loads(text, parse_float=Fraction, parse_int=Fraction)


def mean(values):
    return sum(values) / len(values)


def observations(case, countries):
    vx, vy = load(case["x"]), load(case["y"])
    points = []
    for iso3 in countries:
        if "year" in case:
            years = [str(case["year"])]
        else:
            years = [str(y) for y in range(case["start"], case["end"] + 1)]
        # Годы, где у страны есть и X, и Y.
        common = [y for y in years if y in vx.get(iso3, {}) and y in vy.get(iso3, {})]
        if len(common) < (1 if "year" in case else MIN_YEARS):
            continue
        points.append((iso3, mean([vx[iso3][y] for y in common]), mean([vy[iso3][y] for y in common])))
    return points


def own_year_observations(case, countries):
    """Каждый показатель — среднее по своим годам периода; обоим нужно MIN_OWN_YEARS лет."""
    period = range(case["start"], case["end"] + 1)
    series = [load(case["x"]), load(case["y"])]
    points = []
    for iso3 in countries:
        samples = [
            [value for year, value in values.get(iso3, {}).items() if int(year) in period]
            for values in series
        ]
        if min(len(s) for s in samples) >= MIN_OWN_YEARS:
            points.append((iso3, *(mean(s) for s in samples)))
    return points


def average_ranks(values):
    """Ранги с 1; точно равные дроби получают средний ранг."""
    ordered = sorted(values)
    first = {}
    for position, value in enumerate(ordered, 1):
        first.setdefault(value, position)
    return [first[v] + (ordered.count(v) - 1) / 2 for v in values]


def stats_for(points):
    n = len(points)
    shown = [(iso3, float(x), float(y)) for iso3, x, y in points]
    if n < MIN_COUNTRIES:
        return {"n": n, "points": shown, "stats": None}
    xs = [p[1] for p in shown]
    ys = [p[2] for p in shown]
    r = statistics.correlation(xs, ys)
    line = statistics.linear_regression(xs, ys)
    rho = statistics.correlation(average_ranks([p[1] for p in points]), average_ranks([p[2] for p in points]))
    return {
        "n": n,
        "points": shown,
        "stats": {"r": r, "rho": rho, "r2": r * r, "slope": line.slope, "intercept": line.intercept},
    }


def main():
    cases = json.loads(sys.argv[1])
    countries = [c["iso3"] for c in json.loads((DATA / "countries.json").read_text(encoding="utf-8"))]
    pick = lambda case: own_year_observations if case.get("avg") == "own" else observations
    print(json.dumps([stats_for(pick(case)(case, countries)) for case in cases]))


main()
