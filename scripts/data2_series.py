"""Показатели ветки data-2 (восемь блоков, кроме Education и Student support and tuition): настройки рядов.

SPECS — по одной записи на показатель: поля каталога (block, name, section, group, level, source) и поля ряда.
OTHER_SERIES — то, что нужно сборке (author_data.AUTHOR_SERIES.update). Значения здесь не хранятся: ряды читает data2_read.
Все определения взяты из исходных файлов: листа «Series - Metadata» World Bank (scripts/data2_wb_meta.py), кодбука SIED,
листов Variables/определений файлов CWEP, CPDS, ICTWSS, OECD, SWIID, KOF и WID. Если определения нет, показатель не добавлен
(список — локальный docs/_local/need_definition_other_blocks.md). Единственный пересчёт: доли 0–1 → проценты (author_corrections.SCALE).
"""

from data2_wb_meta import WB_META

# Формулировки лицензий. Первые четыре совпадают с author_data (проверяется там же), WB — по метаданным серии (CC BY-4.0).
OECD_LICENCE = "OECD terms: free use with attribution; third-party data may carry additional terms (see OECD metadata)"
ICTWSS_LICENCE = "free access; attribution required"
WB_LICENCE = "CC BY 4.0 (World Bank Open Data terms)"
SIED_LICENCE = ("attribution required (SIED codebook: free to use, users are encouraged to register and report "
                "publications; not verified further)")
CHECKED_LICENCES_ADDED = {WB_LICENCE}

WB_DOWNLOAD = "World Bank data in the author's files; download date not recorded"
WB_FILES = {  # ключ источника -> подпись файла на сайте
    "wb_econ": "economics.xlsx", "wb_labour": "labour_employment_WB.xlsx", "wb_pop": "Population_demography_migration.xlsx",
    "wbapi": "wb_values.csv"}
WDI_LABEL = "World_Development_Indicators.xlsx"


def _wb(block, code, src, unit, kind, valid, section, group="political economy", level="extended", wdi=None,
        source="World Bank, World Development Indicators", unit_note="", name=None):
    """Показатель World Bank. src — ключ источника или 'wdi' (общая выгрузка WDI автора, from_table)."""
    name_wb, definition, org = WB_META[code]
    cfg = {
        "source": source,
        "source_organization": org,
        "source_url": f"https://data.worldbank.org/indicator/{wdi or code}",
        "source_version": WB_DOWNLOAD if src != "wbapi" else "World Bank API extract wb_values.csv; download date not recorded",
        "license": WB_LICENCE,
        "unit": unit, "type": kind, "unit_verified": True, "unit_note": unit_note,
        "definition": definition,
        "definition_note": "From the series metadata sheet (Series - Metadata) of the author's World Bank file.",
        "valid_range": valid,
    }
    if src == "wdi":
        cfg["from_table"] = "wdi"
    else:
        cfg["from_data2"] = src
        cfg["source_label"] = WB_FILES[src]
    if src == "wbapi" and wdi:
        cfg["d2_column"] = code
    return {"block": block, "code": code, "name": name or name_wb, "section": section, "group": group, "level": level,
            "catalog_source": source, "cfg": cfg}


# ---- SIED ----
SIED_FILE = "Защита труда/SIED 2000–2023 (2025-02).csv"
SIED_COMMON = {
    "source": "SIED",
    "source_organization": ("Social Insurance Entitlements Dataset (SIED), SPIN, Swedish Institute for Social "
                            "Research (SOFI), Stockholm University"),
    "source_url": "https://www.su.se/social-policy-indicators-database/",
    "source_version": "SIED 2000-2023, version 1.1 (February 2025)",
    "license": SIED_LICENCE,
    "definition_note": "From the SIED codebook.",
    "original_source_files": [SIED_FILE],
    "from_data2": "sied", "source_label": "SIED 2000–2023 (2025-02).csv",
}
CONVERTED = "converted from fraction ×100: the source file stores 1 for 100%. "
SIED_RR_NOTE = CONVERTED + "Net replacement rate of the average production worker (net APW RR); it can exceed 100%."

# ---- CWEP / CPDS / ICTWSS / OECD / KOF / WID / SWIID ----
CWEP_FILE = "Datasets/Welfare State Indicators - CWEP Global 2022.xlsx"
CWEP_COMMON = {
    "source": "CWEP",
    "source_organization": ("Scruggs, L. A., & Ramalho Tafoya, G. (2022). Fifty years of welfare state generosity. "
                            "Social Policy & Administration, 56(5), 791–807. Data: Comparative Welfare Entitlements "
                            'Project (CWEP), file "CWEP Global 2022"'),
    "source_url": "https://cwep.us/",
    "source_version": "CWEP Global 2022 (from the file name); release and download dates not recorded",
    "license": "attribution required (CWEP terms; not established)",
    "original_source_files": [CWEP_FILE], "from_data2": "cwep", "source_label": "Welfare State Indicators - CWEP Global 2022.xlsx",
}
CPDS_COMMON = {
    "source": "CPDS",
    "source_organization": "Comparative Political Data Set (CPDS)",
    "source_url": "https://www.cpds-data.org/",
    "source_version": "CPDS 1960-2021, update 2023 (from the file name)",
    "license": "attribution required (CPDS terms; not verified)",
    "original_source_files": ["Political partisanship/cpds-1960-2021-update-2023 (political parties)_pol.xlsx"],
    "from_data2": "cpds", "source_label": "cpds-1960-2021-update-2023 (political parties)_pol.xlsx",
}
OECD_EARN_COMMON = {
    "source": "OECD",
    "source_organization": "OECD (OECD.Stat export)",
    "source_url": "https://data-explorer.oecd.org/",
    "source_version": "OECD.Stat export 'Decile ratios of gross earnings', extracted 2024-05-27",
    "license": OECD_LICENCE, "from_data2": "earnings", "source_label": "earnings dispersion.xlsx",
    "original_source_files": ["Рынок труда/earnings dispersion.xlsx"],
}
SWIID_DEF = ("Estimated absolute redistribution: the number of Gini-index points by which market-income inequality is "
             "reduced by taxes and transfers, the difference between the market-income Gini and the disposable-income "
             "Gini (SWIID).")
WID_COMMON = {
    "source": "WID",
    "source_organization": "World Inequality Database (WID.world)",
    "source_url": "https://wid.world/",
    "source_version": "WID download of 28 January 2026 (DownloadInfo sheet of the file)",
    "license": "attribution required (WID terms; not verified)",
    "original_source_files": ["Неравенство/World inequality database/WID_Data_28012026-143402.xlsx"],
    "from_data2": "wid", "source_label": "WID_Data_28012026-143402.xlsx",
}
_WID_PRE = ("Pre-tax national income is the sum of all pre-tax personal income flows accruing to the owners of the "
            "production factors, labor and capital, before taking into account the operation of the tax/transfer "
            "system, but after taking into account the operation of the pension system. Adults, equal-split.")
WID_NOTE = "From the Metadata sheet of the author's WID file (variable sptinc, pre-tax national income share)."
ICTWSS_CENTRAL_DEF = (
    "Central is a summary index of the degree of centralisation of collective bargaining. Starting with the code for the "
    "dominant level of bargaining, Central takes three additional elements into account: the incidence of and control "
    "over additional bargaining at enterprise level (rAEB, rescaled to a 3-level measure so that it is the same as WSSA "
    "and OCG by combining codes 1 and 2); the “space” that central or sectoral agreements assign, delegate or allow for "
    "such additional bargaining to take place (WSSA); and the degree to which agreements can be perforated through the "
    "use of “opening clauses” (OCG). In formal terms: Central = Level - (rAEB*2+WSSA+OCG)/8.")
KOF_COMMON = {
    "source": "KOF",
    "source_organization": "KOF Swiss Economic Institute, ETH Zurich (KOF Globalisation Index)",
    "source_url": "https://kof.ethz.ch/en/forecasts-and-indicators/indicators/kof-globalisation-index.html",
    "source_version": "2023 KOF Globalisation Index (file KOFGI_2023_public.xlsx), data 1970-2021",
    "license": "attribution required (KOF terms; not verified)",
    "original_source_files": ["Datasets/2023_KOFGI_globalization_index/KOFGI_2023_public.xlsx"],
    "from_data2": "kof", "source_label": "KOFGI_2023_public.xlsx",
}

SPECS = [
    # ---------------- Health ----------------
    _wb("Health", "SH.DYN.MORT", "wbapi", "per 1,000 live births", "level", [0, 1000], "Health", "welfare state"),
    _wb("Health", "SH.MED.PHYS.ZS", "wbapi", "per 1,000 people", "level", [0, 20], "Health", "welfare state"),
    _wb("Health", "SH.MED.BEDS.ZS", "wbapi", "per 1,000 people", "level", [0, 50], "Health", "welfare state"),
    _wb("Health", "SH.MED.NUMW.P3", "wdi", "per 1,000 people", "level", [0, 100], "Health", "welfare state"),
    _wb("Health", "SH.IMM.MEAS", "wbapi", "% of children ages 12-23 months", "relative", [0, 100], "Health", "welfare state"),
    _wb("Health", "SH.XPD.CHEX.PP.CD", "wbapi", "current international $ (PPP) per person", "level", [0, 30000], "Health", "welfare state"),
    _wb("Health", "SH.XPD.GHED.GE.ZS", "wdi", "% of general government expenditure", "relative", [0, 100], "Health", "welfare state"),
    _wb("Health", "SH.DYN.NCOM.ZS", "wdi", "% of 30-year-olds", "relative", [0, 100], "Health", "welfare state"),
    # ---------------- Inequality and poverty ----------------
    _wb("Inequality and poverty", "SI.DST.10TH.10", "wbapi", "% of income or consumption", "relative", [0, 100], "Inequality", "welfare state",
        source="World Bank, Poverty and Inequality Platform"),
    _wb("Inequality and poverty", "SI.DST.FRST.20", "wbapi", "% of income or consumption", "relative", [0, 100], "Inequality", "welfare state",
        source="World Bank, Poverty and Inequality Platform"),
    _wb("Inequality and poverty", "SI.POV.UMIC", "wbapi", "% of population", "relative", [0, 100], "Inequality", "welfare state",
        source="World Bank, Poverty and Inequality Platform"),
    {"block": "Inequality and poverty", "code": "abs_red", "name": "Absolute redistribution (SWIID)", "section": "Inequality",
     "group": "welfare state", "level": "extended", "catalog_source": "SWIID",
     "cfg": {"source_organization": "Solt (2020), Standardized World Income Inequality Database (SWIID)",
             "source_url": "https://fsolt.org/swiid/", "source_version": "SWIID 9.8 (December 2024)",
             "license": "attribution required (license not verified)",
             "unit": "Gini points", "type": "index", "unit_verified": True, "unit_note": "",
             "definition": SWIID_DEF,
             "definition_note": "From the SWIID 9.8 documentation (R_swiid.pdf in the author's SWIID files); the summary file gives the mean estimate.",
             "valid_range": [0, 100], "from_data2": "swiid", "source_label": "swiid9_8_summary.csv",
             "original_source_files": ["Неравенство/dataverse_files/swiid9_8/swiid9_8/swiid9_8_summary.csv"]}},
    {"block": "Inequality and poverty", "code": "WID_top1", "name": "Top 1% share of pre-tax national income (WID)",
     "section": "Income & Wealth", "group": "political economy", "level": "extended", "catalog_source": "WID",
     "cfg": {**WID_COMMON, "unit": "% of pre-tax national income", "type": "relative", "unit_verified": True,
             "unit_note": CONVERTED.strip(),
             "definition": "Pre-tax national income share held by the top 1% (p99p100). " + _WID_PRE,
             "definition_note": WID_NOTE, "valid_range": [0, 100], "d2_column": ("sptinc", "p99p100", "z")}},
    {"block": "Inequality and poverty", "code": "WID_bot50", "name": "Bottom 50% share of pre-tax national income (WID)",
     "section": "Income & Wealth", "group": "political economy", "level": "extended", "catalog_source": "WID",
     "cfg": {**WID_COMMON, "unit": "% of pre-tax national income", "type": "relative", "unit_verified": True,
             "unit_note": CONVERTED.strip(),
             "definition": "Pre-tax national income share held by the bottom 50% (p0p50). " + _WID_PRE,
             "definition_note": WID_NOTE, "valid_range": [0, 100], "d2_column": ("sptinc", "p0p50", "z")}},
    # ---------------- Social protection ----------------
    {"block": "Social protection", "code": "uduratio", "name": "Unemployment benefit duration (weeks)", "section": "Unemployment",
     "group": "welfare state", "level": "extended", "catalog_source": "SIED",
     "cfg": {**SIED_COMMON, "unit": "weeks", "type": "level", "unit_verified": True, "unit_note": "",
             "definition": ("Unemployment, duration. Amount of weeks during which unemployment benefit is payable to single "
                            "industrial worker with work record as detailed in general information (indefinite duration "
                            "maximised at 1,820 weeks, or 35 years)."),
             "definition_note": "From the SIED codebook. Unlimited duration (coded 1820 weeks in the source) is not shown.",
             "valid_range": [0, 300], "d2_column": "uduratio"}},
    {"block": "Social protection", "code": "uwaiting", "name": "Unemployment benefit waiting days", "section": "Unemployment",
     "group": "welfare state", "level": "extended", "catalog_source": "SIED",
     "cfg": {**SIED_COMMON, "unit": "days", "type": "level", "unit_verified": True, "unit_note": "",
             "definition": ("Unemployment, waiting days. Number of statutory administrative days of the waiting period for "
                            "unemployment insurance before benefits are paid."),
             "valid_range": [0, 365], "d2_column": "uwaiting"}},
    {"block": "Social protection", "code": "az2inds", "name": "Accident benefit net replacement rate, single worker (average of 1 and 26 weeks)",
     "section": "Sick", "group": "welfare state", "level": "extended", "catalog_source": "SIED",
     "cfg": {**SIED_COMMON, "unit": "%", "type": "relative", "unit_verified": False, "unit_note": SIED_RR_NOTE,
             "definition": ("Accident, net average production worker replacement rate, single person: average of the first "
                            "week after waiting days and 26 weeks with benefits, in percent. az2inds = (a1stners + azrr26si) / 2."),
             "valid_range": [0, 150], "d2_column": "az2inds"}},
    {"block": "Social protection", "code": "px2indst", "name": "Pension net replacement rate, average of single person and two-person family",
     "section": "Pensions", "group": "welfare state", "level": "extended", "catalog_source": "SIED",
     "cfg": {**SIED_COMMON, "unit": "%", "type": "relative", "unit_verified": False, "unit_note": SIED_RR_NOTE,
             "definition": ("Pension, net average production worker replacement rate: index measuring the average net "
                            "replacement rate for old-age pensions for a single person and a two-person family, "
                            "px2indst = (pnerswsi + pnerswco) / 2."),
             "valid_range": [0, 150], "d2_column": "px2indst"}},
    {"block": "Social protection", "code": "SK_COV", "name": "Sickness insurance coverage", "section": "Sick",
     "group": "welfare state", "level": "extended", "catalog_source": "CWEP",
     "cfg": {**CWEP_COMMON, "unit": "% of labor force", "type": "relative", "unit_verified": False,
             "unit_note": CONVERTED + "Not verified against the primary source's documentation.",
             "definition": "Coverage: percentage of the labor force insured for sickpay.",
             "definition_note": "Text from the Variables sheet of the CWEP file.",
             "valid_range": [0, 100], "d2_column": "SK_COV"}},
    _wb("Social protection", "per_allsp.cov_pop_tot", "wbapi", "% of population", "relative", [0, 100], "Social policy", "welfare state",
        source="World Bank, ASPIRE"),
    _wb("Social protection", "per_si_allsi.cov_pop_tot", "wbapi", "% of population", "relative", [0, 100], "Social policy", "welfare state",
        source="World Bank, ASPIRE"),
    _wb("Social protection", "per_sa_allsa.cov_pop_tot", "wbapi", "% of population", "relative", [0, 100], "Social policy", "welfare state",
        source="World Bank, ASPIRE"),
    _wb("Social protection", "per_lm_alllm.cov_pop_tot", "wbapi", "% of population", "relative", [0, 100], "Unemployment", "welfare state",
        source="World Bank, ASPIRE"),
    # ---------------- Labour market and wages ----------------
    {"block": "Labour market and wages", "code": "Wage9to1", "name": "Earnings dispersion, 9th to 1st decile", "section": "Wages",
     "group": "political economy", "level": "extended", "catalog_source": "OECD",
     "cfg": {**OECD_EARN_COMMON, "unit": "ratio (P90/P10)", "type": "relative", "unit_verified": False,
             "unit_note": "Interdecile ratio P90/P10 from the export's unit row; all persons. Not verified against OECD.",
             "definition": "Decile ratios of gross earnings: 9th decile to 1st decile, interdecile ratio P90/P10, all persons.",
             "definition_note": "From the export sheets of the author's file earnings dispersion.xlsx.",
             "valid_range": [1, 20], "d2_column": "Wage9to1"}},
    {"block": "Labour market and wages", "code": "Wage5to1", "name": "Earnings dispersion, 5th to 1st decile", "section": "Wages",
     "group": "political economy", "level": "extended", "catalog_source": "OECD",
     "cfg": {**OECD_EARN_COMMON, "unit": "ratio (P50/P10)", "type": "relative", "unit_verified": False,
             "unit_note": "Interdecile ratio P50/P10 from the export's unit row; all persons. Not verified against OECD.",
             "definition": "Decile ratios of gross earnings: 5th decile (the median) to 1st decile, interdecile ratio P50/P10, all persons.",
             "definition_note": "From the export sheets of the author's file earnings dispersion.xlsx.",
             "valid_range": [1, 10], "d2_column": "Wage5to1"}},
    {"block": "Labour market and wages", "code": "Tenure_av", "name": "Average job tenure, dependent employment, ages 25-54", "section": "Labour",
     "group": "political economy", "level": "extended", "catalog_source": "OECD",
     "cfg": {"source": "OECD", "source_organization": "OECD, Employment by job tenure intervals - average job tenure",
             "source_url": "https://data-explorer.oecd.org/", "source_version": "OECD data explorer table, last updated 9 July 2024 (Overview sheet of the file)",
             "license": OECD_LICENCE, "unit": "years", "type": "level", "unit_verified": True, "unit_note": "",
             "definition": ("Average job tenure of workers: the length of time workers have been in their current or main job "
                            "or with their current employer, in years. Measure: dependent employment tenure; age: from 25 to 54 years."),
             "definition_note": "From the Overview sheet of the author's file average_job_tenure.xlsx.",
             "valid_range": [0, 40], "from_data2": "tenure", "source_label": "average_job_tenure.xlsx",
             "original_source_files": ["Координация/average_job_tenure.xlsx"],
             "d2_column": "Tenure_av"}},
    _wb("Labour market and wages", "SL.TLF.PART.ZS", "wb_labour", "% of total employment", "relative", [0, 100], "Labour", "political economy"),
    _wb("Labour market and wages", "SL.EMP.SELF.ZS", "wb_labour", "% of total employment", "relative", [0, 100], "Labour", "political economy"),
    _wb("Labour market and wages", "SL.TLF.CACT.FM.ZS", "wb_labour", "%", "relative", [0, 150], "Labour", "political economy"),
    # ---------------- Politics and institutions ----------------
    _wb("Politics and institutions", "GOV_WGI_VA_EST", "wbapi", "index, approx. -2.5 to 2.5", "index", [-3, 3], "Institutions",
        wdi="VA.EST", source="World Bank, Worldwide Governance Indicators"),
    _wb("Politics and institutions", "GOV_WGI_PV_EST", "wbapi", "index, approx. -2.5 to 2.5", "index", [-3, 3], "Institutions",
        wdi="PV.EST", source="World Bank, Worldwide Governance Indicators"),
    _wb("Politics and institutions", "GOV_WGI_RQ_EST", "wbapi", "index, approx. -2.5 to 2.5", "index", [-3, 3], "Institutions",
        wdi="RQ.EST", source="World Bank, Worldwide Governance Indicators"),
    _wb("Politics and institutions", "GOV_WGI_RL_EST", "wbapi", "index, approx. -2.5 to 2.5", "index", [-3, 3], "Institutions",
        wdi="RL.EST", source="World Bank, Worldwide Governance Indicators"),
    _wb("Politics and institutions", "GOV_WGI_CC_EST", "wbapi", "index, approx. -2.5 to 2.5", "index", [-3, 3], "Institutions",
        wdi="CC.EST", source="World Bank, Worldwide Governance Indicators"),
    {"block": "Politics and institutions", "code": "gov_left1", "name": "Left parties' share of cabinet posts", "section": "Politics",
     "group": "political economy", "level": "extended", "catalog_source": "CPDS",
     "cfg": {**CPDS_COMMON, "unit": "% of cabinet posts", "type": "relative", "unit_verified": True, "unit_note": "",
             "definition": ("Government composition: cabinet posts of social democratic and other left parties in percentage of "
                            "total cabinet posts. Weighted by the number of days in office in a given year."),
             "definition_note": "From the variable description sheet of the author's CPDS file.",
             "valid_range": [0, 100], "d2_column": "gov_left1"}},
    {"block": "Politics and institutions", "code": "gov_right1", "name": "Right parties' share of cabinet posts", "section": "Politics",
     "group": "political economy", "level": "extended", "catalog_source": "CPDS",
     "cfg": {**CPDS_COMMON, "unit": "% of cabinet posts", "type": "relative", "unit_verified": True, "unit_note": "",
             "definition": ("Government composition: cabinet posts of right-wing parties in percentage of total cabinet posts. "
                            "Weighted by the number of days in office in a given year."),
             "definition_note": "From the variable description sheet of the author's CPDS file.",
             "valid_range": [0, 100], "d2_column": "gov_right1"}},
    {"block": "Politics and institutions", "code": "Central", "name": "Centralisation of collective bargaining (summary index)", "section": "Coordination",
     "group": "political economy", "level": "extended", "catalog_source": "ICTWSS",
     "cfg": {"source": "ICTWSS", "source_organization": "OECD/AIAS ICTWSS database (Visser, University of Amsterdam, AIAS)",
             "source_url": "https://www.oecd.org/employment/ictwss-database.htm",
             "source_version": "ICTWSS, author's file Centralisation.xlsx; version not recorded in the file",
             "license": ICTWSS_LICENCE, "unit": "index, 0-5", "type": "index", "unit_verified": False,
             "unit_note": "The scale limits are inferred from the components (Level 1-5); not stated in the definition text.",
             "definition": ICTWSS_CENTRAL_DEF, "definition_note": "Text from the definitions sheet of the author's file Centralisation.xlsx.",
             "valid_range": [0, 5], "from_data2": "central", "source_label": "Centralisation.xlsx",
             "original_source_files": ["Координация/Centralisation.xlsx"], "d2_column": "Central"}},
    # ---------------- Public finance and taxes ----------------
    _wb("Public finance and taxes", "GC.TAX.YPKG.RV.ZS", "wb_econ", "% of revenue", "relative", [-5, 100], "Taxes", "political economy"),
    _wb("Public finance and taxes", "GC.TAX.GSRV.RV.ZS", "wb_econ", "% of revenue", "relative", [0, 100], "Taxes", "political economy"),
    _wb("Public finance and taxes", "GC.REV.SOCL.ZS", "wdi", "% of revenue", "relative", [0, 100], "Public Finances", "political economy"),
    _wb("Public finance and taxes", "GC.XPN.TRFT.ZS", "wdi", "% of expense", "relative", [0, 100], "Public Finances", "political economy"),
    _wb("Public finance and taxes", "GC.NLD.TOTL.GD.ZS", "wb_econ", "% of GDP", "relative", [-100, 100], "Public Finances", "political economy"),
    _wb("Public finance and taxes", "GC.DOD.TOTL.GD.ZS", "wdi", "% of GDP", "relative", [0, 1000], "Public Finances", "political economy"),
    _wb("Public finance and taxes", "NE.CON.GOVT.ZS", "wb_econ", "% of GDP", "relative", [0, 100], "Public Finances", "political economy"),
    # ---------------- Economy and population ----------------
    _wb("Economy and population", "NY.GDP.MKTP.KD.ZG", "wb_econ", "% per year", "relative", [-100, 200], "Economy", "political economy", level="core"),
    _wb("Economy and population", "FP.CPI.TOTL.ZG", "wdi", "% per year", "relative", [-50, 10000], "Economy", "political economy"),
    _wb("Economy and population", "NE.TRD.GNFS.ZS", "wb_econ", "% of GDP", "relative", [0, 1000], "Economy", "political economy"),
    _wb("Economy and population", "NV.IND.MANF.ZS", "wb_econ", "% of GDP", "relative", [0, 100], "Economy", "political economy"),
    _wb("Economy and population", "SP.DYN.TFRT.IN", "wdi", "births per woman", "level", [0, 10], "Demography", "political economy"),
    _wb("Economy and population", "SP.URB.TOTL.IN.ZS", "wb_pop", "% of total population", "relative", [0, 100], "Population", "political economy"),
    _wb("Economy and population", "SP.POP.DPND.YG", "wb_pop", "% of working-age population", "relative", [0, 200], "Population", "political economy"),
    {"block": "Economy and population", "code": "KOFGI", "name": "KOF Globalisation Index, overall", "section": "Economy",
     "group": "political economy", "level": "extended", "catalog_source": "KOF",
     "cfg": {**KOF_COMMON, "unit": "index, 1-100", "type": "index", "unit_verified": True,
             "unit_note": "Each underlying variable is normalised to a scale from 1 to 100 (panel normalisation).",
             "definition": ("The overall KOF Globalisation Index is calculated as the average of the de facto and the de jure "
                            "Globalisation Index; it combines economic, social and political dimensions of globalisation. "
                            "Weights come from principal components analysis on a 10-year rolling window."),
             "definition_note": "From the 2023 KOF method description (KOFGI_2023_method.pdf).",
             "valid_range": [0, 100], "d2_column": "KOFGI"}},
]

OTHER_SERIES = {spec["code"]: spec["cfg"] for spec in SPECS}
# Столбец источника для чтения: d2_column, иначе сам код.
if len(OTHER_SERIES) != len(SPECS):
    raise ValueError("data2_series: повторяющийся код")
