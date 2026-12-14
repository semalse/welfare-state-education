"""Скачать 16 рядов из API Всемирного банка в один файл-снимок.

Запуск:  python -X utf8 scripts/fetch_wb_snapshot.py
Результат: data/processed/wb_snapshot.json. Ничего не подменяется: чего нет в API,
то перечислено в полях missing_countries, failed_series и missing_license.
"""

import datetime
import json

from download_worldbank import API, get, pages
from wb_config import COUNTRIES, SERIES, SNAPSHOT, YEAR_FROM, YEAR_TO


def license_of(source_id, code):
    """Лицензия из метаданных ряда или None, если API её не отдал."""
    try:
        body = get(f"{API}/sources/{source_id}/series/{code}/metadata?format=json")
        for item in body["source"][0]["concept"][0]["variable"][0]["metatype"]:
            if item["id"] == "License_Type":
                return item["value"]
    except Exception as error:
        print(f"  лицензия {code}: {type(error).__name__}")
    return None


def main():
    known = {c["id"] for c in get(f"{API}/country?format=json&per_page=400")[1]}
    wanted = set(COUNTRIES.values())
    series, failed = {}, {}
    for code in SERIES:
        try:
            info = get(f"{API}/indicator/{code}?format=json")[1][0]
            values = {}
            url = f"{API}/country/all/indicator/{code}?format=json&per_page=20000&date={YEAR_FROM}:{YEAR_TO}"
            for row in pages(url):
                iso3 = row["countryiso3code"]
                if iso3 in wanted and row["value"] is not None:
                    values.setdefault(iso3, {})[row["date"]] = row["value"]
        except Exception as error:
            failed[code] = f"{type(error).__name__}: {error}"[:200]
            continue
        series[code] = {
            "name": info["name"],
            "database": info["source"]["value"],
            "source_organization": info.get("sourceOrganization", ""),
            "license": license_of(info["source"]["id"], code),
            "values": values,
        }
        print(f"{code:22s} стран={len(values)}")

    snapshot = {
        "downloaded": datetime.date.today().isoformat(),
        "missing_countries": sorted(wanted - known),
        "failed_series": failed,
        "missing_license": sorted(c for c, s in series.items() if not s["license"]),
        "series": series,
    }
    SNAPSHOT.parent.mkdir(parents=True, exist_ok=True)
    SNAPSHOT.write_text(json.dumps(snapshot, ensure_ascii=False, sort_keys=True), encoding="utf-8")
    for key in ("missing_countries", "failed_series", "missing_license"):
        print(f"{key}: {snapshot[key] or 'нет'}")


if __name__ == "__main__":
    main()
