"""Независимый расчёт статистики за период и тренда для тестов (стандартная библиотека Python).

    python -X utf8 -I tests/period_stats_reference.py web/data  < cases.json  > result.json

cases: [{"indicator": код, "country": ISO3, "from": год, "to": год}]. Печатает для каждого случая те же поля, что
web/stats.mjs (periodStats), считая иначе: точными дробями там, где это возможно.
"""
import json
import statistics
import sys
from fractions import Fraction
from pathlib import Path

data_dir = Path(sys.argv[1])
cases = json.load(sys.stdin)
cache = {}


def series(code, country):
    if code not in cache:
        cache[code] = json.loads((data_dir / "values" / f"{code}.json").read_text(encoding="utf-8"))
    return {int(y): v for y, v in cache[code].get(country, {}).items()}


def one(case):
    byyear = series(case["indicator"], case["country"])
    obs = sorted((y, v) for y, v in byyear.items() if case["from"] <= y <= case["to"])
    if not obs:
        return {"n": 0}
    ys = [y for y, _ in obs]
    vs = [v for _, v in obs]
    n = len(obs)
    out = {"n": n, "firstYear": ys[0], "firstValue": vs[0], "lastYear": ys[-1], "lastValue": vs[-1],
           "mean": statistics.fmean(vs), "median": statistics.median(vs), "min": min(vs), "max": max(vs),
           "minYear": ys[vs.index(min(vs))], "maxYear": ys[vs.index(max(vs))],
           "sd": statistics.stdev(vs) if n > 1 else None}
    span = ys[-1] - ys[0]
    if span > 0:
        out["change"] = vs[-1] - vs[0]
        out["avgChange"] = (vs[-1] - vs[0]) / span
        out["changePct"] = (vs[-1] / vs[0] - 1) * 100 if vs[0] > 0 else None
        out["cagr"] = ((vs[-1] / vs[0]) ** (1 / span) - 1) * 100 if vs[0] > 0 and vs[-1] > 0 else None
    if n >= 5:
        # наклон МНК точными дробями
        xs = [Fraction(y - ys[0]) for y in ys]
        fv = [Fraction(v) for v in vs]
        mx = sum(xs) / n
        my = sum(fv) / n
        sxx = sum((x - mx) ** 2 for x in xs)
        sxy = sum((x - mx) * (v - my) for x, v in zip(xs, fv))
        out["trend"] = float(sxy / sxx) if sxx else None
    return out


print(json.dumps([one(c) for c in cases]))
