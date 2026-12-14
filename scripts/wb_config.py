"""Общие настройки: какие ряды Всемирного банка, какие страны и годы берём."""

import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "docs/catalog_key.csv"
SNAPSHOT = ROOT / "data/processed/wb_snapshot.json"
OUT = ROOT / "web/data"

YEAR_FROM, YEAR_TO = 1975, 2025
COVERAGE_FROM, COVERAGE_TO = 2000, 2023  # период заполненности из SPEC

# код: (единица, тип). Назначено вручную: в метаданных банка этих полей в таком виде нет.
# relative — доля или отношение, level — уровень в своих единицах, index — индекс.
SERIES = {
    "SH.XPD.CHEX.GD.ZS": ("% of GDP", "relative"),
    "SH.XPD.GHED.GD.ZS": ("% of GDP", "relative"),
    "SH.XPD.OOPC.CH.ZS": ("% of current health expenditure", "relative"),
    "SP.DYN.LE00.IN": ("years", "level"),
    "SE.XPD.TOTL.GD.ZS": ("% of GDP", "relative"),
    "SL.EMP.TOTL.SP.ZS": ("% of population ages 15+", "relative"),
    "SL.TLF.CACT.FE.ZS": ("% of female population ages 15+", "relative"),
    "SL.UEM.TOTL.ZS": ("% of total labor force", "relative"),
    "SL.UEM.1524.ZS": ("% of labor force ages 15-24", "relative"),
    "SI.POV.SOPO": ("% of population", "relative"),
    "GOV_WGI_GE_EST": ("index, approx. -2.5 to 2.5", "index"),
    "GC.TAX.TOTL.GD.ZS": ("% of GDP", "relative"),
    "GC.XPN.TOTL.GD.ZS": ("% of GDP", "relative"),
    "NY.GDP.PCAP.PP.CD": ("current international $", "level"),
    "SP.POP.TOTL": ("people", "level"),
    "SP.POP.DPND.OL": ("% of working-age population", "relative"),
}

# Название страны в базе автора: код ISO3. Набор — те же 72 страны, что в welfare_df.csv.
COUNTRIES = dict(pair.split(":") for pair in """
Albania:ALB|Argentina:ARG|Australia:AUS|Austria:AUT|Bangladesh:BGD|Belgium:BEL|Bosnia and Herzegovina:BIH|
Brazil:BRA|Bulgaria:BGR|Canada:CAN|Chile:CHL|China:CHN|Colombia:COL|Costa Rica:CRI|Croatia:HRV|Cyprus:CYP|
Czech Republic:CZE|Denmark:DNK|Egypt:EGY|Estonia:EST|Finland:FIN|France:FRA|Germany:DEU|Greece:GRC|Hungary:HUN|
Iceland:ISL|India:IND|Indonesia:IDN|Iran:IRN|Ireland:IRL|Israel:ISR|Italy:ITA|Japan:JPN|Kosovo:XKX|Latvia:LVA|
Lithuania:LTU|Luxembourg:LUX|Malaysia:MYS|Malta:MLT|Mauritius:MUS|Mexico:MEX|Montenegro:MNE|Netherlands:NLD|
New Zealand:NZL|Nigeria:NGA|North Macedonia:MKD|Norway:NOR|Oman:OMN|Pakistan:PAK|Peru:PER|Philippines:PHL|
Poland:POL|Portugal:PRT|Qatar:QAT|Romania:ROU|Russia:RUS|Serbia:SRB|Slovak Republic:SVK|Slovenia:SVN|
South Africa:ZAF|South Korea:KOR|Spain:ESP|Sweden:SWE|Switzerland:CHE|Thailand:THA|Turkey:TUR|Ukraine:UKR|
United Arab Emirates:ARE|United Kingdom:GBR|United States:USA|Venezuela:VEN|Vietnam:VNM
""".replace("\n", "").split("|"))


# Нули, признанные заглушкой (docs/SPEC.md §6): при сборке становятся пропусками, снимок банка не меняется.
# код -> {ISO3: [годы]}. Сборка останавливается, если в ячейке из списка не 0 (список устарел).
WB_KNOWN_ERRORS = {"SE.XPD.TOTL.GD.ZS": {"TUR": [1998]}}
WB_KNOWN_ERRORS_NOTE = {
    "SE.XPD.TOTL.GD.ZS": ("Zero government expenditure on education is not possible; treated as a gap "
                          "(author's decision, 2026-12-10)."),
}


def catalog_rows():
    """Строки каталога ключевых показателей, относящиеся к рядам из SERIES."""
    with open(CATALOG, encoding="utf-8-sig", newline="") as fh:
        return {row["code"]: row for row in csv.DictReader(fh) if row["code"] in SERIES}
