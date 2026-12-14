"""Скачать выбранные ряды из открытого API Всемирного банка.

Запуск:  python -I -X utf8 scripts/download_worldbank.py
Результат: data/raw/worldbank_api/wb_values.csv (страна, год, код, значение)
           data/raw/worldbank_api/wb_series.csv (код, название, источник, тема)
Лицензия рядов: CC BY 4.0 (проверить на странице каждого ряда перед публикацией).
"""

import csv
import json
import time
import urllib.request
from pathlib import Path

OUT = Path("data/raw/worldbank_api")
API = "https://api.worldbank.org/v2"
YEARS = "1975:2025"

# код: раздел каталога
SERIES = {
    # здравоохранение
    "SH.XPD.CHEX.GD.ZS": "Health", "SH.XPD.GHED.GD.ZS": "Health", "SH.XPD.OOPC.CH.ZS": "Health",
    "SH.XPD.CHEX.PP.CD": "Health", "SH.MED.BEDS.ZS": "Healthcare", "SH.MED.PHYS.ZS": "Healthcare",
    "SH.DYN.MORT": "Health", "SH.IMM.MEAS": "Healthcare", "SH.UHC.SRVS.CV.XD": "Healthcare",
    # бедность и доходы
    "SI.POV.DDAY": "Income & Wealth", "SI.POV.UMIC": "Income & Wealth", "SI.POV.NAHC": "Income & Wealth",
    "SI.POV.SOPO": "Income & Wealth", "SI.DST.10TH.10": "Income & Wealth", "SI.DST.FRST.20": "Income & Wealth",
    "SI.DST.05TH.20": "Income & Wealth",
    # социальная защита (ASPIRE)
    "per_allsp.cov_pop_tot": "Social policy", "per_allsp.adq_pop_tot": "Social policy",
    "per_si_allsi.cov_pop_tot": "Social policy", "per_sa_allsa.cov_pop_tot": "Social Assistance",
    "per_sa_allsa.adq_pop_tot": "Social Assistance", "per_lm_alllm.cov_pop_tot": "Social policy",
    # качество управления (WGI)
    "GOV_WGI_VA_EST": "Institutions", "GOV_WGI_PV_EST": "Institutions", "GOV_WGI_GE_EST": "Institutions",
    "GOV_WGI_RQ_EST": "Institutions", "GOV_WGI_RL_EST": "Institutions", "GOV_WGI_CC_EST": "Institutions",
}


def get(url):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=90) as response:
                return json.load(response)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(3)


def pages(url):
    page = 1
    while True:
        body = get(f"{url}&page={page}")
        if len(body) < 2 or body[1] is None:
            if page == 1:
                raise ValueError(str(body[0])[:200])
            return
        yield from body[1]
        if page >= int(body[0]["pages"]):
            return
        page += 1


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    values, series, failed = [], [], []
    for code, section in SERIES.items():
        try:
            info = get(f"{API}/indicator/{code}?format=json")[1][0]
            rows = [r for r in pages(f"{API}/country/all/indicator/{code}?format=json&per_page=20000&date={YEARS}")
                    if r["value"] is not None]
        except Exception as error:
            failed.append((code, f"{type(error).__name__}: {error}"[:160]))
            continue
        series.append({"code": code, "name": info["name"], "section": section,
                       "source": info.get("sourceOrganization", "")[:200] or info["source"]["value"],
                       "database": info["source"]["value"]})
        values += [{"iso3": r["countryiso3code"], "country": r["country"]["value"], "year": r["date"],
                    "code": code, "value": r["value"]} for r in rows]
        print(f"{code:28s} values={len(rows)}")
    for name, items in (("wb_values.csv", values), ("wb_series.csv", series)):
        with open(OUT / name, "w", newline="", encoding="utf-8-sig") as fh:
            w = csv.DictWriter(fh, fieldnames=list(items[0]))
            w.writeheader()
            w.writerows(items)
        print(name, (OUT / name).stat().st_size // 1024, "KB")
    print("failed:", failed)


if __name__ == "__main__":
    main()
