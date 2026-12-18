"""Ряды из файлов автора (не из Всемирного банка): настройки и чтение.

Источник — data/raw/welfare_df.csv (в Git не входит). Берём только исходные столбцы.
Два ряда (sch_types, age_sel) читаются из tracking_t_all.xlsx (SPEC §3): в welfare_df есть только их
производные копии с суффиксом «-», где пропуски заполнены.
Пять рядов о поддержке студентов и плате за обучение (2020) читаются из fin_all.xlsx (SPEC §3).
При чтении значения не меняются: пустая ячейка = пропуск (года в файле просто нет), ноль остаётся нулём.
Правки (проценты, нули-заглушки, дополнение SWIID) делает apply_corrections по author_corrections.py.
"""

import csv
import hashlib

from author_corrections import (SENTINEL_VALUES, KNOWN_SOURCE_ERRORS, KNOWN_SOURCE_ERRORS_NOTE, SCALE, SCALE_DECIMALS, SCALE_NOTE, SWIID_DEFINITION_NOTE, SWIID_DEFINITIONS,
                                SWIID_FILE, SWIID_FILL_CODES, SWIID_FILL_COUNTRIES, SWIID_FILL_NOTE)
from read_pisa22 import files_sha256, read_pisa22
import data2_read
import data2_series
from read_xlsx import read_sheet
from wb_config import COUNTRIES, ROOT

AUTHOR_FILE = ROOT / "data/raw/welfare_df.csv"
TRACKING_FILE = ROOT / "data/raw/Образование/Трекинг/tracking_t_all.xlsx"
FIN_FILE = ROOT / "data/raw/Образование/Модели финансирования/fin_all.xlsx"
CATALOG = ROOT / "docs/catalog_key.csv"

# Формулировки, сверенные с условиями использования источников (декабрь 2026).
# Только у них license_verified = True; остальные на сайте помечаются «[not verified]».
ESS_LICENCE = "CC BY-NC-SA 4.0 (ESS data); derived series are shared under the same licence"
UIS_LICENCE = "CC BY-SA 4.0 (UIS Data Browser terms)"
OECD_LICENCE = "OECD terms: free use with attribution; third-party data may carry additional terms (see OECD metadata)"
ICTWSS_LICENCE = "free access; attribution required"
CHECKED_LICENCES = {ESS_LICENCE, UIS_LICENCE, OECD_LICENCE, ICTWSS_LICENCE, data2_series.WB_LICENCE}
assert data2_series.OECD_LICENCE == OECD_LICENCE and data2_series.ICTWSS_LICENCE == ICTWSS_LICENCE

# Пустая ячейка и явные метки «нет данных». Любой другой нечисловой текст — ошибка, а не пропуск.
MISSING_MARKS = {"", "NA", "N/A", "NaN", "nan", "..", "-"}

OECD_DEFINITION = "Social expenditure (SOCX). In percentage of Gross Domestic Product. Public."
OECD_DEFINITION_NOTE = (
    "Text from the Definitions sheet of the author's file; the same text is given for total, "
    "cash and in-kind expenditure, so it does not tell them apart.")
SWIID_COMMON = {
    "source_organization": "Solt (2020), Standardized World Income Inequality Database (SWIID)",
    "source_url": "https://fsolt.org/swiid/",
    "source_version": "SWIID 9.8 (December 2024)",
    "license": "attribution required (license not verified)",
    "definition_note": SWIID_DEFINITION_NOTE,
    "unit_note": "",
}
OECD_COMMON = {
    "source_organization": "OECD Social Expenditure Database (SOCX)",
    "source_url": "https://www.oecd.org/en/data/datasets/social-expenditure-database-socx.html",
    "source_version": "not recorded in the file",
    "license": OECD_LICENCE,
    "definition": OECD_DEFINITION,
    "definition_note": OECD_DEFINITION_NOTE,
}

# ---- Вторая порция: общие поля и определения (тексты взяты из файлов автора, не придуманы) ----
ORDINAL_UNIT_NOTE = ("Ordinal scale: integers 1 to 5 only (checked in the author's file); the distance between steps is not "
                     "a real quantity, so mean, SD, correlation and transformations are off.")
CPDS_COMMON = {
    "source_organization": "Comparative Political Data Set (CPDS)",
    "source_url": "https://www.cpds-data.org/",
    "source_version": "CPDS 1960-2021, update 2023 (from the file name)",
    "license": "attribution required (CPDS terms; not verified)",
    "original_source_files": ["Political partisanship/cpds-1960-2021-update-2023 (political parties)_pol.xlsx"],
}
GOV_PARTY_DEFINITION = (
    "Cabinet composition (Schmidt index): (1) hegemony of right-wing (and centre) parties; (2) dominance of "
    "right-wing (and centre) parties; (3) balance of power between left and right; (4) dominance of "
    "social-democratic and other left parties; (5) hegemony of social-democratic and other left parties. "
    "Missing in the source: Bulgaria 1993/94, Italy 2012, Romania 2015/16.")
CPDS_DEFINITION_NOTE = "From the variable description sheet of the author's CPDS file."
ICTWSS_COMMON = {
    "source_organization": "OECD/AIAS ICTWSS database (Visser, University of Amsterdam, AIAS)",
    "source_url": "https://www.oecd.org/employment/ictwss-database.htm",
    "source_version": "OECD/AIAS ICTWSS v1.1 (from the file name OECD-AIAS-ICTWSS_v1.1.xlsx)",
    "license": ICTWSS_LICENCE,
    "original_source_files": ["Координация/OECD-AIAS-ICTWSS_v1.1.xlsx"],
}
ICTWSS_DIFFERENCE_NOTE = ("Values partly differ from OECD/AIAS ICTWSS v1.1 (Belgium, Colombia, Chile, India, Romania); "
                          "the reason is being clarified with the author.")
ICTWSS_DEFINITION_NOTE = ("Text from the Definitions in the author's files (docs/indicator_sources.csv). The author's file "
                          "differs from ICTWSS v1.1 for some countries.")
LEVEL_DEFINITION = (
    "The predominant level at which wage bargaining takes place (in terms of coverage of employees). 5 = wage "
    "bargaining predominantly takes place at the central or cross-industry level; 4 = wage bargaining intermediates "
    "or alternates between the central and industry level; 3 = wage bargaining predominantly takes place at the "
    "sector or industry level; 2 = wage bargaining intermediates or alternates between the sector and enterprise "
    "level; 1 = bargaining predominantly takes place at the company or enterprise level.")
COORD_DEFINITION = (
    "Coordination of wage-setting. 5 = binding norms regarding maximum or minimum wage rates or wage increases "
    "(centralized bargaining by the central union and employers' associations, or unilateral government imposition "
    "of a wage schedule/freeze); 4 = non-binding norms and/or guidelines issued by the government or the central "
    "union and employers' associations, or an extensive, regularized pattern setting with high union concentration "
    "and authority; 3 = procedural negotiation guidelines (e.g. a wage demand formula relating to productivity or "
    "inflation), or arbitration awards, or a not yet regularized pattern setting with medium union concentration; "
    "2 = some coordination based on pattern setting by major companies or sectors, public-sector wage policy, "
    "judicial awards or minimum wage policy; 1 = fragmented wage bargaining, largely confined to individual firms "
    "or plants, no coordination.")
OECD_STAT_COMMON = {
    "source_organization": "OECD (OECD.Stat export)",
    "source_url": "https://data-explorer.oecd.org/",
    "source_version": "OECD.Stat export, date not recorded (link is the general OECD data portal; exact dataset page not recorded in the files)",
    "license": OECD_LICENCE,
}
VARIABLES_SHEET_NOTE = "From the Variables sheet of the author's file Coordination_turn.xlsm."
TU_DENS_DEFINITION = (
    "Trade union density: the number of net union members (excluding those who are not in the labour force, "
    "unemployed and self-employed) as a proportion of the number of employees.")
BARG_DEFINITION = (
    "Collective bargaining coverage: the adjusted collective bargaining coverage rate is the number of employees "
    "covered by a collective agreement in force as a proportion of the number of eligible employees (the total "
    "number of employees minus those legally excluded from the right to bargain).")
WAGE9TO5_DEFINITION = (
    "Decile ratios of gross earnings: 9th decile to 5th decile (the median), interdecile ratio P90/P50, all persons.")
TURN12_DEFINITION = (
    "Employment by job tenure intervals (frequency): share of workers aged 25-54 whose job tenure is shorter than "
    "12 months. Job tenure is the length of time workers have been with their current employer.")
STRICT_DEFINITION = (
    "Strictness of employment protection: individual and collective dismissals (regular contracts), OECD "
    "synthetic indicator of the strictness of regulation on dismissals; regulation in force on 1 January. The "
    "author's composite: version 4 where available, otherwise version 3, then 2, then 1.")
STRICT_DEFINITION_NOTE = ("Text from the author's file strict_employment.xlsx; the composite rule is from the author's "
                          "notebook (cells that build strict_v5). Versions are not fully comparable: version 1 does not "
                          "cover collective dismissals.")
LCT_DEFINITION = (
    "Author's labour-market coordination index. Scores of the first factor from a factor analysis (principal method) "
    "of three series: Level (level of wage bargaining, 1-5), Coord (coordination of wage-setting, 1-5) and "
    "turn_25-54 (OECD share of workers aged 25-54 with job tenure under 12 months; a series that is not published "
    "here), computed only for country-years where all three are present, then rescaled to 0-1 by (score - min) / "
    "(max - min) over the sample. Index values depend on the author's sample.")
LCT_DEFINITION_NOTE = (
    "Author's index; per the author's notes (docs/SPEC.md) gaps in the input series were filled. The notebook cell "
    "that computes the index fits the unsuffixed columns Level, Coord, turn_25-54; which gap-filling reached them is "
    "not visible in the code. Source: Welfare_.ipynb.")

# код: настройки. Единицы и типы назначены вручную (в файле их нет); name, block, source — из catalog_key.csv.
# Тип: relative — доля или отношение, level — уровень, index — индекс.
AUTHOR_SERIES = {
    "gini_disp": {**SWIID_COMMON, "definition": SWIID_DEFINITIONS["gini_disp"], "unit": "Gini index, 0-100", "type": "index", "unit_verified": True},
    "gini_mkt": {**SWIID_COMMON, "definition": SWIID_DEFINITIONS["gini_mkt"], "unit": "Gini index, 0-100", "type": "index", "unit_verified": True},
    "rel_red": {**SWIID_COMMON, "definition": SWIID_DEFINITIONS["rel_red"], "unit": "% of market-income Gini", "type": "relative", "unit_verified": True},
    "Pub_SocExP_Total": {
        **OECD_COMMON, "unit": "% of GDP", "type": "relative", "unit_verified": False,
        "unit_note": ("converted from fraction ×100: values in the author's file are fractions of GDP "
                      "(the author's notebook divided the OECD percentages by 100); multiplied by 100 here "
                      "to match Pub_SocExP_Cash. Not verified against OECD.")},
    "Pub_SocExP_Cash": {
        **OECD_COMMON, "unit": "% of GDP", "type": "relative", "unit_verified": False,
        "unit_note": ("Unit taken from the Definitions text; the values (0 to about 22) fit percent of GDP. "
                      "Not verified against OECD.")},
    # ---- Вторая порция (ветка data-batch-2). Единственный пересчёт — barg ×100 (author_corrections.py). ----
    "gov_party": {
        **CPDS_COMMON, "unit": "scale 1-5", "type": "ordinal", "unit_verified": True, "valid_range": [1, 5],
        "unit_note": ORDINAL_UNIT_NOTE, "definition": GOV_PARTY_DEFINITION, "definition_note": CPDS_DEFINITION_NOTE},
    "Coord": {
        **ICTWSS_COMMON, "unit": "scale 1-5", "type": "ordinal", "unit_verified": True, "valid_range": [1, 5],
        "unit_note": ORDINAL_UNIT_NOTE, "definition": COORD_DEFINITION, "definition_note": ICTWSS_DEFINITION_NOTE,
        "note": ICTWSS_DIFFERENCE_NOTE},
    "Level": {
        **ICTWSS_COMMON, "unit": "scale 1-5", "type": "ordinal", "unit_verified": True, "valid_range": [1, 5],
        "unit_note": ORDINAL_UNIT_NOTE, "definition": LEVEL_DEFINITION, "definition_note": ICTWSS_DEFINITION_NOTE,
        "note": ICTWSS_DIFFERENCE_NOTE},
    "tu_dens": {
        **OECD_STAT_COMMON, "unit": "% of employees", "type": "relative", "unit_verified": False,
        "unit_note": "Values are percent (4.5 to 93.9). Not verified against OECD.",
        "definition": TU_DENS_DEFINITION, "definition_note": VARIABLES_SHEET_NOTE,
        "original_source_files": ["Координация/Coordination_turn.xlsm", "Координация/trade_un.xlsm"]},
    "barg": {
        **OECD_STAT_COMMON, "unit": "% of employees", "type": "relative", "unit_verified": False,
        "unit_note": "converted from fraction ×100",
        "definition": BARG_DEFINITION, "definition_note": VARIABLES_SHEET_NOTE,
        "original_source_files": ["Координация/Coordination_turn.xlsm"]},
    "coordination_index_LCT": {
        "source_organization": "Author's index (computed in the author's notebook Welfare_.ipynb)",
        "source_url": "https://www.oecd.org/employment/ictwss-database.htm",
        "source_version": "Computed from Level, Coord (OECD/AIAS ICTWSS v1.1) and turn_25-54 (OECD); date not recorded",
        "license": "attribution required (inputs: OECD/AIAS ICTWSS and OECD; not verified)",
        "unit": "index, 0-1", "type": "index", "unit_verified": False,
        "unit_note": "Min-max rescaled to 0-1 over the whole sample: 0 is the lowest and 1 the highest score in the author's sample.",
        "definition": LCT_DEFINITION, "definition_note": LCT_DEFINITION_NOTE,
        "author_index": True, "inputs_gap_filled": True,
        "derived_from": ["Level", "Coord", "turn_25-54"],
        "original_source_files": []},
    "Wage9to5": {
        **OECD_STAT_COMMON, "source_version": "OECD.Stat export 'Decile ratios of gross earnings', extracted 2024-05-27",
        "unit": "ratio (P90/P50)", "type": "relative", "unit_verified": False,
        "unit_note": "Interdecile ratio P90/P50 from the export's unit row; all persons. Not verified against OECD.",
        "definition": WAGE9TO5_DEFINITION, "definition_note": "From the export sheets of the author's file earnings dispersion.xlsx.",
        "original_source_files": ["Рынок труда/earnings dispersion.xlsx"]},
    "turn12_25-54": {
        **OECD_STAT_COMMON, "source_version": "OECD.Stat table 'Employment by job tenure intervals - frequency', last updated 2024-07-09",
        "unit": "% of employed aged 25-54", "type": "relative", "unit_verified": False,
        "unit_note": ("The source gives 'percentage of population in the same subgroup'; read here as the share of employed "
                      "aged 25-54. Not verified against OECD."),
        "definition": TURN12_DEFINITION, "definition_note": "From the Overview sheet of the author's file turnover_less than 12 months.xlsx.",
        "original_source_files": ["Координация/turnover_less than 12 months.xlsx"]},
    "strict_v5": {
        **OECD_STAT_COMMON, "source_organization": "OECD Employment Protection Legislation indicators (EPL)",
        "source_version": "Composite of OECD EPL versions 4, 3, 2, 1 (author's file strict_employment.xlsx)",
        "unit": "index (0 = least strict, 6 = most strict)", "type": "index", "unit_verified": False,
        "unit_note": ("Values 0.09 to 5.0 in the file. The 0-6 scale is the usual OECD EPL range, not stated in the author's "
                      "files; not verified."),
        "definition": STRICT_DEFINITION, "definition_note": STRICT_DEFINITION_NOTE,
        "original_source_files": ["Защита труда/strict_employment.xlsx"]},
}

# ---- Третья порция: блок Education (ветка data-batch-3). Доли ter_attain переводятся в проценты. ----
UNVERIFIED = " Not verified against the primary source's documentation."
ESS_COMMON = {
    "source_organization": "European Social Survey (ESS); odds ratios computed by the author",
    "source_url": "https://www.europeansocialsurvey.org/",
    "license": ESS_LICENCE,
    "type": "relative", "unit": "odds ratio", "unit_verified": False,
}
ESS_WAVES_NOTE = (
    "The code that computes the odds ratios from ESS data, the ESS rounds used, the sample and the weights are not in "
    "the author's files or notebook. ")
ATTAIN_COMMON = {
    "source_organization": "OECD, Education at a Glance: adults' educational attainment distribution",
    "source_url": "https://data-explorer.oecd.org/",
    "source_version": "OECD export, 'Last updated: March 16, 2026' (Overview sheet of the author's file)",
    "license": "attribution required (OECD: free use with attribution unless third-party data is flagged)",
    "unit": "% of age group", "type": "relative", "unit_verified": False,
    "unit_note": ("converted from fraction ×100: the OECD export gives percent and the author's notebook divided it "
                  "by 100; multiplied by 100 here."),
    "definition_note": ("From the Overview sheet of the author's file OECD_attainment_25-34_35_44.xlsx "
                        "(unit there: percentage of population in the same sex and age)."),
    "original_source_files": ["Образование/attainment and enrolment/OECD_attainment_25-34_35_44.xlsx"],
}
PISA_COMMON = {
    "source_organization": "OECD PISA system-level data (compiled by the author)",
    "source_url": "https://www.oecd.org/en/about/programmes/pisa.html",
    "source_version": "PISA rounds 2003-2018 (author's file tracking_t_all.xlsx); export dates not recorded",
    "license": OECD_LICENCE,
    "type": "level", "unit_verified": False,
    "definition_note": ("Short label from docs/catalog_key.csv; no fuller definition found in the files. Values exist "
                        "only for PISA round years; no gap filling."),
    "original_source_files": ["Образование/Трекинг/tracking_t_all.xlsx"],
    "from_tracking_file": True,
}

AUTHOR_SERIES.update({
    "exp_ter_UIS": {
        "source_organization": "UNESCO Institute for Statistics (UIS)",
        # Дата — из самого файла выгрузки: «Data extracted on 09 Apr 2024 14:31 UTC (GMT) from UIS.Stat».
        "source": ("Source: UNESCO Institute for Statistics (UIS), https://data.uis.unesco.org/, "
                   "accessed 9 April 2024"),
        "source_url": "https://data.uis.unesco.org/",
        "source_version": "UIS.Stat export of 9 April 2024, 1975-2023",
        "license": UIS_LICENCE,
        "unit": "% of GDP", "type": "relative", "unit_verified": False,
        "unit_note": "Unit from the source file name; values are rounded to 2 decimals in the author's file." + UNVERIFIED,
        "definition": "Government expenditure on tertiary education as a percentage of GDP (%).",
        "definition_note": "Title of the author's UIS export file; no fuller definition found in the files.",
        "original_source_files": [
            "Образование/Expenditures/Government expenditure on tertiary education as a percentage of GDP (%)_1975-2023.xlsx"]},
    "ExpShare_5-8_gov": {
        "source_organization": "OECD (OECD.Stat export)",
        "source_url": "https://data-explorer.oecd.org/",
        "source_version": "OECD.Stat export, date not recorded",
        "license": "attribution required (OECD: free use with attribution unless third-party data is flagged)",
        "unit": "% (relative share)", "type": "relative", "unit_verified": False,
        "unit_note": "Called a relative share by the source.",
        "definition": ("Relative shares of public, private and international expenditure on educational institutions. "
                       "All expenditure types. Total tertiary education (ISCED2011 levels 5 to 8). General government."),
        "definition_note": "From the Variables sheet of the author's file education_expenditures_.xlsx.",
        "original_source_files": ["Образование/education_expenditures_.xlsx"]},
    "voc_perc": {
        "column": "voc_perc ",
        "source_organization": "Comparative Welfare States dataset (CWS), citing OECD Education at a Glance",
        "source_url": "https://doi.org/10.1787/19991487",
        "source_version": "CWS 2020 (from the file name CWS-data-2020 (5).xlsx)",
        "license": "attribution required (CWS terms; not verified)",
        "unit": "% of upper-secondary students", "type": "relative", "unit_verified": False,
        "unit_note": "Values are percent (0 to 76)." + UNVERIFIED,
        "definition": ("The percent of students enrolled in upper-secondary education who are in vocational or technical "
                       "programs (VET programs). VET allows individuals to proceed directly from education to a "
                       "profession without additional training or education."),
        "definition_note": ("From the author's Definitions/Variables sheets, which also say 'Missing: United States. "
                            "Years: 1996-2015'; the values in the file start in 1975."),
        "original_source_files": ["Datasets/CWS-data-2020 (5).xlsx"]},
    "sch_types": {
        **PISA_COMMON, "unit": "number of school types",
        "unit_note": "Count of school types or programmes." + UNVERIFIED,
        "definition": "Number of school types or programmes available to 15-year-olds."},
    "age_sel": {
        **PISA_COMMON, "unit": "age in years",
        "unit_note": "Age in years." + UNVERIFIED,
        "definition": "First age at selection in the education system."},
    "ter_attain_25_34": {
        **ATTAIN_COMMON, "definition": "Percentage of the population aged 25-34 with tertiary education."},
    "ter_attain_35_44": {
        **ATTAIN_COMMON, "definition": "Percentage of the population aged 35-44 with tertiary education."},
    "tracking_index": {
        "source_organization": "Author's index (computed in the author's notebook Welfare_.ipynb)",
        "source_url": "https://www.oecd.org/en/about/programmes/pisa.html",
        "source_version": "Computed from PISA system-level series; date not recorded",
        "license": "attribution required (inputs: OECD PISA system-level data; not verified)",
        "unit": "index, 0-1", "type": "index", "unit_verified": False, "valid_range": [0, 1],
        "unit_note": ("Continuous factor score rescaled by (score - min) / (max - min) over the author's sample: 0 is "
                      "the least and 1 the most tracked system in the sample. Not an ordinal scale."),
        "definition": (
            "Author's school tracking index. Scores of the first factor from a factor analysis (principal method) of "
            "three series: sch_types (number of school types or programmes available to 15-year-olds), age_sel (first "
            "age at selection, inverted as 17 - age) and track_share (a series from the author's database that is not "
            "published here), computed only for country-years where all three are present, then rescaled to 0-1."),
        "definition_note": (
            "Per the author's notes (docs/SPEC.md) gaps in the input series were filled. The notebook cell uses the "
            "columns track_share-, age_sel-, sch_types-; the code that fills them is not visible in the notebook, so "
            "which gaps were filled and how is not fully known. In the data, the sch_types- and age_sel- values for "
            "years between PISA rounds repeat the previous round (one year ahead). Source: Welfare_.ipynb."),
        "author_index": True, "inputs_gap_filled": True,
        "derived_from": ["sch_types", "age_sel", "track_share"],
        "original_source_files": []},
    "he_cohort_25_34": {
        **ESS_COMMON,
        "source_version": "author's file odds ratio ess_2534_corrected.xlsx; ESS rounds not recorded",
        "unit_note": "Odds ratio: 1 means equal odds; higher means a stronger link with parents' education.",
        "definition": (
            "Odds ratio of having higher education between people with and without at least one parent with tertiary "
            "education, age group 25-34. In the author's file the year is 4 years before the year of the sheet the "
            "value comes from (sheets 1996-2020, years 1992-2016), i.e. the year when the cohort was about 21-30."),
        "definition_note": (
            ESS_WAVES_NOTE + "Wording is assembled from the notebook comments and the Odds files' description sheet "
            "(which describes other age groups); the author has not confirmed it. The values of the last sheet (2018, "
            "year 2014) equal the 25-34 values of the separate ESS round 9 (2018) file."),
        "original_source_files": ["Образование/Odds/odds ratio ess_2534_corrected.xlsx"]},
    "he_odds_18-22": {
        **ESS_COMMON,
        "source_version": "author's file odds1822 with parents he_new.xlsx; ESS rounds not recorded",
        "unit_note": ("Odds ratio: 1 means equal odds. Three zeros in the author's file (Croatia 1994, Poland 1994 and "
                      "1995) are treated as gaps."),
        "definition": (
            "Odds ratio of higher education by whether at least one parent has higher education, assigned to the year "
            "when the cohort was aged 18-22 (per the notebook: measured on an older cohort 4 years later)."),
        "definition_note": (
            ESS_WAVES_NOTE + "The catalog title says 'enrolment'; the notebook heading says higher education of "
            "parents. The exact cohort and outcome need the author's confirmation."),
        "original_source_files": ["Образование/Odds/he_odds_18-22.xlsx",
                                  "Образование/Odds/odds1822 with parents he_new.xlsx"]},
})


# ---- Четвёртая порция: поддержка студентов и плата за обучение (ветка data-batch-4). pubaid_merged_ps_pc — в процентах. ----
FIN_DIR = "Образование/Модели финансирования/"
PUBAID_FILES = [FIN_DIR + "Исходники по фин поддержке студентов/stud_support_for merging.xlsx",
                FIN_DIR + "Financial Aid_EUROSTAT/FA_mln eur_EUROSTAT.xlsx",
                FIN_DIR + "Financial Aid_EUROSTAT/EXP_5-8_mln eur_EUROSTAT.xlsx"]
PUBAID_COMMON = {
    "source_organization": "OECD, Education at a Glance (2004-2010); Eurostat (2013-2022); merged by the author",
    "source_url": "https://ec.europa.eu/eurostat/",
    "source_version": ("OECD Education at a Glance 2007, 2009, 2011 and 2013 tables (data for 2004, 2006, 2008, 2010); "
                       "Eurostat public educational expenditure, ISCED 5-8, extracted 07/10/2025"),
    "license": "attribution required (OECD and Eurostat terms; not verified for these tables)",
    "type": "relative", "unit_verified": False,
}
PUBAID_RULE = (
    "Merge of two sources, no overlap in years: 2004, 2006, 2008 and 2010 from OECD Education at a Glance "
    "(column Total_pubaid: public grants and loans to students as % of total public expenditure on tertiary "
    "education); 2013-2022 from Eurostat (financial aid to students and households, general government, million "
    "euro, divided by total public expenditure on tertiary education, million euro, x 100). No data for 2011-2012. ")
SSFD_COMMON = {
    "source_organization": "SSFD (student support and fees database)",
    "source_url": "",
    "source_version": "SSFD.xlsx, rounds 2005, 2010, 2015, 2020, 2022; release date not recorded",
    "license": "attribution required (SSFD terms; not established)",
    "unit": "% of net average production worker wage", "type": "relative", "unit_verified": False,
    "original_source_files": ["Datasets/SSFD.xlsx"],
}
SSFD_NOTE = (
    "Text from the Definitions sheet of DATA_BASICS_CWS+GLOW+SSFD_CWEP.xlsx. Checked against SSFD.xlsx: the value "
    "is the average of the amounts for three model families (family work income 50%, 100% and 200% of APWW) divided "
    "by the net APWW at 100% (net52), x 100. The SSFD rows are labelled England, not United Kingdom; the author's "
    "file has no values for the United Kingdom.")
EAG_COMMON = {
    "source_organization": "OECD, Education at a Glance 2022, indicator C5",
    "source_url": "https://www.oecd.org/en/publications/education-at-a-glance-2022_3197152b-en.html",
    "source_version": "Education at a Glance 2022, tables C5.1 and C5.2 (version 1, 3 October 2022); data for 2019/20",
    "license": OECD_LICENCE,
    "unit_verified": False,
    "definition_note": ("From the variable list (sheet 2 of the author's fin_all.xlsx). The file labels the year 2020 "
                        "and describes 2019/20. England and the two Belgian communities are not countries of the set "
                        "of 72 and are not taken."),
    "original_source_files": [FIN_DIR + "fin_all.xlsx"],
    "from_fin_file": True,
}
EAG_AID = {**EAG_COMMON, "original_source_files": [FIN_DIR + "fin_all.xlsx", FIN_DIR + "loans_scholarships.xlsx"]}

AUTHOR_SERIES.update({
    "pubaid_merged": {
        **PUBAID_COMMON, "unit": "% of public tertiary expenditure",
        "unit_note": "Percent (not a share)." + UNVERIFIED,
        "definition": "Public student aid (grants and loans) as a share of public expenditure on tertiary education. "
                      + PUBAID_RULE.strip(),
        "definition_note": (
            "Rule reconstructed from the author's files (the notebook only loads a ready table) and checked cell by "
            "cell. The Eurostat part is total financial aid, which is not always equal to grants + loans. In the OECD "
            "tables a total can include only grants or only loans where the other is marked missing."),
        "derived_from": ["Total_pubaid (OECD)", "fa_mln / exp_mln (Eurostat)"],
        "original_source_files": PUBAID_FILES},
    "pubaid_merged_ps_pc": {
        **PUBAID_COMMON, "unit": "% of GDP per capita",
        "unit_note": "converted from fraction ×100: the author's file stores a share of GDP per capita." + UNVERIFIED,
        "definition": (
            "Public student aid per tertiary student, in percent of GDP per capita: pubaid_merged / 100 x public "
            "expenditure on tertiary education (UIS, share of GDP) x GDP (PPP) / number of tertiary students / GDP "
            "per capita (PPP) x 100. " + PUBAID_RULE.strip()),
        "definition_note": (
            "Formula inferred from the columns of the author's file (the code is not in the notebook). The expenditure "
            "input is not rounded as in the file's exp_ter_UIS column; for France 2013-2016 that column is empty, so "
            "the input there is from another or a filled value. Years 2004-2020."),
        "derived_from": ["pubaid_merged", "exp_ter_UIS", "gdp_ppp", "stud_number_ter", "gdp_ppp_pc"],
        "original_source_files": PUBAID_FILES},
    "r_grant_new": {
        **SSFD_COMMON, "unit_note": "Percent." + UNVERIFIED,
        "definition": "Non-repayable student support as percentage of APWW as an average of the three model families.",
        "definition_note": SSFD_NOTE},
    "r_loan_new": {
        **SSFD_COMMON, "unit_note": "Percent." + UNVERIFIED,
        "definition": "Repayable student loan as percentage of APWW as an average of the three model families.",
        "definition_note": SSFD_NOTE},
    "Gov_grants_share": {
        **EAG_AID, "unit": "% of students", "type": "relative", "unit_note": "Percent." + UNVERIFIED,
        "definition": ("2019/20 distribution of tertiary students receiving: public grants/scholarships only "
                       "(students who also have a loan are not counted).")},
    "Loan_share": {
        **EAG_AID, "unit": "% of students", "type": "relative", "unit_note": "Percent." + UNVERIFIED,
        "definition": "Share of national tertiary students who benefit from a loan."},
    "Grant_amount": {
        **EAG_AID, "unit": "USD PPP", "type": "level",
        "unit_note": "USD converted using PPPs. Not directly comparable with Loan_amount." + UNVERIFIED,
        "definition": "Average annual amount of public grants/scholarships in 2019/20, in USD converted using PPPs."},
    "Loan_amount": {
        **EAG_AID, "unit": "USD", "type": "level",
        "unit_note": ("As in the author's file: USD, PPP conversion not stated. Not directly comparable with "
                      "Grant_amount (USD PPP)." + UNVERIFIED),
        "definition": "Average annual gross amount of loan (in USD) borrowed by each national student."},
    "Tuit_pub_bach": {
        **EAG_COMMON, "unit": "USD PPP", "type": "level",
        "unit_note": "Equivalent USD converted using PPPs, full-time students (title of table C5.1)." + UNVERIFIED,
        "definition": ("Annual tuition fee charged to national students, bachelor's programmes, public institutions, "
                       "full-time students, 2019/20."),
        "definition_note": ("Wording from the column label and the About sheet of Annual tuition fees.xlsx. The file "
                            "labels the year 2020. England and the two Belgian communities are not taken."),
        "original_source_files": [FIN_DIR + "fin_all.xlsx", FIN_DIR + "Annual tuition fees.xlsx"]},
})

# ---- Пятая порция: социальная защита и ставка налога (ветка data-batch-5). Доли и ставки замещения — в процентах. ----
ROUNDED_NOTE = "Values are rounded to 2 decimals in the author's file compared with the primary file."
CWEP_FILE_NAME = "Datasets/Welfare State Indicators - CWEP Global 2022.xlsx"
CWEP_COMMON = {
    "source_organization": ("Scruggs, L. A., & Ramalho Tafoya, G. (2022). Fifty years of welfare state generosity. "
                            "Social Policy & Administration, 56(5), 791–807. Data: Comparative Welfare Entitlements "
                            'Project (CWEP), file "CWEP Global 2022"'),
    "source_url": "https://cwep.us/",
    "source_version": "CWEP Global 2022 (from the file name); release and download dates not recorded",
    "license": "attribution required (CWEP terms; not established)",
    "unit_verified": False,
    "original_source_files": [CWEP_FILE_NAME],
}
CWEP_CODEBOOK = "Text from the Variables sheet of the CWEP file. "
CONVERTED = "converted from fraction ×100: the source file stores 1 for 100%. "
CWEP_SHARE = {**CWEP_COMMON, "type": "relative"}
CWEP_RR = {**CWEP_COMMON, "unit": "%", "type": "relative"}
CWEP_RR_UNIT_NOTE = (CONVERTED + "Values above 100% occur. The codebook in the file does not say whether the rate is "
                     "net or gross." + UNVERIFIED)
CWEP_GEN = {**CWEP_COMMON, "unit": "generosity index points", "type": "index"}
CWEP_GEN_UNIT_NOTE = ("Index points; it is not a percent. The file gives no scale limits and no formula for the index."
                      + UNVERIFIED)
CWEP_GEN_NOTE = (CWEP_CODEBOOK + "The codebook gives only the name of the index: no formula, no components. "
                 "Meaning in general terms: higher values mean a more generous programme. " + ROUNDED_NOTE)

AUTHOR_SERIES.update({
    "RR": {
        "source_organization": "OECD tax-benefit calculator (net replacement rate)",
        "source_url": "https://www.oecd.org/en/data/tools/oecd-tax-benefit-data-portal.html",
        "source_version": "Author's export net replacement_OECDcalc_20y_single.xlsx (2001-2020); export date not recorded",
        "license": OECD_LICENCE,
        "unit": "% of average wage", "type": "relative", "unit_verified": False,
        "unit_note": CONVERTED + "Net income out of work relative to the average wage." + UNVERIFIED,
        "definition": (
            "Net income of a person out of work as a percentage of the average wage. Case in the author's notebook: 20 years "
            "old, no children, housing costs 20% of the average wage, without a job for the past month, no social "
            "security contributions, previous earnings 0%."),
        "definition_note": (
            "Case and formula (net / Average Wage) from the author's notebook Welfare_.ipynb. This is a young person "
            "without a contribution record, not the usual replacement rate of previous earnings. South Korea is in the "
            "export as 'Korea' but has no values in the author's file."),
        "derived_from": ["net", "Average Wage"],
        "original_source_files": ["Социальные расходы/net replacement_OECDcalc_20y_single.xlsx"]},
    "UE_COV": {
        **CWEP_SHARE, "unit": "% of labor force", "unit_note": CONVERTED + UNVERIFIED.strip(),
        "definition": "Coverage: percentage of the labor force insured for unemployment risk.",
        "definition_note": CWEP_CODEBOOK + ROUNDED_NOTE},
    "SK_RR_S100": {
        **CWEP_RR, "unit_note": CWEP_RR_UNIT_NOTE,
        "definition": "Sickness benefit replacement rate: single person at 100% of the average wage.",
        "definition_note": CWEP_CODEBOOK + "There: 'Replacement rate: Single (100%)'. " + ROUNDED_NOTE},
    "SP_RR_S100": {
        **CWEP_RR, "unit_note": CWEP_RR_UNIT_NOTE,
        "definition": "Pension replacement rate: single person at 100% of the average wage.",
        "definition_note": CWEP_CODEBOOK + "There: 'Replacement rate: Single (100%)'. " + ROUNDED_NOTE},
    "TOT_GEN": {
        **CWEP_GEN, "unit_note": CWEP_GEN_UNIT_NOTE, "definition": "CWEP total generosity index.",
        "definition_note": CWEP_GEN_NOTE + " Observation, not from the codebook: in the CWEP file TOT_GEN equals "
                                           "UE_GEN + SK_GEN + P_GEN."},
    "UE_GEN": {
        **CWEP_GEN, "unit_note": CWEP_GEN_UNIT_NOTE, "definition": "CWEP unemployment insurance generosity index.",
        "definition_note": CWEP_GEN_NOTE},
    "SK_GEN": {
        **CWEP_GEN, "unit_note": CWEP_GEN_UNIT_NOTE, "definition": "CWEP sickness pay generosity index.",
        "definition_note": CWEP_GEN_NOTE},
    "P_GEN": {
        **CWEP_GEN, "unit_note": CWEP_GEN_UNIT_NOTE, "definition": "CWEP pension generosity index.",
        "definition_note": CWEP_GEN_NOTE},
    "PENCOV": {
        **CWEP_SHARE, "unit": "% of people above retirement age", "unit_note": CONVERTED + UNVERIFIED.strip(),
        "definition": ("Coverage/take-up: portion of those above official retirement age who are in receipt of a "
                       "public pension."),
        "definition_note": CWEP_CODEBOOK + ROUNDED_NOTE},
    "uz2inds": {
        "source_organization": ("Social Insurance Entitlements Dataset (SIED), SPIN, Swedish Institute for Social "
                                "Research (SOFI), Stockholm University"),
        "source_url": "https://www.su.se/social-policy-indicators-database/",
        "source_version": "SIED 2000-2023, version 1.1 (February 2025)",
        "license": ("attribution required (SIED codebook: free to use, users are encouraged to register and report "
                    "publications; not verified further)"),
        "unit": "%", "type": "relative", "unit_verified": False,
        "unit_note": CONVERTED + "Net replacement rate." + UNVERIFIED,
        "definition": (
            "Unemployment, net average production worker replacement rate, single person: average of the first week "
            "after waiting days and 26 weeks with benefits, in percent. uz2inds = (u1stners + uzrr26si) / 2."),
        "definition_note": "From the SIED codebook (section 4.192).",
        "original_source_files": ["Защита труда/SIED 2000–2023 (2025-02).csv"]},
    "TAX_S100": {
        **CWEP_SHARE, "unit": "%", "unit_note": CONVERTED + UNVERIFIED.strip(),
        "definition": "Average tax rate: single person at 100% of the average wage.",
        "definition_note": CWEP_CODEBOOK + ROUNDED_NOTE + " The file does not say which taxes and contributions are "
                                                          "included."},
})


# ---- Пятая порция: показатели образования (ветка edu-1). Определения и единицы — из листов определений файлов автора. ----
# Таблицы-источники — словарь TABLES ниже; имена файлов в публичные данные не попадают (source_label).
EDU_SERIES = {
    'ExpGDP_Prim-Ter_total': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of GDP',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Primary to tertiary education (ISCED 2011 levels 1 to 8). Total expenditure on educational institutions as a percentage of GDP, all sources of funds.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "source_label": "education tables (author's compilation)"},
    'ExpGDP_5-8_total': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of GDP',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Total tertiary education (ISCED 2011 levels 5 to 8). Total expenditure on educational institutions as a percentage of GDP, all sources of funds.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "source_label": "education tables (author's compilation)"},
    'ExpGDP_1-4_Gov': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of GDP',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Primary, secondary and post-secondary non-tertiary education (ISCED 2011 levels 1 to 4). Total expenditure on educational institutions as a percentage of GDP, direct, all institutions, general government, final funds.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "fill_gaps_from_welfare": True,
        "source_label": "education tables (author's compilation)"},
    'ExpGDP_1to8_Gov': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of GDP',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Primary to tertiary education (ISCED 2011 levels 1 to 8). Total expenditure on educational institutions as a percentage of GDP, direct, all institutions, general government, final funds.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "fill_gaps_from_welfare": True,
        "source_label": "education tables (author's compilation)"},
    'ExpGDP_5-8_Pr': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of GDP',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Total tertiary education (ISCED 2011 levels 5 to 8). Total expenditure on educational institutions as a percentage of GDP, direct, all institutions, non-educational private sector (households and other private payers), final funds.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "source_label": "education tables (author's compilation)"},
    'ExpGDP_1to8_Pr': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of GDP',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Primary to tertiary education (ISCED 2011 levels 1 to 8). Total expenditure on educational institutions as a percentage of GDP, direct, all institutions, non-educational private sector, final funds.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "source_label": "education tables (author's compilation)"},
    'Exp_1-4_gov_share': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of total government expenditure',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Primary, secondary education and post-secondary non-tertiary education (ISCED 2011 levels 1 to 4). Total public expenditure on education as a percentage of total government expenditure, general government.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "source_label": "education tables (author's compilation)"},
    'Exp_5-8_gov_share': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of total government expenditure',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Total tertiary education (ISCED 2011 levels 5 to 8). Total public expenditure on education as a percentage of total government expenditure, general government.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "source_label": "education tables (author's compilation)"},
    'exp_5-8_GDP_ps': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of GDP per capita',
        "type": 'relative',
        "unit_verified": False,
        "unit_note": "converted from fraction ×100: the file stores the ratio (0.38 = 38% of GDP per capita); the unit is the author's reading of the ratio in the definition and is not verified against OECD documentation. The author's file stores the ratio with 2 decimals, so on the site the values are whole percentage points; no finer figure exists in the author's tables (the ratio cannot be recomputed from the GDP per capita and per-student columns of the same file, which do not reproduce it).",
        "definition": 'Total expenditure on educational institutions per full-time equivalent student (FIN_PERRSTUD), all sectors, all public and private institutions, all expenditure types, PPP, divided by GDP per capita (PPP). Tertiary education, ISCED 2011 levels 5 to 8.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "source_label": "education tables (author's compilation)"},
    'Exp_perst_1-8_pub': {
        "source_organization": 'OECD, Education at a Glance data (OECD.Stat / Data Explorer export, compiled by the author)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'equivalent USD converted using PPPs for GDP',
        "type": 'level',
        "unit_verified": False,
        "unit_note": "Follows the OECD Education at a Glance convention; the currency is not stated in the author's file (OECD indicator C1 gives expenditure per student in equivalent USD converted using PPPs for GDP). The file labels this column 'PPP' only, while its neighbouring spending columns say 'USD Purchasing Power Parity'.",
        "definition": 'Primary to tertiary education (ISCED 2011 levels 1 to 8). Total expenditure on educational institutions per full-time equivalent student, public educational institutions, all sectors, all expenditure types, PPP.',
        "definition_note": "Text from the Variables sheet of the author's expenditure file (OECD ISCED 2011 level labels). Spending of educational institutions, not of governments on all education-related items.",
        "from_table": 'exp',
        "source_label": "education tables (author's compilation)"},
    'attain_25-64_TE': {
        "source_organization": "OECD, Education at a Glance: adults' educational attainment distribution (OECD.Stat / Data Explorer export)",
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of age group 25-64',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Share of population by educational attainment, ages 25-64, all genders. Tertiary education.',
        "definition_note": "Text from the definitions sheet of the author's attainment file; the file says 'Share of population by educational attainment'.",
        "from_table": 'attain',
        "source_label": "education tables (author's compilation)"},
    'attain_25-64_belowUS': {
        "source_organization": "OECD, Education at a Glance: adults' educational attainment distribution (OECD.Stat / Data Explorer export)",
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of age group 25-64',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Share of population by educational attainment, ages 25-64, all genders. Below upper secondary education.',
        "definition_note": "Text from the definitions sheet of the author's attainment file; the file says 'Share of population by educational attainment'.",
        "from_table": 'attain',
        "source_label": "education tables (author's compilation)"},
    'attain_25-64_USPS': {
        "source_organization": "OECD, Education at a Glance: adults' educational attainment distribution (OECD.Stat / Data Explorer export)",
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": '% of age group 25-64',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Share of population by educational attainment, ages 25-64, all genders. Upper secondary or post-secondary non-tertiary education.',
        "definition_note": "Text from the definitions sheet of the author's attainment file; the file says 'Share of population by educational attainment'.",
        "from_table": 'attain',
        "source_label": "education tables (author's compilation)"},
    'relearn_25-64_5-8': {
        "source_organization": 'OECD, Education at a Glance: relative earnings by educational attainment (OECD.Stat / Data Explorer export)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'index, upper secondary = 100',
        "type": 'index',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Relative earnings - ISCED 3 = 100 (or 3+4 if ISCED 3 is not available). All genders. Full-time, full-year earners. Ages 25-64, tertiary education.',
        "definition_note": "Text from the definitions sheet of the author's earnings file.",
        "from_table": 'returns',
        "source_label": "education tables (author's compilation)"},
    'relearn_25-64_belowUS': {
        "source_organization": 'OECD, Education at a Glance: relative earnings by educational attainment (OECD.Stat / Data Explorer export)',
        "source": 'OECD Education at a Glance',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'OECD export compiled by the author; export date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'index, upper secondary = 100',
        "type": 'index',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Relative earnings - ISCED 3 = 100 (or 3+4 if ISCED 3 is not available). All genders. Full-time, full-year earners. Ages 25-64, below upper secondary education.',
        "definition_note": "Text from the definitions sheet of the author's earnings file.",
        "from_table": 'returns',
        "source_label": "education tables (author's compilation)"},
    'SE.TER.ENRR': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via the World Bank EdStats extract compiled by the author',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": 'not stated',
        "unit": '% gross',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Total enrollment in tertiary education (ISCED 5 to 8), regardless of age, expressed as a percentage of the total population of the five-year age group following on from secondary school leaving.',
        "definition_note": "Text from the Series - Metadata sheet of the author's enrolment file.",
        "from_table": 'enrol',
        "source_label": "education tables (author's compilation)"},
    'SE.TER.CMPL.ZS': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via the World Bank EdStats extract compiled by the author',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": 'not stated',
        "unit": '% of graduation-age population',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Number of graduates from first degree programmes (at ISCED 6 and 7) expressed as a percentage of the population of the theoretical graduation age of the most common first degree programme.',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract.",
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'SE.SCH.LIFE': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via the World Bank EdStats extract compiled by the author',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": 'not stated',
        "unit": 'years',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Number of years a person of school entrance age can expect to spend within the specified level of education. For a child of a certain age a, the school life expectancy is calculated as the sum of the age specific enrolment rates for the levels of education specified. The part of the enrolment that is not distributed by age is divided by the school-age population for the level of education they are enrolled in, and multiplied by the duration of that level of education.',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract.",
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'UIS.EA.MEAN.1T6.AG25T99': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via the World Bank EdStats extract compiled by the author',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": 'not stated',
        "unit": 'years',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Mean years of schooling (MYS) provides the average number of years of education (primary/ISCED 1 or higher) completed by a country’s adult population (25 years and older), excluding years spent repeating grades. For further information and specific calculation methods, visit the UNESCO Institute for Statistics website: http://www.uis.unesco.org/',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract.",
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'SE.TER.PRIV.ZS': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via the World Bank EdStats extract compiled by the author',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": 'not stated',
        "unit": '% of tertiary enrolment',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Total number of students in tertiary education enrolled in institutions that are not operated by a public authority but controlled and managed, whether for profit or not, by a private body (e.g., non-governmental organisation, religious body, special interest group, foundation or business enterprise), expressed as a percentage of total number of students enrolled in tertiary education.',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract. Zero values (Albania 2003, Luxembourg 2015) are kept as in the source.",
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'SE.COM.DURS': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via the World Bank EdStats extract compiled by the author',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": 'not stated',
        "unit": 'years',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Number of years that children are legally obliged to attend school.',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract.",
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'UIS.YEARS.FC.FREE.1T3': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via the World Bank EdStats extract compiled by the author',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": 'not stated',
        "unit": 'years',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Number of years of primary and secondary education to which children and young people are legally entitled that are free from tuition fees. Most countries have legislation specifying the ages and the level of education (typically pre-primary or primary education) at which children should start school. Such legislation usually also specifies either the number of years of education that are guaranteed or the age at which young people may leave education or, in some cases, both.',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract.",
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'SE.PRM.AGES': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via the World Bank EdStats extract compiled by the author',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": "UIS Bulk Data Download Service, accessed September 19, 2023 (series metadata in the author's file)",
        "license": 'CC BY 4.0 (World Bank series metadata)',
        "unit": 'years (age)',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Primary school starting age is the age at which students would enter primary education, assuming they had started at the official entrance age for the lowest level of education, had studied full-time throughout and had progressed through the system without repetition or acceleration.',
        "definition_note": "Text from the Series - Metadata sheet of the author's file.",
        "from_table": 'age',
        "source_label": "education tables (author's compilation)"},
    'LO.PISA.MAT': {
        "source_organization": 'OECD Programme for International Student Assessment (PISA), via the World Bank EdStats extract compiled by the author',
        "source": "OECD PISA; 2022 from the author's table",
        "source_url": 'https://www.oecd.org/en/about/programmes/pisa.html',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'score points',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Average score of 15-year-old students on the PISA mathematics scale. The metric for the overall mathematics scale is based on a mean for OECD countries of 500 points and a standard deviation of 100 points. Data reflects country performance in the stated year according to PISA reports, but may not be comparable across years or countries. Consult the PISA website for more detailed information: http://www.oecd.org/pisa/',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract. The source says results may not be comparable across years or countries. The 2022 values come from the author's copy of the PISA 2022 Results tables (OECD, 'Mean score'): the same scale and the same definition (the OECD average is not reset to 500 after the base year); the mean change from 2018 to 2022 over the countries present in both is -14.7 points (56 countries), in line with the published decline.",
        "observation_frequency": 'Observations every 3 years, 2000-2022 (no round in 2021); a country has a value only for the rounds it took part in.',
        "from_table": 'edd',
        "append_pisa22": 'mean_mat',
        "source_label": "education tables (author's compilation)"},
    'LO.PISA.REA': {
        "source_organization": 'OECD Programme for International Student Assessment (PISA), via the World Bank EdStats extract compiled by the author',
        "source": "OECD PISA; 2022 from the author's table",
        "source_url": 'https://www.oecd.org/en/about/programmes/pisa.html',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'score points',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Average score of 15-year-old students on the PISA reading scale. The metric for the overall reading scale is based on a mean for participating OECD countries set at 500, with a standard deviation of 100. Data reflects country performance in the stated year according to PISA reports, but may not be comparable across years or countries. Consult the PISA website for more detailed information: http://www.oecd.org/pisa/',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract. The source says results may not be comparable across years or countries. The 2022 values come from the author's copy of the PISA 2022 Results tables (OECD, 'Mean score'): the same scale and the same definition (the OECD average is not reset to 500 after the base year); the mean change from 2018 to 2022 over the countries present in both is -11.4 points (55 countries), in line with the published decline.",
        "observation_frequency": 'Observations every 3 years, 2000-2022 (no round in 2021); a country has a value only for the rounds it took part in.',
        "from_table": 'edd',
        "append_pisa22": 'mean_rea',
        "source_label": "education tables (author's compilation)"},
    'LO.PISA.SCI': {
        "source_organization": 'OECD Programme for International Student Assessment (PISA), via the World Bank EdStats extract compiled by the author',
        "source": "OECD PISA; 2022 from the author's table",
        "source_url": 'https://www.oecd.org/en/about/programmes/pisa.html',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'score points',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Average score of 15-year-old students on the PISA science scale. In PISA 2006 the mean science score for OECD countries was initially set at 500 points (for 30 OECD countries), then was re-set at 498 points after taking into account new OECD countries. Data reflects country performance in the stated year according to PISA reports, but may not be comparable across years or countries. Consult the PISA website for more detailed information: http://www.oecd.org/pisa/',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract. The source says results may not be comparable across years or countries. The 2022 values come from the author's copy of the PISA 2022 Results tables (OECD, 'Mean score'): the same scale and the same definition (the OECD average is not reset to 500 after the base year); the mean change from 2018 to 2022 over the countries present in both is -5.2 points (56 countries), in line with the published decline.",
        "observation_frequency": 'Observations every 3 years, 2000-2022 (no round in 2021); a country has a value only for the rounds it took part in.',
        "from_table": 'edd',
        "append_pisa22": 'mean_sci',
        "source_label": "education tables (author's compilation)"},
    'LO.PIAAC.LIT': {
        "source_organization": 'OECD Programme for the International Assessment of Adult Competencies (PIAAC), via the World Bank EdStats extract compiled by the author',
        "source": 'OECD PIAAC (via World Bank)',
        "source_url": 'https://www.oecd.org/skills/piaac/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'score points',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Literacy is defined as the ability to understand, evaluate, use and engage with written texts to participate in society, to achieve one’s goals, and to develop one’s knowledge and potential. Literacy encompasses a range of skills from the decoding of written words and sentences to the comprehension, interpretation, and evaluation of complex texts. It does not, however, involve the production of text (writing).',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract.",
        "observation_frequency": 'One observation per country (PIAAC first round, 2012 or 2015); not a time series.',
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'LO.PIAAC.NUM': {
        "source_organization": 'OECD Programme for the International Assessment of Adult Competencies (PIAAC), via the World Bank EdStats extract compiled by the author',
        "source": 'OECD PIAAC (via World Bank)',
        "source_url": 'https://www.oecd.org/skills/piaac/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'score points',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Numeracy is defined as the ability to access, use, interpret and communicate mathematical information and ideas in order to engage in and manage the mathematical demands of a range of situations in adult life. To this end, numeracy involves managing a situation or solving a problem in a real context, by responding to mathematical content/information/ideas represented in multiple ways.',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract.",
        "observation_frequency": 'One observation per country (PIAAC first round, 2012 or 2015); not a time series.',
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'OECD.TSAL.3.E15': {
        "source_organization": "OECD, Education at a Glance (teachers' salaries), via the World Bank EdStats extract compiled by the author",
        "source": 'OECD Education at a Glance (via World Bank)',
        "source_url": 'https://data-explorer.oecd.org/',
        "source_version": 'World Bank EdStats extract compiled by the author; extraction date not recorded in the file',
        "license": OECD_LICENCE,
        "unit": 'USD, PPP for private consumption (annual)',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Salaries after 15 years of experience refer to the scheduled annual salary of a full-time upper secondary classroom teacher (general programs only) with the minimum training necessary to be fully qualified plus 15 years of experience. Salaries are in equivalent USD converted using PPPs for private consumption. Statutory salaries refer to scheduled salaries according to official pay scales, while actual salaries refer to the average annual salary earned by a full-time teacher.',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract. The source says data after 2009 are not comparable with 2009 and before.",
        "from_table": 'edd',
        "source_label": "education tables (author's compilation)"},
    'SE.PRM.ENRL.TC.ZS': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via World Bank World Development Indicators',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": "UIS data as of February 2020 (World Bank series metadata in the author's file)",
        "license": 'CC BY 4.0 (World Bank series metadata)',
        "unit": 'pupils per teacher',
        "type": 'level',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Primary school pupil-teacher ratio is the average number of pupils per teacher in primary school.',
        "definition_note": "Text from the Series - Metadata sheet of the author's World Bank WDI file.",
        "from_table": 'wdi',
        "source_label": "education tables (author's compilation)"},
    'SL.UEM.NEET.ZS': {
        "source_organization": 'International Labour Organization (ILO), ILOSTAT, via the World Bank EdStats extract compiled by the author',
        "source": 'ILO ILOSTAT (via World Bank)',
        "source_url": 'https://ilostat.ilo.org/data/',
        "source_version": "ILOSTAT data retrieved March 1, 2020 (series metadata in the author's file). Values for 2020-2023 come from the author's compiled table; earlier years from the World Bank extract.",
        "license": "CC BY 4.0 (World Bank series metadata; the same code in the author's WDI file states this licence)",
        "unit": '% of age group',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Share of youth not in education, employment or training (NEET) is the proportion of young people who are not in education, employment, or training to the population of the corresponding age group: youth (ages 15 to 24); persons ages 15 to 29; or both age groups.',
        "definition_note": "Text from the definitions sheet of the author's World Bank education extract (youth ages 15 to 24, persons ages 15 to 29, or both age groups; % of the age group). Values up to 2019 are taken from the author's World Bank EdStats table (the same series also exists in the author's combined country-year table with different values in part of the country-years; the World Bank table was chosen by the author); the years 2020-2023 are taken cell by cell from the combined table, because the World Bank table ends in 2019.",
        "from_table": 'edd',
        "fill_gaps_from_welfare": (2020, 2023),
        "source_label": "education tables (author's compilation)"},
    'SE.XPD.TOTL.GB.ZS': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via World Bank World Development Indicators',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": "UIS Bulk Data Download Service, accessed September 30, 2024 (World Bank series metadata in the author's file)",
        "license": 'CC BY 4.0 (World Bank series metadata)',
        "unit": '% of general government expenditure',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'General government expenditure on education (current, capital, and transfers) is expressed as a percentage of total general government expenditure on all sectors (including health, education, social services, etc.). It includes expenditure funded by transfers from international sources to government. General government usually refers to local, regional and central governments.',
        "definition_note": "Text from the Series - Metadata sheet of the author's World Bank WDI file. One value (Venezuela 2023) is implausibly small and is kept as in the source.",
        "from_table": 'wdi',
        "source_label": "education tables (author's compilation)"},
    'SE.PRE.ENRR': {
        "source_organization": 'UNESCO Institute for Statistics (UIS), via World Bank World Development Indicators',
        "source": 'UNESCO Institute for Statistics (via World Bank)',
        "source_url": 'https://data.uis.unesco.org/',
        "source_version": "UIS Bulk Data Download Service, accessed October 24, 2022 (World Bank series metadata in the author's file)",
        "license": 'CC BY 4.0 (World Bank series metadata)',
        "unit": '% gross',
        "type": 'relative',
        "unit_verified": True,
        "unit_note": 'Unit as stated in the definition of the series.',
        "definition": 'Gross enrollment ratio is the ratio of total enrollment, regardless of age, to the population of the age group that officially corresponds to the level of education shown. Preprimary education refers to programs at the initial stage of organized instruction, designed primarily to introduce very young children to a school-type environment and to provide a bridge between home and school.',
        "definition_note": "Text from the Series - Metadata sheet of the author's World Bank WDI file.",
        "from_table": 'wdi',
        "source_label": "education tables (author's compilation)"},
    'Odds_all': {
        "source_organization": "European Social Survey (ESS); odds ratios computed by the author",
        "source": "European Social Survey (ESS), author's calculation",
        "source_url": "https://www.europeansocialsurvey.org/",
        "source_version": "Author's file ODDS_merged; ESS rounds, age groups and sample not recorded",
        "license": ESS_LICENCE,
        "unit": 'odds ratio',
        "type": 'relative',
        "unit_verified": False,
        "unit_note": 'Odds ratio: 1 means no association; values above 1 mean children of tertiary-educated parents are more likely to obtain higher education. Unit as in the definition; not verified.',
        "definition": "Odds ratio of having higher education for those who have and those who haven't at least one parent with tertiary education, for the whole population (the age range varies across countries).",
        "definition_note": "Text from the Лист1 definitions sheet of the author's odds file (translated to English as written there). Values are stored with full precision (up to 9 decimals) in the author's odds file, as in the combined table; the ESS round, the age range per country and the sample are not recorded in the files.",
        "observation_frequency": 'Observations in survey rounds (every 2 years in 2002-2020); a country has a value only for the rounds it took part in.',
        "from_table": 'odds',
        "source_label": "education tables (author's compilation)"},
}

AUTHOR_SERIES.update(EDU_SERIES)

# ---- Седьмая порция (ветка edu-2): показатели уровня системы из таблиц PISA 2022 (папка PISA_system, только .xlsx). ----
PISA22_COMMON = {
    "source_organization": "OECD, PISA 2022 Results (annex and figure tables of Volumes I and II, copied by the author)",
    "source": "OECD PISA 2022 (the author's copy of the published tables)",
    "source_url": "https://www.oecd.org/en/about/programmes/pisa.html",
    "source_version": "PISA 2022 Results (OECD, 2023); the author's copies of the published tables, 2024",
    "license": OECD_LICENCE,
    "observation_frequency": "single wave (2022)",
    "unit_verified": True,
    "source_label": "PISA 2022 tables (author's compilation)",
}
PISA22_NOTE = ("Taken from the author's copy of the published table; the country list is the countries of the project that "
               "took part in PISA 2022. Marks 'm', 'c' and 'a' in the table are treated as gaps. ")
PISA22_SERIES = {
    "PISA22.SES.STRENGTH.MAT": {
        **PISA22_COMMON, "from_pisa22": "ses_strength_mat", "unit": "% of variance", "type": "relative",
        "unit_note": "Unit as in the table header (%).",
        "definition": "Strength of the socio-economic gradient: percentage of variance in mathematics performance explained by ESCS (R2), PISA 2022. ESCS is the PISA index of economic, social and cultural status.",
        "definition_note": PISA22_NOTE + "Source table: Table I.B1.4.3 (Volume I, Annex B1). The slope column of the same table is not used."},
    "PISA22.LOWPERF.MAT": {
        **PISA22_COMMON, "from_pisa22": "low_perf_mat", "unit": "% of students", "type": "relative",
        "unit_note": "Unit as in the table header (%).",
        "definition": "Low performers in mathematics (below Level 2), percentage of all students (15-year-olds), PISA 2022.",
        "definition_note": PISA22_NOTE + "Source table: Table I.B1.4.14 (Volume I, Annex B1), column 'All students'."},
    "PISA22.BETWEEN.MAT": {
        **PISA22_COMMON, "from_pisa22": "between_school_mat", "unit": "% of the OECD total variation", "type": "relative",
        "unit_note": "Unit as in the figure data (%): between-school variation as a percentage of the total variation in mathematics performance across OECD countries, not a share of the country's own variation.",
        "definition": "Between-school variation in mathematics performance, as a percentage of the total variation in performance across OECD countries, PISA 2022. The figure is restricted to schools with the modal ISCED level for 15-year-old students.",
        "definition_note": PISA22_NOTE + "Source: Figure I.2.6 (Volume I, Chapter 2; PISA 2022 Database, Table I.B1.2.12). The total and within-school columns of the figure are not used."},
    "PISA22.VOCATIONAL": {
        **PISA22_COMMON, "from_pisa22": "vocational_share", "unit": "% of students", "type": "relative",
        "unit_note": "Unit as in the figure data (%).",
        "definition": "Prevalence of vocational and pre-vocational programmes: percentage of students enrolled in a programme whose curriculum is pre-vocational or vocational, PISA 2022.",
        "definition_note": PISA22_NOTE + "Source: Figure II.4.18 (Volume II, Chapter 4), column 'Pre-vocational or vocational'."},
    "PISA22.ABILITY.GROUP": {
        **PISA22_COMMON, "from_pisa22": "ability_grouping", "unit": "% of students", "type": "relative",
        "unit_note": "Unit as in the figure data (%). The value is the sum of two published columns.",
        "definition": "Percentage of students in schools where students are grouped by ability into different classes, for all subjects or for some subjects, PISA 2022 (100 minus the share in schools with no ability grouping for any subject).",
        "definition_note": PISA22_NOTE + "Source: Figure II.4.18 (Volume II, Chapter 4). Computed by the build script as the sum of the columns 'One form of grouping for all subjects' and 'One form of grouping for some subjects' (ability grouping between classes); the within-class grouping columns are not used."},
    "PISA22.STR": {
        **PISA22_COMMON, "from_pisa22": "student_teacher", "unit": "students per teacher", "type": "level",
        "unit_note": "Unit as in the table header (number of students per teacher).",
        "definition": "Student-teacher ratio: number of students per teacher in the schools attended by 15-year-olds, based on principals' reports, PISA 2022.",
        "definition_note": PISA22_NOTE + "Source table: Table II.B1.5.12 (Volume II, Annex B1). Principals' reports, not administrative counts; the table's mark for estimates to be read with caution is not reproduced."},
}
AUTHOR_SERIES.update(PISA22_SERIES)
# Ветка data-2: показатели восьми блоков (настройки — scripts/data2_series.py, чтение — scripts/data2_read.py).
AUTHOR_SERIES.update(data2_series.OTHER_SERIES)


def read_author_series(path, codes):
    """{код: {ISO3: {"год": значение}}}. Пропуск — отсутствующий год."""
    series = {code: {} for code in codes}
    seen = set()
    with open(path, encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        columns = {code: AUTHOR_SERIES.get(code, {}).get("column", code) for code in codes}
        absent = [c for c in ("Country", "Year", *columns.values()) if c not in (reader.fieldnames or [])]
        if absent:
            raise ValueError(f"В {path} нет столбцов: {absent}")
        for row in reader:
            iso3 = COUNTRIES.get(row["Country"])
            if iso3 is None:
                raise ValueError(f"Страна не из набора 72: {row['Country']!r}")
            year = int(row["Year"])
            if (iso3, year) in seen:
                raise ValueError(f"Повтор строки: {row['Country']} {year}")
            seen.add((iso3, year))
            for code in codes:
                raw = row[columns[code]].strip()
                if raw in MISSING_MARKS:
                    continue
                try:
                    value = float(raw)
                except ValueError:
                    raise ValueError(f"{code}, {row['Country']} {year}: не число {raw!r}") from None
                series[code].setdefault(iso3, {})[str(year)] = value
    return series


def read_tracking(path, codes, sheet="Sheet1", aliases=None, merge=False):
    """Ряды из .xlsx с колонками Country и Year (tracking_t_all.xlsx, fin_all.xlsx и таблицы блока Education). Возвращает (ряды, названия стран вне набора 72).

    Страны вне набора пропускаются (их список возвращается), значения не меняются.
    aliases — другое написание названия страны в файле; merge=True — строки одной страны и года дополняют друг друга
    (в таблице расходов блок строк разбит на две), а разные числа в одной клетке — ошибка.
    """
    head, *rows = read_sheet(path, sheet)
    head = [str(c).strip() for c in head]
    columns = {code: head.index(code) for code in ("Country", "Year", *codes)}
    series, seen, outside = {code: {} for code in codes}, set(), set()
    for row in rows:
        cell = {code: row[i].strip() if i < len(row) else "" for code, i in columns.items()}
        if not cell["Country"]:
            continue
        name = (aliases or {}).get(cell["Country"], cell["Country"])
        iso3 = COUNTRIES.get(name)
        if iso3 is None:
            outside.add(cell["Country"])
            continue
        year = int(cell["Year"])
        if (iso3, year) in seen and not merge:
            raise ValueError(f"Повтор строки: {cell['Country']} {year}")
        seen.add((iso3, year))
        for code in codes:
            if cell[code] in MISSING_MARKS:
                continue
            try:
                value = float(cell[code])
            except ValueError:
                raise ValueError(f"{code}, {cell['Country']} {year}: не число {cell[code]!r}") from None
            old = series[code].get(iso3, {}).get(str(year))
            if old is not None and old != value:
                raise ValueError(f"{code}, {cell['Country']} {year}: два разных числа {old} и {value}")
            series[code].setdefault(iso3, {})[str(year)] = value
    return series, sorted(outside)


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


# Ряды не из welfare_df.csv: признак в настройках -> файл.
OTHER_FILES = {"from_tracking_file": TRACKING_FILE, "from_fin_file": FIN_FILE}

# Таблицы блока Education (ветка edu-1): ключ в настройках "from_table" -> (файл, лист, вид).
# Вид "tidy": колонки Country и Year; вид "wdi": выгрузка World Bank (Time, Country Code, "Название [КОД]").
EDU_DIR = ROOT / "data/raw/Образование"
TABLES = {
    "odds": (EDU_DIR / "Odds/ODDS_merged.xlsx", "Sheet1", "tidy"),
    "exp": (EDU_DIR / "education_expenditures_.xlsx", "Sheet1", "tidy"),
    "attain": (EDU_DIR / "attainment_a.xlsx", "OECD.Stat export", "tidy"),
    "returns": (EDU_DIR / "return_r.xlsx", "OECD.Stat export", "tidy"),
    "enrol": (EDU_DIR / "enrolment.xlsx", "Data", "tidy"),
    "edd": (EDU_DIR / "Всё из мирбанка/edd_WB_all.xlsx", "Sheet1", "tidy"),
    "age": (EDU_DIR / "Трекинг/starting age for primary education.xlsx", "Data", "tidy"),
    "wdi": (ROOT / "data/raw/WB_all development indicators_all countriers of ESS, ISSP, LIT/World_Development_Indicators.xlsx",
            "Data", "wdi"),
}


# Таблицы PISA 2022 автора (папка PISA_system, только .xlsx): ключ -> (файл, лист, колонка страны, колонки значений (складываются), первая строка данных).
PISA_DIR = EDU_DIR / "PISA_system"
_F_EQ, _F_DIFF = "pisa 2022_неравенство в образовании.xlsx", "school differentiation in PISA results.xlsx"
_F_GROUP, _F_RES = "pisa 2022_ability grouping and tracking.xlsx", "pisa_2022_школьные ресурсы.xlsx"
PISA22 = {
    "mean_mat": (_F_DIFF, "Table I.2.1", 1, (0,), 9),
    "mean_rea": (_F_DIFF, "Table I.2.2", 1, (0,), 9),
    "mean_sci": (_F_DIFF, "Table I.2.3", 1, (0,), 9),
    "ses_strength_mat": (_F_EQ, "Table I.B1.4.3", 0, (1,), 8),
    "low_perf_mat": (_F_EQ, "Table I.B1.4.14", 0, (1,), 8),
    "between_school_mat": (_F_DIFF, "Figure I.2.6", 0, (2,), 8),
    "vocational_share": (_F_GROUP, "Figure II.4.18", 1, (5,), 110),
    "ability_grouping": (_F_GROUP, "Figure II.4.18", 1, (7, 8), 110),
    "student_teacher": (_F_RES, "Table II.B1.5.12", 0, (1,), 8),
}


def read_pisa22_key(key):
    name, sheet, name_col, value_cols, first = PISA22[key]
    return read_pisa22(PISA_DIR / name, sheet, name_col, value_cols, first, COUNTRIES)


# Другое написание названий в таблицах Всемирного банка и OECD (в файле автора страны называются Egypt, Czech Republic, South Korea).
TABLE_ALIASES = {"Egypt, Arab Rep.": "Egypt", "Czechia": "Czech Republic", "Korea": "South Korea"}


def read_wdi(path, codes, sheet="Data"):
    """Ряды из выгрузки World Bank: колонка «Название [КОД]», страна — по ISO3-коду, «..» — пропуск."""
    head, *rows = read_sheet(path, sheet)
    index = {}
    for i, name in enumerate(head):
        name = str(name)
        if name.endswith("]") and "[" in name:
            index.setdefault(name[name.rindex("[") + 1:-1], i)
    time_i, iso_i = head.index("Time"), head.index("Country Code")
    wanted = set(COUNTRIES.values())
    series = {code: {} for code in codes}
    seen = set()
    for row in rows:
        if len(row) <= iso_i or row[iso_i] not in wanted or not row[time_i].strip():
            continue
        iso3, year = row[iso_i], str(int(float(row[time_i])))
        if (iso3, year) in seen:
            raise ValueError(f"Повтор строки: {iso3} {year}")
        seen.add((iso3, year))
        for code in codes:
            cell = row[index[code]].strip() if len(row) > index[code] else ""
            if cell in MISSING_MARKS:
                continue
            try:
                series[code].setdefault(iso3, {})[year] = float(cell)
            except ValueError:
                raise ValueError(f"{code}, {iso3} {year}: не число {cell!r}") from None
    return series, []


def file_of(code):
    cfg = AUTHOR_SERIES[code]
    if cfg.get("from_data2"):
        return data2_read.source_file(cfg["from_data2"])
    if cfg.get("from_table"):
        return TABLES[cfg["from_table"]][0]
    if cfg.get("from_pisa22"):
        return PISA_DIR / PISA22[cfg["from_pisa22"]][0]
    return next((path for flag, path in OTHER_FILES.items() if cfg.get(flag)), AUTHOR_FILE)


def file_checksum(code):
    """Контрольная сумма файла ряда; если к ряду добавлены значения PISA 2022 — общая сумма двух файлов."""
    cfg = AUTHOR_SERIES[code]
    base = sha256(file_of(code))
    if cfg.get("fill_gaps_from_welfare"):
        base = hashlib.sha256("\n".join(sorted([base, sha256(AUTHOR_FILE)])).encode()).hexdigest()
    if cfg.get("append_pisa22"):
        return hashlib.sha256("\n".join(sorted([base, files_sha256([PISA_DIR / PISA22[cfg["append_pisa22"]][0]])])).encode()).hexdigest()
    return base


# Ячейки welfare_df, которые не берём (по решению автора, edu-5): в долях ВВП невозможное значение, ставится пропуск.
WELFARE_EXCLUDED = {"ExpGDP_1-4_Gov": {("ZAF", 2016)}}  # welfare_df: 4051.94 (2017: 4.06), вероятно ошибка единицы или десятичного знака

# Ячейки, добавленные из welfare_df при последнем чтении: {код: [(ISO3, год)]}.
WELFARE_FILLED = {}


def read_all(codes):
    """Ряды из всех файлов: {код: {ISO3: {"год": значение}}}."""
    series = read_author_series(AUTHOR_FILE, [c for c in codes if file_of(c) == AUTHOR_FILE])
    for path in OTHER_FILES.values():
        group = [c for c in codes if file_of(c) == path]
        if group:
            series.update(read_tracking(path, group)[0])
    for key, (path, sheet, kind) in TABLES.items():
        group = [c for c in codes if AUTHOR_SERIES[c].get("from_table") == key]
        if group:
            if kind == "wdi":
                series.update(read_wdi(path, group, sheet)[0])
            else:
                series.update(read_tracking(path, group, sheet, aliases=TABLE_ALIASES, merge=True)[0])
    for key in sorted({AUTHOR_SERIES[c]["from_data2"] for c in codes if AUTHOR_SERIES[c].get("from_data2")}):
        columns = {c: AUTHOR_SERIES[c].get("d2_column", c) for c in codes if AUTHOR_SERIES[c].get("from_data2") == key}
        series.update(data2_read.read_source(key, columns))
    fill = [c for c in codes if AUTHOR_SERIES[c].get("fill_gaps_from_welfare")]
    WELFARE_FILLED.clear()
    if fill:  # ячейки, которых нет в исходной таблице, но есть в welfare_df (решение автора, ЮАР 2016-2021)
        welfare = read_author_series(AUTHOR_FILE, fill)
        for code in fill:
            for iso3, by_year in welfare[code].items():
                for year, value in by_year.items():
                    have = series[code].get(iso3, {})
                    years = AUTHOR_SERIES[code]["fill_gaps_from_welfare"]  # True — любые годы, иначе (первый, последний)
                    if years is not True and not years[0] <= int(year) <= years[1]:
                        continue
                    if year not in have and (iso3, int(year)) not in WELFARE_EXCLUDED.get(code, ()):
                        series[code].setdefault(iso3, have)[year] = value
                        WELFARE_FILLED.setdefault(code, []).append((iso3, int(year)))
    for code in codes:  # таблицы PISA 2022: отдельные ряды и добавление 2022 к рядам из edd
        cfg = AUTHOR_SERIES[code]
        if cfg.get("from_pisa22"):
            series[code] = read_pisa22_key(cfg["from_pisa22"])
        elif cfg.get("append_pisa22"):
            for iso3, by_year in read_pisa22_key(cfg["append_pisa22"]).items():
                have = series[code].setdefault(iso3, {})
                if "2022" in have:
                    raise ValueError(f"{code} {iso3} 2022: значение уже есть в основной таблице")
                have.update(by_year)
    return series


def read_swiid(path):
    """Строки исходного SWIID: {(ISO3, год): строка} только для стран из SWIID_FILL_COUNTRIES."""
    rows = {}
    with open(path, encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            iso3 = SWIID_FILL_COUNTRIES.get(row["country"])
            if iso3:
                rows[(iso3, int(row["year"]))] = row
    return rows


def apply_corrections(series, swiid_rows, errors=KNOWN_SOURCE_ERRORS):
    """Правила из author_corrections.py. Меняет series на месте, возвращает отчёт по каждому коду."""
    report = {code: {"scaled": None, "to_gap": [], "filled": {}, "sentinel": []} for code in series}
    for code, factor in SCALE.items():
        if code in series:
            for by_year in series[code].values():
                for year, value in by_year.items():
                    by_year[year] = round(value * factor, SCALE_DECIMALS)
            report[code]["scaled"] = SCALE_NOTE[code]
    for code, countries in errors.items():
        if code not in series:
            continue
        for iso3, years in countries.items():
            for year in years:
                value = series[code].get(iso3, {}).get(str(year))
                if value != 0:
                    raise ValueError(f"{code} {iso3} {year}: по списку ошибок здесь должен быть 0, а в файле {value!r}")
                del series[code][iso3][str(year)]
                if not series[code][iso3]:
                    del series[code][iso3]
                report[code]["to_gap"].append((iso3, year))
    for code, marks in SENTINEL_VALUES.items():
        if code not in series:
            continue
        for iso3 in list(series[code]):
            for year in [y for y, v in series[code][iso3].items() if v in marks]:
                del series[code][iso3][year]
                report[code]["sentinel"].append((iso3, int(year)))
            if not series[code][iso3]:
                del series[code][iso3]
    for code in SWIID_FILL_CODES:
        if code not in series:
            continue
        for (iso3, year), row in sorted(swiid_rows.items()):
            raw = row[code].strip()
            if raw == "" or str(year) in series[code].get(iso3, {}):
                continue  # дополняем только пропуски
            series[code].setdefault(iso3, {})[str(year)] = float(raw)
            report[code]["filled"].setdefault(iso3, []).append(year)
    return report


def author_catalog_rows(codes=AUTHOR_SERIES):
    with open(CATALOG, encoding="utf-8-sig", newline="") as fh:
        return {row["code"]: row for row in csv.DictReader(fh) if row["code"] in codes}


def load_author():
    """Всё, что нужно сборке: значения, строки каталога, имя файла и контрольная сумма."""
    codes = list(AUTHOR_SERIES)
    series = read_all(codes)
    report = apply_corrections(series, read_swiid(SWIID_FILE))
    return {
        "series": series,
        "report": report,
        "catalog": author_catalog_rows(),
        "file": AUTHOR_FILE.name,
        "sha256": sha256(AUTHOR_FILE),
        "files": {code: (AUTHOR_SERIES[code].get("source_label", file_of(code).name), file_checksum(code))
                  for code in codes if file_of(code) != AUTHOR_FILE},
    }
