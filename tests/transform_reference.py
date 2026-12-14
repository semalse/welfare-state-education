"""Независимый расчёт преобразований «Динамики»: только стандартная библиотека Python.

Запуск (из корня проекта):
    python -I tests/transform_reference.py '[{"code": "КОД", "country": "DEU", "from": 2000, "to": 2020, "transform": "index", "base": 2000}]'

Печатает JSON: для каждого случая список значений по годам from..to (null — нет значения).
Его читает tests/transform_vs_python.test.mjs и сравнивает с web/logic.mjs.
Формулы:
    index:  значение / значение базового года * 100; нет базы или база <= 0 — весь ряд пустой;
    change: (v_t / v_{t-1} - 1) * 100 только если есть оба соседних года и v_{t-1} > 0.
"""
import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "web" / "data"


def series(case):
    values = json.loads((DATA / "values" / f"{case['code']}.json").read_text(encoding="utf-8"))
    row = values.get(case["country"], {})
    out = []
    for year in range(case["from"], case["to"] + 1):
        now = row.get(str(year))
        if case["transform"] == "index":
            base = row.get(str(case["base"]))
            out.append(None if base is None or base <= 0 or now is None else now / base * 100)
        else:
            before = row.get(str(year - 1))
            out.append(None if now is None or before is None or before <= 0 else (now / before - 1) * 100)
    return out


print(json.dumps([series(case) for case in json.loads(sys.argv[1])]))
