"""Чтение таблиц PISA 2022 (опубликованные приложения OECD, тома I и II) из .xlsx-файлов автора.

Страна — в одной колонке, значения — в других; звёздочки у стран (*) убираются, пометки пропусков (m, c, a, †) считаются пропуском.
Страны вне набора 72 пропускаются, значения не меняются. Перечень файлов и листов — в scripts/author_data.py (словарь PISA22).
"""
import hashlib

from read_xlsx import read_sheet

# Название страны в таблицах PISA -> название в наборе 72.
PISA_ALIASES = {"Korea": "South Korea", "Türkiye": "Turkey", "Viet Nam": "Vietnam"}


def _number(cell):
    try:
        return float(str(cell).strip())
    except ValueError:
        return None


def read_pisa22(path, sheet, name_col, value_cols, first, countries):
    """{ISO3: {"2022": значение}}; значения из value_cols складываются (одна колонка — само значение); countries: «название -> ISO3»."""
    out = {}
    for row in read_sheet(path, sheet)[first:]:
        if len(row) <= name_col:
            continue
        label = str(row[name_col]).strip().rstrip("*").strip()
        iso3 = countries.get(PISA_ALIASES.get(label, label))
        if iso3 is None:
            continue
        parts = [_number(row[c]) if len(row) > c else None for c in value_cols]
        if any(p is None for p in parts):
            continue
        if iso3 in out:
            raise ValueError(f"PISA 2022, {sheet}: повтор страны {label}")
        out[iso3] = {"2022": sum(parts)}
    return out


def files_sha256(paths):
    """Одна контрольная сумма на набор файлов: sha256 от отсортированных sha256 файлов."""
    parts = sorted(hashlib.sha256(p.read_bytes()).hexdigest() for p in set(paths))
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()
