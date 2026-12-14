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

from author_corrections import (KNOWN_SOURCE_ERRORS, KNOWN_SOURCE_ERRORS_NOTE, SCALE, SCALE_DECIMALS, SCALE_NOTE, SWIID_DEFINITION_NOTE, SWIID_DEFINITIONS,
                                SWIID_FILE, SWIID_FILL_CODES, SWIID_FILL_COUNTRIES, SWIID_FILL_NOTE)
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
CHECKED_LICENCES = {ESS_LICENCE, UIS_LICENCE, OECD_LICENCE, ICTWSS_LICENCE}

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


def read_tracking(path, codes):
    """Ряды из .xlsx с колонками Country и Year (tracking_t_all.xlsx, fin_all.xlsx). Возвращает (ряды, названия стран вне набора 72).

    Страны вне набора пропускаются (их список возвращается), значения не меняются.
    """
    head, *rows = read_sheet(path, "Sheet1")
    columns = {code: head.index(code) for code in ("Country", "Year", *codes)}
    series, seen, outside = {code: {} for code in codes}, set(), set()
    for row in rows:
        cell = {code: row[i].strip() if i < len(row) else "" for code, i in columns.items()}
        if not cell["Country"]:
            continue
        iso3 = COUNTRIES.get(cell["Country"])
        if iso3 is None:
            outside.add(cell["Country"])
            continue
        year = int(cell["Year"])
        if (iso3, year) in seen:
            raise ValueError(f"Повтор строки: {cell['Country']} {year}")
        seen.add((iso3, year))
        for code in codes:
            if cell[code] in MISSING_MARKS:
                continue
            try:
                value = float(cell[code])
            except ValueError:
                raise ValueError(f"{code}, {cell['Country']} {year}: не число {cell[code]!r}") from None
            series[code].setdefault(iso3, {})[str(year)] = value
    return series, sorted(outside)


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


# Ряды не из welfare_df.csv: признак в настройках -> файл.
OTHER_FILES = {"from_tracking_file": TRACKING_FILE, "from_fin_file": FIN_FILE}


def file_of(code):
    return next((path for flag, path in OTHER_FILES.items() if AUTHOR_SERIES[code].get(flag)), AUTHOR_FILE)


def read_all(codes):
    """Ряды из всех файлов: {код: {ISO3: {"год": значение}}}."""
    series = read_author_series(AUTHOR_FILE, [c for c in codes if file_of(c) == AUTHOR_FILE])
    for path in OTHER_FILES.values():
        group = [c for c in codes if file_of(c) == path]
        if group:
            series.update(read_tracking(path, group)[0])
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
    report = {code: {"scaled": None, "to_gap": [], "filled": {}} for code in series}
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
        "files": {code: (file_of(code).name, sha256(file_of(code)))
                  for code in codes if file_of(code) != AUTHOR_FILE},
    }
