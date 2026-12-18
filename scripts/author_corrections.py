"""Известные ошибки файла автора и правила их учёта. Всё, что сборка меняет в значениях, записано здесь.

Правила (решения автора, 9 и 10 декабря 2026):
1. Все доли и ставки, записанные в файле как 0–1 (1 = 100%), при сборке умножаются на 100 — список SCALE.
2. Нули, признанные заглушкой (невозможные или полученные из пустых входов), считаются пропусками — только по явному
   списку KNOWN_SOURCE_ERRORS. Правило и перечень случаев — docs/SPEC.md (§6).
3. Пропуски Gini и rel_red для 14 стран (список SWIID_FILL_COUNTRIES) заполняются значениями из исходного SWIID 9.8 (только пропуски,
   существующие значения не трогаются).
"""

from wb_config import ROOT

SWIID_FILE = ROOT / "data/raw/Неравенство/dataverse_files/swiid9_8/swiid9_8/swiid9_8_summary.csv"

# Множители при сборке. Округление до 10 знаков после запятой убирает только шум чисел с плавающей точкой
# (в файле встречается 0.8340000000000001); на настоящие цифры значения оно не влияет.
# Не переводятся: индексы (tracking_index, coordination_index_LCT, *_GEN, Gini, strict_v5), порядковые шкалы, отношения
# P90/P50 (Wage9to5) и отношения шансов (he_*), деньги, годы, счётчики и ряды, уже записанные в процентах.
SCALE_CODES = ["Pub_SocExP_Total", "barg",  # 9 декабря 2026
               "ter_attain_25_34", "ter_attain_35_44", "pubaid_merged_ps_pc", "RR", "UE_COV", "SK_RR_S100",
               "SP_RR_S100", "PENCOV", "uz2inds", "TAX_S100"]  # 10 декабря 2026
SCALE_CODES += ["az2inds", "px2indst", "SK_COV", "WID_top1", "WID_bot50"]  # 18 декабря 2026, ветка data-2: в источниках доли 0–1, на сайте проценты
SCALE_CODES += ["exp_5-8_GDP_ps"]  # 18 декабря 2026, ветка edu-1: в файле отношение к ВВП на душу (0.38), на сайте проценты
SCALE = {code: 100 for code in SCALE_CODES}
SCALE_DECIMALS = 10
SCALE_NOTE = {code: "converted from fraction ×100" for code in SCALE_CODES}

# Известные ошибки исходного файла: нули, которых не может быть или которые получены из пустых входов. код -> {ISO3: [годы]}.
# Сборка проверяет, что в этих ячейках в файле действительно 0, иначе останавливается (список устарел).
KNOWN_SOURCE_ERRORS = {
    "Pub_SocExP_Total": {"LVA": [1995, 1996]},
    "Pub_SocExP_Cash": {"LVA": [1995, 1996], "SVN": [1995], "NOR": [1981, 1982, 1983, 1984]},
    "r_loan_new": {"MLT": [2022]},
    "UE_GEN": {"KOR": [2020]},
    "SP_RR_S100": {"SWE": [2020]},
    "he_odds_18-22": {"HRV": [1994], "POL": [1994, 1995]},
    "px2indst": {"EST": [2000, 2001]},
    "Tenure_av": {"GBR": list(range(2016, 2023))},
    "NY.GDP.MKTP.KD.ZG": {"GRC": [1990]},
}
_SOCX_NOTE = ("Impossible zeros in the author's file (cash benefits or total social expenditure "
              "cannot be 0); treated as gaps.")
KNOWN_SOURCE_ERRORS_NOTE = {
    "NY.GDP.MKTP.KD.ZG": ("Zero that looks like a missing value: Greece 1990 is exactly 0.0 while neighbouring years have "
                          "values (3.8 in 1989, 3.1 in 1991); treated as a gap."),
    "px2indst": ("Zero that looks like a value not computed: Estonia 2000-2001 is 0 although old-age pensions exist and "
                 "later years have values; treated as a gap."),
    "Tenure_av": ("Zero that looks like a missing value: United Kingdom 2016-2022 is 0 years of average job tenure while "
                  "earlier years are about 8-9 years; treated as a gap."),
    "Pub_SocExP_Total": _SOCX_NOTE,
    "Pub_SocExP_Cash": _SOCX_NOTE,
    "r_loan_new": ("Zero produced by an empty component: in SSFD.xlsx loan52 is blank for Malta 2022 while r_loan "
                   "is 0; treated as a gap."),
    "UE_GEN": ("Zero that looks like a calculation artefact: in the CWEP file UE_RR_S100 is blank for South Korea 2020 "
               "while UE_GEN is 0 (5.37 in 2019); treated as a gap."),
    "SP_RR_S100": ("Zero that looks like a year not computed: Sweden 2020 is 0 (53% in 2019) although public pensions "
                   "exist; treated as a gap."),
    "he_odds_18-22": ("Odds ratio 0 next to values of 13-47 in neighbouring years: taken to be an empty sample cell, "
                      "not a result; treated as a gap (author's decision, 2026-12-10)."),
}

# Условные значения источника (код, а не измерение): в данных сайта становятся пропусками, исходный файл не меняется.
# Причина должна быть записана в кодбуке источника. код -> значения.
SENTINEL_VALUES = {"uduratio": [1820]}  # кодбук SIED 4.46: бессрочная выплата записана как 1820 недель (35 лет)

# Дополнение из SWIID: коды показателей (совпадают с именами столбцов SWIID) и страны.
# Название страны в SWIID -> ISO3 (в SWIID Корея названа «Korea»).
SWIID_FILL_CODES = ["gini_disp", "gini_mkt", "rel_red"]
SWIID_FILL_COUNTRIES = {
    "Korea": "KOR", "North Macedonia": "MKD", "Serbia": "SRB", "Kosovo": "XKX", "Montenegro": "MNE",
    # Добавлено позже (решение автора): ранние годы, которых нет в файле автора.
    "Bangladesh": "BGD", "Hungary": "HUN", "Iran": "IRN", "Malaysia": "MYS", "Pakistan": "PAK",
    "Peru": "PER", "Philippines": "PHL", "Thailand": "THA", "Venezuela": "VEN"}
SWIID_FILL_NOTE = ("For these countries the values are taken directly from the SWIID 9.8 source file because "
                   "they are missing in the author's combined file; only gaps are filled, values are unchanged.")

# Определения по документации SWIID (https://fsolt.org/swiid/, страница открыта 9 декабря 2026).
SWIID_DEFINITIONS = {
    "gini_disp": ("Gini index of inequality in disposable (post-tax, post-transfer) income, standardized "
                  "to the Luxembourg Income Study (SWIID)."),
    "gini_mkt": ("Gini index of inequality in market (pre-tax, pre-transfer) income, standardized "
                 "to the Luxembourg Income Study (SWIID)."),
    "rel_red": ("Relative redistribution: market-income inequality minus disposable-income inequality, "
                "divided by market-income inequality (SWIID)."),
}
SWIID_DEFINITION_NOTE = "From the SWIID documentation, fsolt.org/swiid (checked 2026-12-09)."
