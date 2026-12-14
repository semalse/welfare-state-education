"""Независимый расчёт чисел страницы Analyses: только стандартная библиотека Python.

Запуск (из корня проекта):  python -I tests/analyses_reference.py
Берёт из web/data/analyses.json только список расчётов (пара и годы), всё остальное считает сам
по web/data/values: точки, коэффициенты, три самые влиятельные страны и диапазоны без них.
Средние считаются точными дробями (fractions), поэтому равные значения при ранжировании определяются точно.
Его читает tests/analyses.test.mjs.
"""
import json
import statistics
from fractions import Fraction
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "web" / "data"
MIN_COUNTRIES = 30
MIN_YEARS = 5
MIN_OWN_YEARS = 3
TOP = 3


def load(code):
    text = (DATA / "values" / f"{code}.json").read_text(encoding="utf-8")
    return json.loads(text, parse_float=Fraction, parse_int=Fraction)


def mean(values):
    return sum(values) / len(values)


def observations(vx, vy, countries, row):
    points = []
    for iso3 in countries:
        x, y = vx.get(iso3, {}), vy.get(iso3, {})
        if "year" in row:
            year = str(row["year"])
            if year in x and year in y:
                points.append((iso3, x[year], y[year]))
            continue
        period = [str(v) for v in range(row["start"], row["end"] + 1)]
        if row["avg"] == "own":
            xs = [x[v] for v in period if v in x]
            ys = [y[v] for v in period if v in y]
            if len(xs) >= MIN_OWN_YEARS and len(ys) >= MIN_OWN_YEARS:
                points.append((iso3, mean(xs), mean(ys)))
        else:
            common = [v for v in period if v in x and v in y]
            if len(common) >= MIN_YEARS:
                points.append((iso3, mean([x[v] for v in common]), mean([y[v] for v in common])))
    return points


def average_ranks(values):
    ordered = sorted(values)
    first = {}
    for position, value in enumerate(ordered, 1):
        first.setdefault(value, position)
    return [first[v] + (ordered.count(v) - 1) / 2 for v in values]


def coefficients(points):
    r = statistics.correlation([float(p[1]) for p in points], [float(p[2]) for p in points])
    rho = statistics.correlation(average_ranks([p[1] for p in points]), average_ranks([p[2] for p in points]))
    return r, rho


def calculate(vx, vy, countries, row):
    points = observations(vx, vy, countries, row)
    result = {"n": len(points), "stats": None, "influential": [], "range": None}
    if len(points) < MIN_COUNTRIES:
        return result
    r, rho = coefficients(points)
    line = statistics.linear_regression([float(p[1]) for p in points], [float(p[2]) for p in points])
    result["stats"] = {"r": r, "rho": rho, "r2": r * r, "slope": line.slope, "intercept": line.intercept}
    left_out = []
    for i, (iso3, _, _) in enumerate(points):
        r1, rho1 = coefficients(points[:i] + points[i + 1:])
        shift = max(abs(r1 - r), abs(rho1 - rho))
        left_out.append((-round(shift * 1e9), i, {"iso3": iso3, "r": r1, "rho": rho1}))
    top = [item for _, _, item in sorted(left_out, key=lambda t: t[:2])[:TOP]]
    result["influential"] = top
    result["range"] = {key: [min(c[key] for c in top), max(c[key] for c in top)] for key in ("r", "rho")}
    return result


def main():
    countries = [c["iso3"] for c in json.loads((DATA / "countries.json").read_text(encoding="utf-8"))]
    page = json.loads((DATA / "analyses.json").read_text(encoding="utf-8"))
    out = []
    for analysis in page["analyses"]:
        for pair in analysis["pairs"]:
            vx, vy = load(pair["x"]), load(pair["y"])
            out.extend(calculate(vx, vy, countries, row) for row in pair["rows"])
    print(json.dumps(out))


main()
