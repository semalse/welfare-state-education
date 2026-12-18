"""Тесты сборки данных. Запуск:  python -X utf8 -m unittest discover -s tests -v"""

import csv
import json
from decimal import Decimal
import sys
import tempfile
import unittest
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

from author_corrections import (KNOWN_SOURCE_ERRORS, SCALE, SENTINEL_VALUES, SWIID_FILE, SWIID_FILL_COUNTRIES)  # noqa: E402
from author_data import (AUTHOR_FILE, AUTHOR_SERIES, TRACKING_FILE, apply_corrections,  # noqa: E402
                         author_catalog_rows, read_author_series)
from build_web_data import build, correct_series  # noqa: E402
from compare_wb import compare, table_values  # noqa: E402
from data2_series import SPECS, WB_LICENCE  # noqa: E402
from wb_config import CATALOG as ROOT_CATALOG, COUNTRIES, OUT, SERIES, SNAPSHOT, WB_KNOWN_ERRORS, catalog_rows  # noqa: E402

# Формулировки, сверенные с условиями использования источников (декабрь 2026).
ESS_LICENCE = "CC BY-NC-SA 4.0 (ESS data); derived series are shared under the same licence"
UIS_LICENCE = "CC BY-SA 4.0 (UIS Data Browser terms)"
OECD_LICENCE = "OECD terms: free use with attribution; third-party data may carry additional terms (see OECD metadata)"
ICTWSS_LICENCE = "free access; attribution required"
CWEP_CITATION = ("Scruggs, L. A., & Ramalho Tafoya, G. (2022). Fifty years of welfare state generosity. "
                 "Social Policy & Administration, 56(5), 791–807. Data: Comparative Welfare Entitlements Project "
                 '(CWEP), file "CWEP Global 2022"')
CHECKED = {ESS_LICENCE, UIS_LICENCE, OECD_LICENCE, ICTWSS_LICENCE, WB_LICENCE}


def licence_ok(text):
    # edu-1: формулировки из метаданных рядов файла автора («CC BY 4.0 (World Bank series metadata…)») и «not stated».
    return (text in CHECKED or "attribution required" in text or text == "not stated"
            or text.startswith("CC BY 4.0 (World Bank series metadata"))


BATCH8 = [spec["code"] for spec in SPECS]  # ветка data-2: 52 показателя восьми блоков
CODE = "SP.POP.TOTL"
BATCH1 = ["gini_disp", "gini_mkt", "rel_red", "Pub_SocExP_Total", "Pub_SocExP_Cash"]
BATCH2 = ["gov_party", "Coord", "Level", "tu_dens", "barg", "coordination_index_LCT",
          "Wage9to5", "turn12_25-54", "strict_v5"]
ORDINAL = ["gov_party", "Coord", "Level"]
BATCH3 = ["exp_ter_UIS", "ExpShare_5-8_gov", "voc_perc", "sch_types", "age_sel", "ter_attain_25_34",
          "ter_attain_35_44", "tracking_index", "he_cohort_25_34", "he_odds_18-22"]
FROM_TRACKING = ["sch_types", "age_sel"]  # читаются из tracking_t_all.xlsx, остальное — из welfare_df.csv
BATCH4 = ["pubaid_merged", "pubaid_merged_ps_pc", "r_grant_new", "r_loan_new", "Gov_grants_share", "Loan_share",
          "Grant_amount", "Loan_amount", "Tuit_pub_bach"]
# Шестая порция (edu-1): 34 показателя образования. Список повторён намеренно (как и остальные порции).
BATCH6 = ["ExpGDP_Prim-Ter_total", "ExpGDP_5-8_total", "ExpGDP_1-4_Gov", "ExpGDP_1to8_Gov", "ExpGDP_5-8_Pr",
          "ExpGDP_1to8_Pr", "Exp_1-4_gov_share", "Exp_5-8_gov_share", "exp_5-8_GDP_ps", "Exp_perst_1-8_pub",
          "attain_25-64_TE", "attain_25-64_belowUS", "attain_25-64_USPS", "relearn_25-64_5-8", "relearn_25-64_belowUS",
          "SE.TER.ENRR", "SE.TER.CMPL.ZS", "SE.SCH.LIFE", "UIS.EA.MEAN.1T6.AG25T99", "SE.TER.PRIV.ZS", "SE.COM.DURS",
          "UIS.YEARS.FC.FREE.1T3", "SE.PRM.AGES", "LO.PISA.MAT", "LO.PISA.REA", "LO.PISA.SCI", "LO.PIAAC.LIT",
          "LO.PIAAC.NUM", "OECD.TSAL.3.E15", "SE.PRM.ENRL.TC.ZS", "SL.UEM.NEET.ZS", "SE.XPD.TOTL.GB.ZS", "SE.PRE.ENRR",
          "Odds_all"]
# Названия локальных папок не должны попасть в публичные данные (записаны кодами символов, чтобы не повторять их в тексте).
PRIVATE_MARKERS = ("\u041e\u0431\u0440\u0430\u0437\u043e\u0432\u0430\u043d\u0438\u0435", "data" + "/raw", "PISA" + "_system")
# Седьмая порция (edu-2): показатели уровня системы из таблиц PISA 2022.
BATCH7 = ["PISA22.SES.STRENGTH.MAT", "PISA22.LOWPERF.MAT", "PISA22.BETWEEN.MAT", "PISA22.VOCATIONAL", "PISA22.ABILITY.GROUP",
          "PISA22.STR"]
# 12 рядов edu-1 переведены с welfare_df.csv (где часть значений округлена) на исходные таблицы автора (edu-2).
FROM_SOURCE_TABLES = ["ExpGDP_Prim-Ter_total", "ExpGDP_1-4_Gov", "ExpGDP_1to8_Gov", "Exp_1-4_gov_share", "Exp_5-8_gov_share",
                      "Exp_perst_1-8_pub", "SE.TER.CMPL.ZS", "SE.SCH.LIFE", "UIS.EA.MEAN.1T6.AG25T99", "LO.PIAAC.LIT",
                      "LO.PIAAC.NUM", "Odds_all"]
RARE = {"LO.PISA.MAT", "LO.PISA.REA", "LO.PISA.SCI", "LO.PIAAC.LIT", "LO.PIAAC.NUM", "Odds_all"}  # с пометкой о редких наблюдениях
BATCH5 = ["RR", "UE_COV", "SK_RR_S100", "SP_RR_S100", "TOT_GEN", "UE_GEN", "SK_GEN", "P_GEN", "PENCOV", "uz2inds",
          "TAX_S100"]
CWEP = [c for c in BATCH5 if c not in ("RR", "uz2inds")]
HE_ZEROS = [("HRV", "1994"), ("POL", "1994"), ("POL", "1995")]
GAPS_2020 = {"UE_GEN": ("KOR", "2020"), "SP_RR_S100": ("SWE", "2020")}
FROM_FIN = BATCH4[4:]  # читаются из fin_all.xlsx, остальные четыре — из welfare_df.csv


def fake_snapshot():
    return {
        "downloaded": "2000-01-01",
        "missing_countries": [],
        "missing_license": [],
        "series": {CODE: {
            "name": "Test", "database": "Test base", "source_organization": "", "license": "CC BY-4.0",
            "values": {"AUT": {"2000": 0, "2002": 5.5}},
        }},
    }


# Ряды, переведённые из долей в проценты (решения автора 9 и 10 декабря 2026). Список повторён здесь намеренно:
# если конфигурация сборки изменится, тест это заметит.
PERCENT = {"Pub_SocExP_Total", "barg", "ter_attain_25_34", "ter_attain_35_44", "pubaid_merged_ps_pc", "RR", "UE_COV",
           "SK_RR_S100", "SP_RR_S100", "PENCOV", "uz2inds", "TAX_S100", "exp_5-8_GDP_ps",
           "az2inds", "px2indst", "SK_COV", "WID_top1", "WID_bot50"}


def expected_value(code, text):
    """Значение на сайте по тексту ячейки источника: доли — в 100 раз больше (в Decimal, до 10 знаков)."""
    return float(round(Decimal(text) * 100, 10)) if code in PERCENT else float(text)


def files(folder):
    return {p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob("*.json")}


class BuildTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.out = Path(temp.name)
        self.missing = build(fake_snapshot(), {CODE: "Block"}, self.out)

    def load(self, name):
        return json.loads((self.out / name).read_text(encoding="utf-8"))

    def test_gap_stays_gap_and_real_zero_stays_zero(self):
        self.assertEqual(self.load(f"values/{CODE}.json"), {"AUT": {"2000": 0, "2002": 5.5}})

    def test_description(self):
        item = self.load("indicators.json")[0]
        self.assertEqual((item["year_min"], item["year_max"], item["countries"]), (2000, 2002, 1))
        self.assertEqual(item["coverage"], round(2 / (len(COUNTRIES) * 24), 4))
        self.assertEqual((item["type"], item["license"]), ("level", "CC BY-4.0"))

    def test_missing_series_and_countries_are_listed(self):
        self.assertEqual(len(self.missing["series"]), len(SERIES) - 1)
        self.assertEqual(len(self.missing["countries_without_values"][CODE]), len(COUNTRIES) - 1)

    def test_repeat_gives_same_bytes(self):
        first = files(self.out)
        build(fake_snapshot(), {CODE: "Block"}, self.out)
        self.assertEqual(files(self.out), first)


class ConfigTest(unittest.TestCase):
    def test_16_series_all_in_catalog(self):
        self.assertEqual(len(SERIES), 16)
        self.assertEqual(set(catalog_rows()), set(SERIES))

    def test_44_author_series_all_in_catalog(self):
        self.assertEqual(list(AUTHOR_SERIES), BATCH1 + BATCH2 + BATCH3 + BATCH4 + BATCH5 + BATCH6 + BATCH7 + BATCH8)
        self.assertEqual(set(author_catalog_rows()), set(AUTHOR_SERIES))
        self.assertFalse(set(AUTHOR_SERIES) & set(SERIES))
        for cfg in AUTHOR_SERIES.values():
            self.assertIn(cfg["type"], {"relative", "level", "index", "ordinal"})
            self.assertIsInstance(cfg["unit_verified"], bool)
            self.assertTrue(licence_ok(cfg["license"]))

    def test_72_unique_countries(self):
        self.assertEqual(len(COUNTRIES), 72)
        self.assertEqual(len(set(COUNTRIES.values())), 72)


class CompareTest(unittest.TestCase):
    def test_counts(self):
        new = {1: 100.0, 2: 100.0, 3: 100.0, 4: 1.0}
        old = {1: 100.0, 2: 100.01, 3: 200.0, 5: 1.0}
        self.assertEqual(compare(new, old),
                         {"same": 1, "close": 1, "differ": 1, "only_local": 1, "only_snapshot": 1})

    def test_missing_marks_are_not_numbers(self):
        rows = [["Country", "Year", CODE], ["Austria", "2000", ".."], ["Austria", "2001", ""],
                ["Austria", "2002", "0"]]
        self.assertEqual(table_values(rows), {CODE: {("AUT", 2002): 0.0}})


AUTHOR_HEADER = "Country,Year,gini_disp,gini_mkt,rel_red,Pub_SocExP_Total,Pub_SocExP_Cash\n"
CODES = list(AUTHOR_SERIES)
READER_CODES = BATCH1


class AuthorReaderTest(unittest.TestCase):
    def read(self, text):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        path = Path(temp.name) / "a.csv"
        path.write_text(AUTHOR_HEADER + text, encoding="utf-8")
        return read_author_series(path, READER_CODES)

    def test_gap_is_absent_zero_is_kept_values_unchanged(self):
        got = self.read("Austria,2000,30.5,,,0.0,0\nAustria,2001,,40,,,\n")
        self.assertEqual(got["gini_disp"], {"AUT": {"2000": 30.5}})
        self.assertEqual(got["gini_mkt"], {"AUT": {"2001": 40.0}})
        self.assertEqual(got["Pub_SocExP_Total"], {"AUT": {"2000": 0.0}})
        self.assertEqual(got["Pub_SocExP_Cash"], {"AUT": {"2000": 0.0}})
        self.assertEqual(got["rel_red"], {})

    def test_country_without_values_is_not_in_series(self):
        got = self.read("Austria,2000,,,,,\nBelgium,2000,1,,,,\n")
        self.assertEqual(set(got["gini_disp"]), {"BEL"})

    def test_bad_input_is_an_error_not_a_gap(self):
        with self.assertRaises(ValueError):
            self.read("Austria,2000,abc,,,,\n")
        with self.assertRaises(ValueError):
            self.read("Atlantis,2000,1,,,,\n")
        with self.assertRaises(ValueError):
            self.read("Austria,2000,1,,,,\nAustria,2000,2,,,,\n")


class CorrectionsTest(unittest.TestCase):
    def test_scale_only_total_and_without_float_noise(self):
        series = {"Pub_SocExP_Total": {"AUT": {"2000": 0.2559, "2001": 0.18539999999999998}},
                  "Pub_SocExP_Cash": {"AUT": {"2000": 13.68}}}
        report = apply_corrections(series, {}, errors={})
        self.assertEqual(series["Pub_SocExP_Total"], {"AUT": {"2000": 25.59, "2001": 18.54}})
        self.assertEqual(series["Pub_SocExP_Cash"], {"AUT": {"2000": 13.68}})
        self.assertEqual(report["Pub_SocExP_Total"]["scaled"], "converted from fraction ×100")
        self.assertIsNone(report["Pub_SocExP_Cash"]["scaled"])

    def test_listed_zeros_become_gaps_others_stay(self):
        series = {"Pub_SocExP_Cash": {"LVA": {"1995": 0.0, "1996": 0.0, "1997": 11.01, "2000": 0.0},
                                      "SVN": {"1995": 0.0}, "NOR": {y: 0.0 for y in ("1981", "1982", "1983", "1984")}
                                      | {"1986": 0.38}}}
        report = apply_corrections(series, {})
        cash = series["Pub_SocExP_Cash"]
        self.assertEqual(cash, {"LVA": {"1997": 11.01, "2000": 0.0}, "NOR": {"1986": 0.38}})  # 2000: ноль не из списка
        self.assertEqual(len(report["Pub_SocExP_Cash"]["to_gap"]), 7)

    def test_stale_list_stops_the_build(self):
        with self.assertRaises(ValueError):
            apply_corrections({"Pub_SocExP_Cash": {"LVA": {"1995": 5.0, "1996": 0.0}, "SVN": {"1995": 0.0},
                                                   "NOR": {y: 0.0 for y in ("1981", "1982", "1983", "1984")}}}, {})

    def test_swiid_fills_only_gaps_of_listed_countries(self):
        row = lambda g, r: {"gini_disp": g, "gini_mkt": g, "rel_red": r}  # noqa: E731
        swiid = {("KOR", 2000): row("31.5", ""), ("KOR", 2001): row("32", "5.5"), ("SRB", 2010): row("30", "")}
        series = {c: {} for c in AUTHOR_SERIES}
        series["gini_disp"] = {"KOR": {"2001": 99.9}}  # уже есть: не перезаписывается
        report = apply_corrections(series, swiid, errors={})
        self.assertEqual(series["gini_disp"], {"KOR": {"2000": 31.5, "2001": 99.9}, "SRB": {"2010": 30.0}})
        self.assertEqual(series["rel_red"], {"KOR": {"2001": 5.5}})  # пустое в SWIID пропуском и остаётся
        self.assertEqual(report["gini_disp"]["filled"], {"KOR": [2000], "SRB": [2010]})
        self.assertEqual(series["Pub_SocExP_Cash"], {})


class PlaceholderZeroTest(unittest.TestCase):
    """Правило SPEC §6: нули, признанные заглушкой, — пропуски. Каждый случай перечислен явно."""

    CASES = {
        "Pub_SocExP_Total": {"LVA": [1995, 1996]},
        "Pub_SocExP_Cash": {"LVA": [1995, 1996], "SVN": [1995], "NOR": [1981, 1982, 1983, 1984]},
        "r_loan_new": {"MLT": [2022]},
        "UE_GEN": {"KOR": [2020]},
        "SP_RR_S100": {"SWE": [2020]},
        "he_odds_18-22": {"HRV": [1994], "POL": [1994, 1995]},
        "px2indst": {"EST": [2000, 2001]},
        "Tenure_av": {"GBR": [2016, 2017, 2018, 2019, 2020, 2021, 2022]},
        "NY.GDP.MKTP.KD.ZG": {"GRC": [1990]},
    }

    def test_the_lists_are_exactly_the_decided_cases(self):
        self.assertEqual(KNOWN_SOURCE_ERRORS, self.CASES)
        self.assertEqual(WB_KNOWN_ERRORS, {"SE.XPD.TOTL.GD.ZS": {"TUR": [1998]}})
        self.assertEqual(set(SCALE), PERCENT)

    def test_each_author_case_becomes_a_gap_and_other_zeros_stay(self):
        series = {code: {iso3: {str(y): 0.0 for y in years} | {"1900": 0.0} for iso3, years in countries.items()}
                  for code, countries in self.CASES.items()}
        apply_corrections(series, {})
        for code, countries in self.CASES.items():
            for iso3 in countries:
                self.assertEqual(series[code][iso3], {"1900": 0.0}, (code, iso3))

    def test_turkey_1998_is_a_gap_and_the_snapshot_is_not_changed(self):
        values = {"TUR": {"1997": 3.0, "1998": 0}, "AUT": {"1998": 0}}
        built, to_gap = correct_series("SE.XPD.TOTL.GD.ZS", values)
        self.assertEqual(built, {"TUR": {"1997": 3.0}, "AUT": {"1998": 0}})
        self.assertEqual(values["TUR"], {"1997": 3.0, "1998": 0})
        self.assertEqual(to_gap, [{"country": "TUR", "year": 1998, "original": 0}])
        with self.assertRaises(ValueError):
            correct_series("SE.XPD.TOTL.GD.ZS", {"TUR": {"1998": 2.5}})

    def test_shares_become_exactly_100_times_larger_and_gaps_stay(self):
        series = {code: {"AUT": {"2000": 0.07, "2002": 1.17, "2003": 0.0}} for code in PERCENT}
        apply_corrections(series, {}, errors={})
        for code in PERCENT:
            self.assertEqual(series[code], {"AUT": {"2000": 7.0, "2002": 117.0, "2003": 0.0}}, code)


class AuthorBuildTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.out = Path(temp.name)
        self.author = {
            "series": {c: {} for c in CODES}, "catalog": author_catalog_rows(),
            "file": "a.csv", "sha256": "0" * 64}
        self.author["series"]["gini_disp"] = {"AUT": {"2000": 30.5, "2003": 0.0}}
        self.author["series"]["Pub_SocExP_Total"] = {"BEL": {"2010": 0.25}}
        self.missing = build(fake_snapshot(), {CODE: "Block"}, self.out, self.author)
        self.items = {i["code"]: i for i in json.loads((self.out / "indicators.json").read_text("utf-8"))}

    def test_structure_of_metadata(self):
        needed = {"block", "code", "name", "unit", "type", "source", "license", "definition", "unit_verified",
                  "source_version", "downloaded", "year_min", "year_max", "coverage", "countries"}
        for code in CODES:
            self.assertLessEqual(needed, set(self.items[code]), code)
            self.assertIn(self.items[code]["type"], {"relative", "level", "index", "ordinal"})
            self.assertIsInstance(self.items[code]["unit_verified"], bool)
        self.assertEqual(self.items["gini_disp"]["source_version"], "SWIID 9.8 (December 2024)")
        self.assertEqual(self.items["gini_disp"]["block"], "Inequality and poverty")

    def test_values_and_gaps(self):
        values = json.loads((self.out / "values/gini_disp.json").read_text("utf-8"))
        self.assertEqual(values, {"AUT": {"2000": 30.5, "2003": 0.0}})
        item = self.items["gini_disp"]
        self.assertEqual((item["year_min"], item["year_max"], item["countries"]), (2000, 2003, 1))
        self.assertEqual(item["coverage"], round(2 / (len(COUNTRIES) * 24), 4))

    def test_countries_outside_file_are_listed_as_no_data(self):
        self.assertEqual(len(self.missing["countries_without_values"]["gini_disp"]), len(COUNTRIES) - 1)
        self.assertEqual(len(self.missing["countries_without_values"]["rel_red"]), len(COUNTRIES))
        self.assertEqual(self.missing["author_series"], [])

    def test_without_author_nothing_is_added(self):
        build(fake_snapshot(), {CODE: "Block"}, self.out)
        self.assertEqual([i["code"] for i in json.loads((self.out / "indicators.json").read_text("utf-8"))], [CODE])

    def test_repeat_gives_same_bytes(self):
        first = files(self.out)
        build(fake_snapshot(), {CODE: "Block"}, self.out, self.author)
        self.assertEqual(files(self.out), first)


@unittest.skipUnless(SNAPSHOT.exists() and (OUT / "indicators.json").exists(),
                     "нет снимка или web/data: сначала запустите скачивание и сборку")
class RealDataTest(unittest.TestCase):
    def test_json_equals_snapshot(self):
        snapshot = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
        indicators = json.loads((OUT / "indicators.json").read_text(encoding="utf-8"))
        self.assertEqual({i["code"] for i in indicators}, set(SERIES) | set(AUTHOR_SERIES))
        for code in SERIES:
            built = json.loads((OUT / "values" / f"{code}.json").read_text(encoding="utf-8"))
            expected = {iso3: dict(by_year) for iso3, by_year in snapshot["series"][code]["values"].items()}
            if code == "SE.XPD.TOTL.GD.ZS":  # единственная правка рядов банка
                self.assertEqual(expected["TUR"].pop("1998"), 0)
            self.assertEqual(built, expected, code)


SWIID_SUMMARY = (AUTHOR_FILE.parent / "Неравенство/dataverse_files/swiid9_8/swiid9_8/swiid9_8_summary.csv")
# Контрольные значения, выписанные из welfare_df.csv вручную: (код, страна в файле, ISO3, год, значение).
SPOT = [
    ("gini_disp", "Germany", "DEU", "2020", 30.0), ("gini_disp", "Sweden", "SWE", "2010", 27.0),
    ("gini_mkt", "United States", "USA", "2015", 52.5), ("rel_red", "Finland", "FIN", "2010", 47.1),
    ("Pub_SocExP_Total", "France", "FRA", "2020", 34.88), ("Pub_SocExP_Total", "Germany", "DEU", "2019", 25.59),
    ("gini_disp", "South Korea", "KOR", "2010", None), ("gini_mkt", "Serbia", "SRB", "2015", None),
    ("Pub_SocExP_Cash", "Germany", "DEU", "2019", 13.68), ("Pub_SocExP_Cash", "France", "FRA", "2020", 21.77),
]


@unittest.skipUnless(AUTHOR_FILE.exists() and (OUT / "indicators.json").exists(),
                     "нет файла автора или web/data: сначала запустите сборку")
class RealAuthorDataTest(unittest.TestCase):
    """Сверка web/data с исходным файлом: читаем его заново, по номерам столбцов, независимо от сборки."""

    @classmethod
    def setUpClass(cls):
        with open(AUTHOR_FILE, encoding="utf-8-sig", newline="") as fh:
            rows = list(csv.reader(fh))
        head = rows[0]
        cls.raw = {}
        cls.cells = {}  # код: {(страна, год): текст ячейки}
        for code in BATCH1 + BATCH2:
            j = head.index(code)
            cls.cells[code] = {(r[0], r[1]): r[j] for r in rows[1:]}
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text("utf-8"))}
        cls.missing = json.loads((OUT / "missing.json").read_text("utf-8"))

    def values(self, code):
        return json.loads((OUT / "values" / f"{code}.json").read_text("utf-8"))

    def expected(self, code):
        """Что должно лежать в web/data: исходный файл + три правки автора, посчитанные здесь заново."""
        out = {}
        for (country, year), text in self.cells[code].items():
            if text == "":
                continue
            value = expected_value(code, text)
            out.setdefault(COUNTRIES[country], {})[year] = value
        for iso3, years in KNOWN_SOURCE_ERRORS.get(code, {}).items():
            for year in years:
                self.assertEqual(out[iso3][str(year)], 0.0)
                del out[iso3][str(year)]
        if code in ("gini_disp", "gini_mkt", "rel_red") and SWIID_FILE.exists():
            with open(SWIID_FILE, encoding="utf-8", newline="") as fh:
                for r in csv.DictReader(fh):
                    iso3 = SWIID_FILL_COUNTRIES.get(r["country"])
                    if iso3 and r[code] != "" and r["year"] not in out.get(iso3, {}):
                        out.setdefault(iso3, {})[r["year"]] = float(r[code])
        return out

    def test_every_cell_matches_the_source(self):
        for code in BATCH1 + BATCH2:
            built, expected = self.values(code), self.expected(code)
            self.assertEqual(set(built), set(expected), code)
            for iso3 in expected:
                self.assertEqual(set(built[iso3]), set(expected[iso3]), (code, iso3))
                for year, value in expected[iso3].items():
                    self.assertAlmostEqual(built[iso3][year], value, delta=1e-9, msg=(code, iso3, year))

    def test_no_zero_where_source_has_gap(self):
        filled = {"gini_disp", "gini_mkt", "rel_red"}
        for code in BATCH1 + BATCH2:
            built = self.values(code)
            for (country, year), text in self.cells[code].items():
                iso3 = COUNTRIES[country]
                got = built.get(iso3, {}).get(year)
                if text == "":
                    if not (code in filled and iso3 in SWIID_FILL_COUNTRIES.values()):
                        self.assertIsNone(got, (code, country, year))
                    else:
                        self.assertNotEqual(got, 0.0, (code, country, year))
                elif float(text) == 0 and int(year) in KNOWN_SOURCE_ERRORS.get(code, {}).get(iso3, []):
                    self.assertIsNone(got, (code, country, year))
                elif float(text) == 0:
                    self.assertEqual(got, 0.0, (code, country, year))

    def test_known_source_errors_are_gaps(self):
        for iso3, year in [("LVA", "1995"), ("LVA", "1996")]:
            for code in ("Pub_SocExP_Total", "Pub_SocExP_Cash"):
                self.assertNotIn(year, self.values(code).get(iso3, {}))
        cash = self.values("Pub_SocExP_Cash")
        for iso3, year in [("SVN", "1995"), ("NOR", "1981"), ("NOR", "1982"), ("NOR", "1983"), ("NOR", "1984")]:
            self.assertNotIn(year, cash.get(iso3, {}))
        self.assertEqual(cash["NOR"]["1986"], 0.38)  # значение источника не меняется
        self.assertEqual(cash["NOR"]["1987"], 0.37)
        self.assertEqual(len(self.items["Pub_SocExP_Total"]["known_source_errors"]["values_set_to_gap"]), 2)
        self.assertEqual(len(self.items["Pub_SocExP_Cash"]["known_source_errors"]["values_set_to_gap"]), 7)

    def test_swiid_fill_counts_and_metadata(self):
        counts = {"KOR": 58, "MKD": 26, "MNE": 1, "SRB": 10, "XKX": 5,
                  "BGD": 11, "HUN": 13, "IRN": 6, "MYS": 5, "PAK": 11, "PER": 3, "PHL": 14, "THA": 13, "VEN": 13}
        for code in ("gini_disp", "gini_mkt"):
            fill = self.items[code]["filled_from_source"]
            self.assertEqual({c: len(y) for c, y in fill["years_by_country"].items()}, counts)
            self.assertEqual(fill["values_added"], 189)
            self.assertEqual(min(fill["years_by_country"]["PHL"]), 1961)
            self.assertEqual(max(fill["years_by_country"]["PHL"]), 1974)
            self.assertIn("taken directly from the SWIID", fill["note"])
        self.assertEqual({c: len(y) for c, y in self.items["rel_red"]["filled_from_source"]["years_by_country"].items()},
                         {"KOR": 38, "SRB": 10})
        self.assertNotIn("filled_from_source", self.items["Pub_SocExP_Total"])
        for code in ("gini_disp", "gini_mkt", "rel_red"):
            self.assertTrue(self.items[code]["definition"])

    def test_structure_and_countries(self):
        for code in BATCH1 + BATCH2:
            item = self.items[code]
            built = self.values(code)
            self.assertEqual(item["countries"], sum(
                any(2000 <= int(y) <= 2023 for y in by_year) for by_year in built.values()))
            self.assertEqual(self.missing["countries_without_values"].get(code, []),
                             sorted(set(COUNTRIES.values()) - set(built)))
            self.assertTrue(set(built) <= set(COUNTRIES.values()))
            self.assertEqual(item["source_file"], "welfare_df.csv")

    def test_total_converted_to_percent(self):
        total = self.values("Pub_SocExP_Total")
        biggest = max(v for by_year in total.values() for v in by_year.values())
        self.assertAlmostEqual(biggest, 34.88, delta=1e-9)
        self.assertEqual(total["FRA"]["2020"], 34.88)  # без шума чисел с плавающей точкой
        self.assertEqual(self.items["Pub_SocExP_Total"]["unit"], self.items["Pub_SocExP_Cash"]["unit"])
        self.assertEqual(self.items["Pub_SocExP_Total"]["value_transform"], "converted from fraction ×100")
        self.assertNotIn("value_transform", self.items["Pub_SocExP_Cash"])

    @unittest.skipUnless(SWIID_SUMMARY.exists(), "нет исходного файла SWIID 9.8")
    def test_gini_equals_swiid_9_8_summary(self):
        names = {"Korea": "South Korea", "Slovakia": "Slovak Republic"}
        with open(SWIID_SUMMARY, encoding="utf-8", newline="") as fh:
            swiid = {(names.get(r["country"], r["country"]), r["year"]): r for r in csv.DictReader(fh)}
        for code in ("gini_disp", "gini_mkt", "rel_red"):
            built = self.values(code)
            for iso3, by_year in built.items():
                country = next(n for n, i in COUNTRIES.items() if i == iso3)
                for year, value in by_year.items():
                    self.assertEqual(float(swiid[(country, year)][code]), value, (code, country, year))


@unittest.skipUnless(AUTHOR_FILE.exists() and (OUT / "indicators.json").exists(),
                     "нет файла автора или web/data: сначала запустите сборку")
class RealBatch2Test(unittest.TestCase):
    """Вторая порция (data-batch-2). Исходный файл читается заново отдельным кодом на стандартной библиотеке."""

    RANGES = {"gov_party": (1, 5), "Coord": (1, 5), "Level": (1, 5), "tu_dens": (0, 100), "barg": (0, 100),
              "coordination_index_LCT": (0, 1), "Wage9to5": (1, 10), "turn12_25-54": (0, 100), "strict_v5": (0, 6)}

    @classmethod
    def setUpClass(cls):
        with open(AUTHOR_FILE, encoding="utf-8-sig", newline="") as fh:
            rows = list(csv.reader(fh))
        head = rows[0]
        cls.cells = {}
        for code in BATCH2:
            assert head.count(code) == 1, code
            j = head.index(code)
            cls.cells[code] = {(r[0], r[1]): r[j] for r in rows[1:]}
        cls.names = {r[0] for r in rows[1:]}
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text("utf-8"))}
        cls.missing = json.loads((OUT / "missing.json").read_text("utf-8"))

    def values(self, code):
        return json.loads((OUT / "values" / f"{code}.json").read_text("utf-8"))

    def test_all_country_names_are_in_the_72(self):
        self.assertEqual(self.names - set(COUNTRIES), set())

    def test_every_cell_is_checked_both_ways(self):
        for code in BATCH2:
            built = self.values(code)
            nonempty = 0
            for (country, year), text in self.cells[code].items():
                got = built.get(COUNTRIES[country], {}).get(year)
                if text.strip() == "":
                    self.assertIsNone(got, (code, country, year))  # пропуск остался пропуском
                else:
                    nonempty += 1
                    # значение не изменено; единственный пересчёт — barg из доли в проценты (считаем точно, через Decimal)
                    expected = expected_value(code, text)
                    self.assertAlmostEqual(got, expected, delta=1e-9, msg=(code, country, year))
            self.assertEqual(sum(len(y) for y in built.values()), nonempty, code)  # и ничего лишнего

    def test_zeros_are_only_where_the_source_has_zero(self):
        for code in BATCH2:
            source_zeros = {(COUNTRIES[c], y) for (c, y), t in self.cells[code].items()
                            if t.strip() != "" and float(t) == 0}
            built_zeros = {(iso3, y) for iso3, by_year in self.values(code).items()
                           for y, v in by_year.items() if v == 0}
            self.assertEqual(built_zeros, source_zeros, code)
        # единственный ноль — настоящий минимум индекса автора (мин-макс шкала), он остаётся нулём
        self.assertEqual(self.values("coordination_index_LCT")["TUR"]["2018"], 0.0)

    def test_three_scales_are_ordinal_and_others_are_not(self):
        for code in BATCH2:
            self.assertEqual(self.items[code]["type"] == "ordinal", code in ORDINAL, code)
        for code in ORDINAL:
            item = self.items[code]
            self.assertEqual(item["valid_range"], [1, 5])
            self.assertEqual(item["unit"], "scale 1-5")
            values = {v for by_year in self.values(code).values() for v in by_year.values()}
            self.assertEqual(values, {1.0, 2.0, 3.0, 4.0, 5.0})  # только целые 1-5, все пять ступеней есть

    def test_values_stay_inside_valid_ranges(self):
        for code, (low, high) in self.RANGES.items():
            values = [v for by_year in self.values(code).values() for v in by_year.values()]
            self.assertTrue(all(low <= v <= high for v in values), code)
            self.assertTrue(all(v >= 0 for v in values), code)

    def test_metadata_structure(self):
        needed = {"block", "code", "name", "unit", "type", "source", "source_organization", "source_url",
                  "source_version", "license", "license_verified", "definition", "unit_verified", "year_min",
                  "year_max", "coverage", "countries", "origin", "source_file", "source_file_sha256"}
        for code in BATCH2:
            item = self.items[code]
            self.assertLessEqual(needed, set(item), code)
            self.assertTrue(licence_ok(item["license"]))
            self.assertIs(item["license_verified"], item["license"] in CHECKED)
            self.assertTrue(item["definition"], code)
            self.assertEqual(item["origin"], "author_file")
            self.assertEqual(item["countries"], sum(
                any(2000 <= int(y) <= 2023 for y in by_year) for by_year in self.values(code).values()))
            self.assertEqual(self.missing["countries_without_values"].get(code, []),
                             sorted(set(COUNTRIES.values()) - set(self.values(code))))

    def test_coordination_index_is_marked_as_author_index(self):
        item = self.items["coordination_index_LCT"]
        self.assertIs(item["author_index"], True)
        self.assertIs(item["inputs_gap_filled"], True)
        self.assertEqual(item["derived_from"], ["Level", "Coord", "turn_25-54"])
        for name in ("Level", "Coord", "turn_25-54", "factor analysis"):
            self.assertIn(name, item["definition"])
        self.assertIn("gaps", item["definition_note"])

    def test_only_barg_is_converted_in_batch_2(self):
        for code in BATCH2:
            self.assertEqual("value_transform" in self.items[code], code == "barg", code)
            for key in ("known_source_errors", "filled_from_source"):
                self.assertNotIn(key, self.items[code], (code, key))

    def test_barg_is_percent(self):
        item = self.items["barg"]
        self.assertEqual((item["unit"], item["value_transform"], item["unit_note"]),
                         ("% of employees", "converted from fraction ×100", "converted from fraction ×100"))
        barg = self.values("barg")
        self.assertEqual(barg["COL"]["2010"], 0.7)   # без шума чисел с плавающей точкой
        self.assertEqual(barg["GRC"]["2011"], 100.0)
        self.assertEqual(barg["GRC"]["2012"], 51.5)

    def test_level_and_coord_note_the_difference_from_ictwss(self):
        for code in ("Level", "Coord"):
            for country in ("Belgium", "Colombia", "Chile", "India", "Romania"):
                self.assertIn(country, self.items[code]["note"])
        self.assertEqual([c for c in BATCH2 if "note" in self.items[c]], ["Coord", "Level"])


def xlsx_rows(path, sheet_number=1):
    """Лист .xlsx (по номеру) — своим кодом (без scripts/read_xlsx.py), чтобы сверка была независимой."""
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            shared = ["".join(t.text or "" for t in si.iter(ns + "t"))
                      for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(ns + "si")]
        sheet = ET.fromstring(z.read(f"xl/worksheets/sheet{sheet_number}.xml"))
    rows = []
    for row in sheet.iter(ns + "row"):
        cells = {}
        for c in row.findall(ns + "c"):
            letter = c.get("r").rstrip("0123456789")
            v = c.find(ns + "v")
            text = "" if v is None else v.text
            cells[letter] = shared[int(text)] if c.get("t") == "s" and text else text
        rows.append(cells)
    return rows


@unittest.skipUnless(AUTHOR_FILE.exists() and TRACKING_FILE.exists() and (OUT / "indicators.json").exists(),
                     "нет исходных файлов или web/data: сначала запустите сборку")
class RealBatch3Test(unittest.TestCase):
    """Третья порция (data-batch-3): блок Education. Значения не пересчитываются."""

    @classmethod
    def setUpClass(cls):
        with open(AUTHOR_FILE, encoding="utf-8-sig", newline="") as fh:
            rows = list(csv.reader(fh))
        head = [name.strip() for name in rows[0]]
        cls.source = {}  # код: {(ISO3, год): текст непустой ячейки}
        for code in BATCH3:
            if code in FROM_TRACKING:
                continue
            assert head.count(code) == 1, code
            j = head.index(code)
            cls.source[code] = {(COUNTRIES[r[0]], r[1]): r[j] for r in rows[1:] if r[j].strip()}
        # Три нуля he_odds_18-22 — заглушки: при сборке пропуски (в файле автора по-прежнему 0).
        cls.removed = [cls.source["he_odds_18-22"].pop(key) for key in HE_ZEROS]
        table = xlsx_rows(TRACKING_FILE)
        letters = {name: letter for letter, name in table[0].items()}
        for code in FROM_TRACKING:
            cls.source[code] = {
                (COUNTRIES[r[letters["Country"]]], str(int(float(r[letters["Year"]])))): r[letters[code]]
                for r in table[1:] if r.get(letters["Country"]) in COUNTRIES and r.get(letters[code])}
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text("utf-8"))}
        cls.missing = json.loads((OUT / "missing.json").read_text("utf-8"))

    def cells(self, code):
        values = json.loads((OUT / "values" / f"{code}.json").read_text("utf-8"))
        return {(iso3, year): v for iso3, by_year in values.items() for year, v in by_year.items()}

    def test_every_cell_matches_the_source(self):
        for code in BATCH3:
            built, source = self.cells(code), self.source[code]
            self.assertGreater(len(source), 200, code)
            self.assertEqual(set(built), set(source), code)  # пропуск остался пропуском, лишнего нет
            for key, text in source.items():
                self.assertEqual(built[key], expected_value(code, text), (code, key))  # без изменений или ровно x100

    def test_zeros_only_where_the_source_has_zero(self):
        for code in BATCH3:
            self.assertEqual({k for k, v in self.cells(code).items() if v == 0},
                             {k for k, t in self.source[code].items() if float(t) == 0}, code)

    def test_he_odds_zeros_are_gaps(self):
        self.assertEqual([float(t) for t in self.removed], [0, 0, 0])
        built = self.cells("he_odds_18-22")
        for key in HE_ZEROS:
            self.assertNotIn(key, built, key)
        self.assertNotIn(0, built.values())
        self.assertEqual(self.items["he_odds_18-22"]["known_source_errors"]["values_set_to_gap"],
                         [{"country": c, "year": int(y), "original": 0} for c, y in HE_ZEROS])

    def test_json_structure(self):
        needed = {"block", "code", "name", "unit", "type", "source", "source_version", "license", "definition",
                  "unit_verified", "unit_note", "year_min", "year_max", "countries", "coverage", "source_file",
                  "source_file_sha256"}
        for code in BATCH3:
            item, built = self.items[code], self.cells(code)
            self.assertLessEqual(needed, set(item), code)
            self.assertEqual(item["block"], "Education", code)
            self.assertTrue(licence_ok(item["license"]), code)
            self.assertIsInstance(item["unit_verified"], bool, code)
            self.assertTrue(item["definition"], code)
            self.assertEqual(item["year_min"], min(int(y) for _, y in built), code)
            self.assertEqual(item["year_max"], max(int(y) for _, y in built), code)
            self.assertEqual(item["countries"], len({c for c, y in built if 2000 <= int(y) <= 2023}), code)
            self.assertEqual(self.missing["countries_without_values"].get(code, []),
                             sorted(set(COUNTRIES.values()) - {c for c, _ in built}), code)
            expected = TRACKING_FILE.name if code in FROM_TRACKING else AUTHOR_FILE.name
            self.assertEqual(item["source_file"], expected, code)
        for code in ("he_cohort_25_34", "he_odds_18-22"):
            self.assertIn("CC BY-NC-SA 4.0", self.items[code]["license"])
        self.assertIn("CC BY-SA", self.items["exp_ter_UIS"]["license"])

    def test_no_new_ordinal_scales(self):
        self.assertEqual(sorted(c for c, i in self.items.items() if i["type"] == "ordinal"), sorted(ORDINAL))

    def test_expshare_above_100_is_not_a_negative_private_share(self):
        """Гипотеза «> 100, потому что частная доля отрицательна» не подтверждается (строка 99 списка замечаний).

        Государственная + частная + международная = 100 при доле > 100 требует частной доли < 0.
        """
        path = AUTHOR_FILE.parent / "Образование/education_expenditures_.xlsx"
        if not path.exists():
            self.skipTest("нет education_expenditures_.xlsx")
        table = xlsx_rows(path)
        letters = {name: letter for letter, name in table[0].items()}
        names = {"Czechia": "Czech Republic", "Korea": "South Korea", "Slovakia": "Slovak Republic"}
        private = {}  # (ISO3, год): частная доля из любого из двух файлов
        for r in table[1:]:
            country = r.get(letters["Country"], "").strip()
            iso3 = COUNTRIES.get(names.get(country, country))
            text = r.get(letters["ExpShare_5-8_pr"])
            if iso3 and text and text != "..":
                private[(iso3, str(int(float(r[letters["Year"]]))))] = float(text)
        with open(AUTHOR_FILE, encoding="utf-8-sig", newline="") as fh:
            for r in csv.DictReader(fh):
                if r["ExpShare_5-8_pr"]:
                    private.setdefault((COUNTRIES[r["Country"]], r["Year"]), float(r["ExpShare_5-8_pr"]))
        big = {k for k, v in self.cells("ExpShare_5-8_gov").items() if v > 100}
        self.assertEqual(len(big), 105)
        self.assertEqual(len(big & set(private)), 73)  # опровергают гипотезу; остальные 32 проверить нечем
        self.assertGreaterEqual(min(private.values()), 0)  # отрицательной частной доли нет нигде
        self.assertFalse(self.items["ExpShare_5-8_gov"]["unit_verified"])
        self.assertEqual(self.items["ExpShare_5-8_gov"]["unit"], "% (relative share)")

    def test_ranges_and_author_index(self):
        self.assertTrue(all(0 <= v <= 1 for v in self.cells("tracking_index").values()))
        for code in ("ter_attain_25_34", "ter_attain_35_44"):
            self.assertTrue(all(1 < v <= 100 for v in self.cells(code).values()), code)
        self.assertTrue(all(0 <= v <= 100 for v in self.cells("voc_perc").values()))
        item = self.items["tracking_index"]
        self.assertTrue(item["author_index"] and item["inputs_gap_filled"] and item["definition_note"])
        self.assertEqual(item["derived_from"], ["sch_types", "age_sel", "track_share"])
        self.assertEqual(item["valid_range"], [0, 1])


FIN_DIR = AUTHOR_FILE.parent / "Образование/Модели финансирования"


def number(text):
    try:
        return float(text)
    except (TypeError, ValueError):
        return None


def named_rows(path, sheet_number=1):
    """Строки листа как словари {заголовок: текст}."""
    head, *rows = xlsx_rows(path, sheet_number)
    return [{name: row.get(letter, "") for letter, name in head.items() if name} for row in rows]


@unittest.skipUnless(AUTHOR_FILE.exists() and (FIN_DIR / "fin_all.xlsx").exists() and (OUT / "indicators.json").exists(),
                     "нет исходных файлов или web/data: сначала запустите сборку")
class RealBatch4Test(unittest.TestCase):
    """Четвёртая порция (data-batch-4): поддержка студентов и плата за обучение. Значения не пересчитываются."""

    @classmethod
    def setUpClass(cls):
        with open(AUTHOR_FILE, encoding="utf-8-sig", newline="") as fh:
            rows = list(csv.reader(fh))
        head = rows[0]
        cls.source = {}
        for code in BATCH4:
            if code in FROM_FIN:
                continue
            assert head.count(code) == 1, code
            j = head.index(code)
            cls.source[code] = {(COUNTRIES[r[0]], r[1]): r[j] for r in rows[1:] if r[j].strip()}
        # Мальта 2022: ноль из-за пустой составляющей в SSFD — известная ошибка, при сборке пропуск.
        cls.malta = cls.source["r_loan_new"].pop(("MLT", "2022"))
        table = named_rows(FIN_DIR / "fin_all.xlsx")
        for code in FROM_FIN:
            cls.source[code] = {(COUNTRIES[r["Country"]], str(int(float(r["Year"])))): r[code]
                                for r in table if r["Country"] in COUNTRIES and r.get(code)}
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text("utf-8"))}
        cls.missing = json.loads((OUT / "missing.json").read_text("utf-8"))

    def cells(self, code):
        values = json.loads((OUT / "values" / f"{code}.json").read_text("utf-8"))
        return {(iso3, year): v for iso3, by_year in values.items() for year, v in by_year.items()}

    def test_every_cell_matches_the_source(self):
        counts = {"pubaid_merged": 447, "pubaid_merged_ps_pc": 340, "r_grant_new": 160, "r_loan_new": 159,
                  "Gov_grants_share": 13, "Loan_share": 12, "Grant_amount": 19, "Loan_amount": 17, "Tuit_pub_bach": 23}
        for code in BATCH4:
            built, source = self.cells(code), self.source[code]
            self.assertEqual(len(source), counts[code], code)
            self.assertEqual(set(built), set(source), code)  # пропуск остался пропуском, лишнего нет
            for key, text in source.items():
                self.assertEqual(built[key], expected_value(code, text), (code, key))

    def test_zeros_only_where_the_source_has_zero(self):
        for code in BATCH4:
            self.assertEqual({k for k, v in self.cells(code).items() if v == 0},
                             {k for k, t in self.source[code].items() if float(t) == 0}, code)

    def test_ranges(self):
        for code in BATCH4:
            self.assertTrue(all(v >= 0 for v in self.cells(code).values()), code)
        for code in ("pubaid_merged", "r_grant_new", "r_loan_new", "Gov_grants_share", "Loan_share"):
            self.assertTrue(all(v <= 100 for v in self.cells(code).values()), code)
        self.assertTrue(all(v <= 100 for v in self.cells("pubaid_merged_ps_pc").values()))
        self.assertGreater(max(self.cells("pubaid_merged_ps_pc").values()), 1)

    def test_json_structure(self):
        needed = {"block", "code", "name", "unit", "type", "source", "source_version", "license", "definition",
                  "definition_note", "unit_verified", "unit_note", "year_min", "year_max", "countries", "coverage",
                  "source_file", "source_file_sha256"}
        for code in BATCH4:
            item, built = self.items[code], self.cells(code)
            self.assertLessEqual(needed, set(item), code)
            self.assertEqual(item["block"], "Student support and tuition", code)
            self.assertTrue(licence_ok(item["license"]), code)
            self.assertIs(item["unit_verified"], False, code)
            self.assertTrue(item["definition"], code)
            self.assertNotEqual(item["type"], "ordinal", code)
            self.assertEqual(item["year_min"], min(int(y) for _, y in built), code)
            self.assertEqual(item["year_max"], max(int(y) for _, y in built), code)
            self.assertEqual(item["countries"], len({c for c, y in built if 2000 <= int(y) <= 2023}), code)
            self.assertEqual(self.missing["countries_without_values"].get(code, []),
                             sorted(set(COUNTRIES.values()) - {c for c, _ in built}), code)
            self.assertEqual(item["source_file"], "fin_all.xlsx" if code in FROM_FIN else AUTHOR_FILE.name, code)
            self.assertNotIn("filled_from_source", item, code)
            self.assertEqual("value_transform" in item, code in PERCENT, code)
            self.assertEqual("known_source_errors" in item, code == "r_loan_new", code)
        self.assertEqual((self.items["Loan_amount"]["unit"], self.items["Grant_amount"]["unit"]), ("USD", "USD PPP"))
        for code in ("Loan_amount", "Grant_amount"):
            self.assertIn("Not directly comparable", self.items[code]["unit_note"])

    def test_malta_2022_loan_zero_is_a_gap(self):
        self.assertEqual(float(self.malta), 0)  # в файле автора по-прежнему 0
        self.assertNotIn(("MLT", "2022"), self.cells("r_loan_new"))
        self.assertEqual(self.cells("r_loan_new")[("MLT", "2020")], 0)  # остальные нули остаются нулями
        errors = self.items["r_loan_new"]["known_source_errors"]
        self.assertEqual(errors["values_set_to_gap"], [{"country": "MLT", "year": 2022, "original": 0}])
        self.assertIn("loan52", errors["note"])

    def test_pubaid_merge_rule_against_the_primary_files(self):
        """2004-2010 — OECD (Total_pubaid), 2013-2022 — Eurostat: финансовая помощь / расходы x 100."""
        names = {"Czechia": "Czech Republic", "Korea": "South Korea", "Slovakia": "Slovak Republic", "Türkiye": "Turkey"}
        expected = {}
        oecd = FIN_DIR / "Исходники по фин поддержке студентов/stud_support_for merging.xlsx"
        for sheet, year in enumerate(("2010", "2008", "2006", "2004"), start=1):
            for r in named_rows(oecd, sheet):
                iso3 = COUNTRIES.get(names.get(r.get("Country", "").strip(), r.get("Country", "").strip()))
                if iso3 and number(r.get("Total_pubaid")) is not None:
                    expected[(iso3, year)] = number(r["Total_pubaid"])
        self.assertEqual(len(expected), 130)
        euro = {}
        for key, name in (("aid", "FA_mln eur_EUROSTAT.xlsx"), ("exp", "EXP_5-8_mln eur_EUROSTAT.xlsx")):
            for r in named_rows(FIN_DIR / "Financial Aid_EUROSTAT" / name):
                iso3 = COUNTRIES.get(names.get(r.get("Country", "").strip(), r.get("Country", "").strip()))
                for year in map(str, range(2013, 2023)):
                    if iso3 and number(r.get(year)) is not None:
                        euro.setdefault((iso3, year), {})[key] = number(r[year])
        expected.update({k: v["aid"] / v["exp"] * 100 for k, v in euro.items() if len(v) == 2})
        built = self.cells("pubaid_merged")
        # Есть в выгрузке Eurostat, но не в файле автора (не подставляются; список замечаний).
        self.assertEqual(set(expected) - set(built), {("BIH", "2021"), ("BIH", "2022")})
        self.assertEqual(set(built) - set(expected), set())
        for key, value in built.items():
            self.assertAlmostEqual(value, expected[key], delta=1e-9, msg=key)

    def test_ssfd_series_are_averages_over_the_aw_wage(self):
        table = named_rows(AUTHOR_FILE.parent / "Datasets/SSFD.xlsx")
        for code, prefix in (("r_grant_new", "grant"), ("r_loan_new", "loan")):
            expected = {}
            for r in table:
                iso3 = COUNTRIES.get(r["Country"].strip())
                parts = [number(r[prefix + family]) for family in ("26", "52", "104")]
                if iso3 and None not in parts:
                    expected[(iso3, str(int(float(r["Year"]))))] = sum(parts) / 3 / number(r["net52"]) * 100
            built = self.cells(code)
            self.assertEqual(set(built), set(expected), code)
            for key, value in expected.items():
                self.assertAlmostEqual(built[key], value, delta=1e-6, msg=(code, key))
            self.assertNotIn("GBR", {c for c, _ in built})  # в SSFD есть только England


@unittest.skipUnless(AUTHOR_FILE.exists() and (FIN_DIR / "fin_all.xlsx").exists() and (OUT / "indicators.json").exists(),
                     "нет исходных файлов или web/data: сначала запустите сборку")
class RealBatch5Test(unittest.TestCase):
    """Пятая порция (data-batch-5): социальная защита и ставка налога. Значения не пересчитываются."""

    @classmethod
    def setUpClass(cls):
        with open(AUTHOR_FILE, encoding="utf-8-sig", newline="") as fh:
            rows = list(csv.reader(fh))
        head = rows[0]
        cls.source = {}
        for code in BATCH5:
            assert head.count(code) == 1, code
            j = head.index(code)
            cls.source[code] = {(COUNTRIES[r[0]], r[1]): r[j] for r in rows[1:] if r[j].strip()}
        # Два нуля за 2020 год — артефакты расчёта: при сборке пропуски (в файле автора по-прежнему 0).
        cls.removed = {code: cls.source[code].pop(key) for code, key in GAPS_2020.items()}
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text("utf-8"))}
        cls.missing = json.loads((OUT / "missing.json").read_text("utf-8"))

    def cells(self, code):
        values = json.loads((OUT / "values" / f"{code}.json").read_text("utf-8"))
        return {(iso3, year): v for iso3, by_year in values.items() for year, v in by_year.items()}

    def test_two_zeros_of_2020_are_gaps(self):
        for code, (iso3, year) in GAPS_2020.items():
            self.assertEqual(float(self.removed[code]), 0)
            self.assertNotIn((iso3, year), self.cells(code))
            self.assertEqual(self.items[code]["known_source_errors"]["values_set_to_gap"],
                             [{"country": iso3, "year": 2020, "original": 0}])
        self.assertNotIn("2020", {y for _, y in self.cells("UE_GEN")})
        self.assertEqual((self.items["UE_GEN"]["year_max"], self.items["UE_GEN"]["countries"]), (2019, 22))
        self.assertEqual((self.items["SP_RR_S100"]["year_max"], self.items["SP_RR_S100"]["countries"]), (2020, 32))
        self.assertEqual(self.cells("TAX_S100")[("BGR", "1990")], 0)  # значение источника не меняется

    def test_every_cell_matches_the_source(self):
        counts = {"RR": 691, "UE_COV": 1043, "SK_RR_S100": 1067, "SP_RR_S100": 1136, "TOT_GEN": 906, "UE_GEN": 977,
                  "SK_GEN": 979, "P_GEN": 906, "PENCOV": 987, "uz2inds": 875, "TAX_S100": 1146}
        for code in BATCH5:
            built, source = self.cells(code), self.source[code]
            self.assertEqual(len(source), counts[code], code)
            self.assertEqual(set(built), set(source), code)  # пропуск остался пропуском, лишнего нет
            for key, text in source.items():
                self.assertEqual(built[key], expected_value(code, text), (code, key))

    def test_zeros_only_where_the_source_has_zero(self):
        for code in BATCH5:
            self.assertEqual({k for k, v in self.cells(code).items() if v == 0},
                             {k for k, t in self.source[code].items() if float(t) == 0}, code)

    def test_ranges(self):
        limits = {"RR": 100, "UE_COV": 100, "PENCOV": 100, "uz2inds": 100, "TAX_S100": 100, "SK_RR_S100": 150,
                  "SP_RR_S100": 150, "TOT_GEN": 60, "UE_GEN": 25, "SK_GEN": 25, "P_GEN": 25}
        for code in BATCH5:
            self.assertTrue(all(0 <= v <= limits[code] for v in self.cells(code).values()), code)

    def test_json_structure(self):
        needed = {"block", "code", "name", "unit", "type", "source", "source_version", "license", "definition",
                  "definition_note", "unit_verified", "unit_note", "year_min", "year_max", "countries", "coverage",
                  "source_file", "source_file_sha256", "original_source_files"}
        self.assertEqual(len(self.items), 60 + len(BATCH6) + len(BATCH7) + len(BATCH8))
        for code in BATCH5:
            item, built = self.items[code], self.cells(code)
            self.assertLessEqual(needed, set(item), code)
            self.assertEqual(item["block"], "Public finance and taxes" if code == "TAX_S100" else "Social protection")
            self.assertTrue(licence_ok(item["license"]), code)
            self.assertIs(item["unit_verified"], False, code)
            self.assertTrue(item["definition"], code)
            self.assertNotEqual(item["type"], "ordinal", code)
            self.assertEqual(item["year_min"], min(int(y) for _, y in built), code)
            self.assertEqual(item["year_max"], max(int(y) for _, y in built), code)
            self.assertEqual(item["countries"], len({c for c, y in built if 2000 <= int(y) <= 2023}), code)
            self.assertEqual(self.missing["countries_without_values"].get(code, []),
                             sorted(set(COUNTRIES.values()) - {c for c, _ in built}), code)
            self.assertEqual(item["source_file"], AUTHOR_FILE.name, code)
            self.assertNotIn("filled_from_source", item, code)
            self.assertEqual("value_transform" in item, code in PERCENT, code)
            self.assertEqual("known_source_errors" in item, code in GAPS_2020, code)

    def test_cwep_values_are_the_primary_file_rounded_to_2_decimals(self):
        names = {"Slovakia": "Slovak Republic", "USA": "United States"}
        table = named_rows(AUTHOR_FILE.parent / "Datasets/Welfare State Indicators - CWEP Global 2022.xlsx")
        outside = set()
        primary = {code: {} for code in CWEP}
        for r in table:
            name = names.get(r["COUNTRY"], r["COUNTRY"])
            if name not in COUNTRIES:
                outside.add(name)
                continue
            for code in CWEP:
                if number(r.get(code)) is not None:
                    primary[code][(COUNTRIES[name], str(int(float(r["YEAR"]))))] = number(r[code])
        self.assertEqual(outside, {"Taiwan"})
        for code in CWEP:
            built = self.cells(code)
            self.assertLessEqual(set(built), set(primary[code]), code)
            gaps = {GAPS_2020[code]} if code in GAPS_2020 else set()
            # В первичном файле есть ещё только годы до 1975.
            self.assertTrue(all(int(y) < 1975 for _, y in set(primary[code]) - set(built) - gaps), code)
            factor = 100 if code in PERCENT else 1
            for key, value in built.items():
                self.assertAlmostEqual(value, primary[code][key] * factor, delta=0.0050001 * factor, msg=(code, key))

    def test_uz2inds_equals_sied(self):
        iso = {"GRE": "GRC", "IRE": "IRL", "POR": "PRT"}  # в SIED три нестандартных кода
        path = AUTHOR_FILE.parent / "Защита труда/SIED 2000–2023 (2025-02).csv"
        with open(path, encoding="utf-8-sig", errors="replace", newline="") as fh:
            expected = {(iso.get(r["country"], r["country"]), r["year"]): expected_value("uz2inds", r["uz2inds"])
                        for r in csv.DictReader(fh) if number(r["uz2inds"]) is not None}
        self.assertEqual(self.cells("uz2inds"), expected)

    def test_rr_is_net_over_average_wage_and_korea_is_missing(self):
        path = AUTHOR_FILE.parent / "Социальные расходы/net replacement_OECDcalc_20y_single.xlsx"
        expected = {}
        for sheet in range(1, 21):
            for r in named_rows(path, sheet):
                net, wage = number(r.get("net")), number(r.get("Average Wage"))
                if net is not None and wage:
                    expected[(r["Country"].strip(), str(int(float(r["year"]))))] = net / wage * 100
        korea = {k for k in expected if k[0] == "Korea"}
        self.assertEqual(len(korea), 20)
        expected = {(COUNTRIES[c], y): v for (c, y), v in expected.items() if c != "Korea"}
        built = self.cells("RR")
        self.assertEqual(set(built), set(expected))
        for key, value in built.items():
            self.assertAlmostEqual(value, expected[key], delta=1e-7, msg=key)


@unittest.skipUnless((OUT / "indicators.json").exists(), "нет web/data")
class LicenceNotesTest(unittest.TestCase):
    """Сведения о лицензиях и источниках в готовых файлах."""

    @classmethod
    def setUpClass(cls):
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text(encoding="utf-8"))}

    def codes(self, field, value):
        return {c for c, i in self.items.items() if i.get(field) == value}

    def test_checked_groups(self):
        self.assertEqual(self.codes("license", ESS_LICENCE), {"he_cohort_25_34", "he_odds_18-22", "Odds_all"})
        self.assertEqual(self.codes("license", UIS_LICENCE), {"exp_ter_UIS"})
        self.assertEqual(len(self.codes("license", OECD_LICENCE)), 15 + 21 + 6 + 3)  # 21 — из порции edu-1, 6 — из edu-2, 3 — из data-2
        self.assertEqual(self.codes("license", ICTWSS_LICENCE), {"Coord", "Level", "Central"})
        for code, item in self.items.items():
            self.assertNotIn("not verified for this dataset", item["license"], code)
            if item["license"] in CHECKED:
                self.assertIs(item["license_verified"], True, code)

    def test_uis_citation_has_the_export_date(self):
        self.assertEqual(self.items["exp_ter_UIS"]["source"], "Source: UNESCO Institute for Statistics (UIS), "
                         "https://data.uis.unesco.org/, accessed 9 April 2024")

    def test_organizations(self):
        for code in ("Coord", "Level"):
            self.assertEqual(self.items[code]["source_organization"],
                             "OECD/AIAS ICTWSS database (Visser, University of Amsterdam, AIAS)")
        cwep = [i for i in self.items.values() if i["source"] == "CWEP"]
        self.assertEqual(len(cwep), 10)
        for item in cwep:
            self.assertEqual(item["source_organization"], CWEP_CITATION)
            self.assertNotIn("2017-09", item["source_organization"])
            # Имя файла в цитате — то же, что у файла автора.
            self.assertTrue(item["original_source_files"][0].endswith("CWEP Global 2022.xlsx"))
            self.assertEqual(item["license"], "attribution required (CWEP terms; not established)")


@unittest.skipUnless(AUTHOR_FILE.exists() and (OUT / "indicators.json").exists(), "нет файлов автора или web/data")
class EducationBatchTest(unittest.TestCase):
    """Порция edu-1: 34 показателя образования. Все значения сверяются с исходными таблицами автора."""

    # Нули источника (не округление): у Греции 1995 в таблице расходов стоит 0.0; у Албании 2003 и Люксембурга 2015 — 0
    # частных студентов в выгрузке ЮНЕСКО.
    ZEROS = {("ExpGDP_5-8_Pr", "GRC", "1995"), ("SE.TER.PRIV.ZS", "ALB", "2003"), ("SE.TER.PRIV.ZS", "LUX", "2015")}

    @classmethod
    def setUpClass(cls):
        from author_data import read_all
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text("utf-8"))}
        cls.source = read_all(BATCH6)
        cls.built = {code: json.loads((OUT / "values" / f"{code}.json").read_text("utf-8")) for code in BATCH6}

    def test_every_indicator_has_definition_unit_source_licence(self):
        for code in BATCH6:
            item = self.items[code]
            self.assertEqual(item["block"], "Education", code)
            for field in ("definition", "unit", "source", "source_organization", "license", "source_version"):
                self.assertTrue(str(item[field]).strip(), (code, field))
            self.assertNotIn("original_source_files", item, code)  # имена исходных файлов в публичные данные не идут
            for marker in PRIVATE_MARKERS:
                self.assertNotIn(marker, json.dumps(item, ensure_ascii=False), code)

    def test_values_equal_the_source_and_zeros_are_only_the_known_ones(self):
        zeros = set()
        for code in BATCH6:
            factor = 100 if code in PERCENT else 1
            expected = {(i, y): (round(v * 100, 10) if factor == 100 else v) for i, d in self.source[code].items() for y, v in d.items()}
            cells = {(i, y): v for i, d in self.built[code].items() for y, v in d.items()}
            self.assertEqual(cells, expected, code)  # пропуск остался пропуском, ничего лишнего
            zeros |= {(code, i, y) for (i, y), v in cells.items() if v == 0}
        self.assertEqual(zeros, self.ZEROS)  # нули — только в источнике, и они перечислены

    def test_counts_match_the_values(self):
        for code in BATCH6:
            by_country = self.built[code]
            years = sorted(int(y) for d in by_country.values() for y in d)
            item = self.items[code]
            in_period = {iso3 for iso3, d in by_country.items() if any(2000 <= int(y) <= 2023 for y in d)}
            self.assertEqual(item["countries"], len(in_period), code)  # «countries» считается за 2000–2023
            self.assertGreaterEqual(len(by_country), 20, code)
            self.assertEqual((item["year_min"], item["year_max"]), (years[0], years[-1]), code)
            self.assertTrue(set(by_country) <= set(COUNTRIES.values()), code)

    def test_frequency_note_only_for_rare_observations(self):
        for code in BATCH6:
            note = self.items[code].get("observation_frequency")
            if code in RARE:
                self.assertIn("bservation", note or "", code)
            else:
                self.assertIsNone(note, code)
        for code, item in self.items.items():
            if code not in BATCH6 and code not in BATCH7 and code not in BATCH8:
                self.assertNotIn("observation_frequency", item, code)
        for code in ("LO.PISA.MAT", "LO.PISA.REA", "LO.PISA.SCI"):
            self.assertIn("2000-2022 (no round in 2021)", self.items[code]["observation_frequency"])

    def test_series_from_source_tables_keep_full_precision(self):
        # Odds_all, PIAAC и расходы больше не берутся из округлённой сводной таблицы
        for code in FROM_SOURCE_TABLES:
            cells = [v for d in self.built[code].values() for v in d.values()]
            self.assertTrue(any(abs(v * 100 - round(v * 100)) > 1e-6 for v in cells), code)
        self.assertIn("full precision", self.items["Odds_all"]["definition_note"])
        self.assertNotIn("rounded to 2 decimals", json.dumps([self.items[c] for c in BATCH6], ensure_ascii=False))
        self.assertEqual(self.items["Odds_all"]["source"], "European Social Survey (ESS), author's calculation")
        self.assertEqual(self.items["Exp_perst_1-8_pub"]["unit"], "equivalent USD converted using PPPs for GDP")
        self.assertIn("the currency is not stated in the author's file", self.items["Exp_perst_1-8_pub"]["unit_note"])

    def test_south_africa_cells_from_welfare_table(self):
        # решение автора (edu-4): ЮАР в двух рядах расходов — из welfare_df там, где в исходной таблице пусто
        from author_data import WELFARE_FILLED, read_all
        read_all(["ExpGDP_1-4_Gov", "ExpGDP_1to8_Gov"])
        self.assertEqual(WELFARE_FILLED["ExpGDP_1-4_Gov"], [("ZAF", y) for y in range(2017, 2022)])  # 2016 = 4051.94 — пропуск
        self.assertEqual(WELFARE_FILLED["ExpGDP_1to8_Gov"], [("ZAF", y) for y in (2012, 2017, 2018, 2019, 2020, 2021)])
        for code, cells in WELFARE_FILLED.items():
            for iso3, year in cells:
                self.assertIn(str(year), self.built[code][iso3], code)

    def test_share_of_gdp_series_stay_within_0_100(self):
        # доля ВВП не может выйти за 0-100 %; исключений нет (ЮАР 2016 = 4051.94 из welfare_df поставлена в пропуск)
        EXCEPTIONS = {}
        checked = 0
        for code in BATCH6:
            if self.items[code]["unit"] != "% of GDP":
                continue
            checked += 1
            for iso3, by_year in self.built[code].items():
                for year, value in by_year.items():
                    if (code, iso3, year) not in EXCEPTIONS:
                        self.assertTrue(0 <= value <= 100, f"{code} {iso3} {year}: {value}")
        self.assertGreaterEqual(checked, 6)
        self.assertNotIn("2016", self.built["ExpGDP_1-4_Gov"]["ZAF"])

    def test_neet_comes_from_world_bank_table(self):
        self.assertEqual(AUTHOR_SERIES["SL.UEM.NEET.ZS"]["from_table"], "edd")
        self.assertEqual(self.built["SL.UEM.NEET.ZS"]["NGA"]["2011"], 1.22399997711182)
        self.assertIn("chosen by the author", self.items["SL.UEM.NEET.ZS"]["definition_note"])
        # 2020-2023 — по-ячеечно из welfare_df, раньше 2020 в таблице банка нет; Китая в этих годах в welfare_df нет
        neet = self.built["SL.UEM.NEET.ZS"]
        late = {(iso3, y): v for iso3, d in neet.items() for y, v in d.items() if int(y) >= 2020}
        self.assertEqual(len(late), 163)
        with open(AUTHOR_FILE, encoding="utf-8-sig", newline="") as fh:
            welfare = {(r["Country"], r["Year"]): r["SL.UEM.NEET.ZS"] for r in csv.DictReader(fh) if r["Year"] >= "2020"}
        for (iso3, y), v in late.items():
            self.assertTrue(any(abs(float(raw) - v) < 1e-9 for (c, yy), raw in welfare.items() if yy == y and raw.strip()), (iso3, y))
        self.assertNotIn("CHN", neet)
        self.assertEqual(max(int(y) for d in neet.values() for y in d), 2023)
        item = self.items["SL.UEM.NEET.ZS"]
        self.assertEqual((item["year_max"], item["countries"]), (2023, 69))
        self.assertIn("Values for 2020-2023 come from the author's compiled table; earlier years from the World Bank extract.", item["source_version"])
        self.assertNotRegex(item["source_version"] + item["definition_note"], r"(?i)unreliable|not reliable|doubt")

    def test_percent_conversion_is_documented(self):
        self.assertEqual(self.items["exp_5-8_GDP_ps"]["value_transform"], "converted from fraction ×100")
        self.assertLessEqual(max(v for d in self.built["exp_5-8_GDP_ps"].values() for v in d.values()), 100)


class Pisa2022Test(unittest.TestCase):
    """Ветка edu-2: значения PISA 2022 из таблиц автора (3 ряда средних баллов дополнены, 6 рядов системы добавлены)."""

    @classmethod
    def setUpClass(cls):
        from author_data import AUTHOR_SERIES, read_tracking, read_pisa22_key, TABLES, TABLE_ALIASES
        cls.AUTHOR_SERIES, cls.read_pisa22 = AUTHOR_SERIES, staticmethod(lambda key, _countries=None: read_pisa22_key(key))
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text("utf-8"))}
        cls.built = {code: json.loads((OUT / "values" / f"{code}.json").read_text("utf-8"))
                     for code in BATCH7 + ["LO.PISA.MAT", "LO.PISA.REA", "LO.PISA.SCI"]}
        path, sheet, _ = TABLES["edd"]
        cls.old = read_tracking(path, ["LO.PISA.MAT", "LO.PISA.REA", "LO.PISA.SCI"], sheet, aliases=TABLE_ALIASES, merge=True)[0]

    def test_mean_scores_keep_old_years_and_add_2022(self):
        for code, key in (("LO.PISA.MAT", "mean_mat"), ("LO.PISA.REA", "mean_rea"), ("LO.PISA.SCI", "mean_sci")):
            new = self.read_pisa22(key, COUNTRIES)
            self.assertGreaterEqual(len(new), 50, code)
            for iso3, years in self.old[code].items():
                for year, value in years.items():
                    self.assertEqual(self.built[code][iso3][year], value, (code, iso3, year))  # прежние годы не изменились
            for iso3, years in new.items():
                self.assertEqual(self.built[code][iso3]["2022"], years["2022"], (code, iso3))
            self.assertNotIn("2022", {y for d in self.old[code].values() for y in d})  # в основной таблице 2022 не было
            self.assertEqual(self.items[code]["year_max"], 2022)
            self.assertEqual(self.items[code]["source"], "OECD PISA; 2022 from the author's table")

    def test_new_series_are_single_wave_2022(self):
        for code in BATCH7:
            item, by_country = self.items[code], self.built[code]
            self.assertEqual((item["year_min"], item["year_max"]), (2022, 2022), code)
            self.assertEqual(item["observation_frequency"], "single wave (2022)", code)
            self.assertGreaterEqual(len(by_country), 50, code)
            self.assertEqual(item["countries"], len(by_country), code)
            self.assertTrue(set(by_country) <= set(COUNTRIES.values()), code)
            expected = self.read_pisa22(self.AUTHOR_SERIES[code]["from_pisa22"], COUNTRIES)
            self.assertEqual({i: d["2022"] for i, d in by_country.items()}, {i: d["2022"] for i, d in expected.items()}, code)
            for field in ("definition", "unit", "source", "source_organization", "license", "source_version"):
                self.assertTrue(str(item[field]).strip(), (code, field))
            for marker in PRIVATE_MARKERS:
                self.assertNotIn(marker, json.dumps(item, ensure_ascii=False), code)

    def test_value_ranges_follow_the_units(self):
        for code in ("PISA22.SES.STRENGTH.MAT", "PISA22.LOWPERF.MAT", "PISA22.VOCATIONAL", "PISA22.ABILITY.GROUP"):
            values = [d["2022"] for d in self.built[code].values()]
            self.assertTrue(all(0 <= v <= 100 for v in values), code)
        # ability grouping = сумма двух колонок; в сумме с «нет группировки» было бы 100
        self.assertTrue(all(0 < d["2022"] < 100 for d in self.built["PISA22.ABILITY.GROUP"].values()))

    def test_country_names_are_mapped(self):
        # в таблицах PISA: Korea, Türkiye, Viet Nam — в наборе 72: South Korea, Turkey, Vietnam
        for code in ("PISA22.LOWPERF.MAT", "PISA22.STR"):
            self.assertTrue({"KOR", "TUR", "VNM"} <= set(self.built[code]), code)


class SubblockTest(unittest.TestCase):
    """Подрубрики второго уровня: только у блока Education, каталог и indicators.json совпадают."""
    ALLOWED = {"Expenditure on education", "Attainment and earnings", "Enrolment and years of schooling", "PISA and adult skills",
               "System characteristics", "Odds and inequality", "Other education"}

    def test_education_has_subblocks_and_others_do_not(self):
        items = json.loads((OUT / "indicators.json").read_text(encoding="utf-8"))
        with open(ROOT_CATALOG, encoding="utf-8-sig", newline="") as fh:
            catalog = {row["code"]: row for row in csv.DictReader(fh)}
        for item in items:
            sub = item.get("subblock", "")
            self.assertEqual(sub, catalog[item["code"]]["subblock"], item["code"])
            if item["block"] == "Education":
                self.assertIn(sub, self.ALLOWED, item["code"])
            else:
                self.assertEqual(sub, "", item["code"])
        used = {item["subblock"] for item in items if item["block"] == "Education"}
        self.assertEqual(used, self.ALLOWED)

    def test_doubtful_go_to_other_education_and_are_recorded(self):
        recheck = (OUT.parents[1] / "docs" / "DATA_RECHECK.md")
        if not recheck.exists():  # файл локальный и в публичный репозиторий не попадает
            self.skipTest("docs/DATA_RECHECK.md отсутствует")
        self.assertIn("Other education", recheck.read_text(encoding="utf-8"))


@unittest.skipUnless(AUTHOR_FILE.exists() and (OUT / "indicators.json").exists(), "нет файлов автора или web/data")
class Data2Test(unittest.TestCase):
    """Ветка data-2: 52 показателя восьми блоков (кроме Education и Student support and tuition)."""

    BLOCKS = {"Health": 8, "Inequality and poverty": 6, "Social protection": 9, "Labour market and wages": 6,
              "Politics and institutions": 8, "Public finance and taxes": 7, "Economy and population": 8}
    PUBLIC_FIELDS = {"block", "code", "name", "unit", "type", "source", "source_organization", "source_url", "source_version",
                     "license", "license_verified", "definition", "definition_note", "unit_verified", "unit_note", "year_min",
                     "year_max", "coverage", "coverage_period", "countries", "downloaded", "origin", "source_file",
                     "source_file_sha256", "valid_range"}
    FIXED_ZEROS = {"px2indst", "Tenure_av", "NY.GDP.MKTP.KD.ZG"}

    @classmethod
    def setUpClass(cls):
        cls.items = {i["code"]: i for i in json.loads((OUT / "indicators.json").read_text(encoding="utf-8"))}
        cls.specs = {s["code"]: s for s in SPECS}

    def values(self, code):
        return json.loads((OUT / "values" / f"{code}.json").read_text(encoding="utf-8"))

    def test_counts_per_block(self):
        self.assertEqual(len(BATCH8), 52)
        for block, n in self.BLOCKS.items():
            self.assertEqual(sum(1 for c in BATCH8 if self.items[c]["block"] == block), n, block)
        self.assertEqual({self.items[c]["block"] for c in BATCH8}, set(self.BLOCKS))
        self.assertEqual(len(self.items), 152)

    def test_required_fields_and_licences(self):
        for code in BATCH8:
            item = self.items[code]
            self.assertLessEqual({"definition", "unit", "source", "license", "type", "valid_range", "source_file",
                                  "source_file_sha256"}, set(item), code)
            self.assertTrue(item["definition"] and item["unit"] and item["source_organization"], code)
            self.assertTrue(licence_ok(item["license"]), code)
            self.assertIs(item["license_verified"], item["license"] in CHECKED, code)
            self.assertIn(item["type"], {"relative", "level", "index", "ordinal"}, code)
            self.assertEqual(item["origin"], "author_file", code)
            self.assertNotIn("note", item, code)  # предупреждений и замечаний нет
        for code in BATCH8:
            if self.items[code]["source"].startswith("World Bank"):
                self.assertEqual(self.items[code]["license"], WB_LICENCE, code)

    def test_only_the_decided_zero_cases_are_corrected(self):
        with_errors = {c for c in BATCH8 if "known_source_errors" in self.items[c]}
        self.assertEqual(with_errors, self.FIXED_ZEROS)
        for code in with_errors:
            self.assertEqual(all(x["original"] == 0 for x in self.items[code]["known_source_errors"]["values_set_to_gap"]), True)

    def test_coverage_rule_25_countries_15_years(self):
        for code in BATCH8:
            by_country = self.values(code)
            years = {y for by_year in by_country.values() for y in by_year}
            self.assertGreaterEqual(len(by_country), 25, code)
            self.assertGreaterEqual(len(years), 15, code)
            self.assertEqual(self.items[code]["year_min"], min(map(int, years)), code)
            self.assertEqual(self.items[code]["year_max"], max(map(int, years)), code)

    def test_values_inside_valid_range_and_no_gap_filled_with_zero(self):
        for code in BATCH8:
            low, high = self.items[code]["valid_range"]
            cells = [(c, y, v) for c, by_year in self.values(code).items() for y, v in by_year.items()]
            self.assertTrue(cells, code)
            for c, y, v in cells:
                self.assertIsNotNone(v, (code, c, y))
                self.assertTrue(low - 1e-9 <= v <= high + 1e-9, (code, c, y, v))

    def test_zeros_are_only_where_the_source_has_zero(self):
        from author_data import read_all
        everything = read_all(BATCH8)  # один раз: чтение больших таблиц долгое
        for code in BATCH8:
            raw = everything[code]
            source_zeros = {(c, y) for c, by_year in raw.items() for y, v in by_year.items() if v == 0}
            built_zeros = {(c, y) for c, by_year in self.values(code).items() for y, v in by_year.items() if v == 0}
            fixed = {(c, str(y)) for c, years in KNOWN_SOURCE_ERRORS.get(code, {}).items() for y in years}
            self.assertEqual(built_zeros, source_zeros - fixed, code)
            sentinel = {(c, y) for c, by_year in raw.items() for y, v in by_year.items() if v in SENTINEL_VALUES.get(code, ())}
            built_zeros_expected = source_zeros - fixed
            nonempty = sum(len(by_year) for by_year in raw.values()) - len(fixed) - len(sentinel)
            self.assertEqual(sum(len(by_year) for by_year in self.values(code).values()), nonempty, code)  # ничего не добавлено и не потеряно

    def test_unlimited_duration_is_not_shown_as_a_number(self):
        raw = __import__("author_data").read_all(["uduratio"])["uduratio"]
        coded = [(c, y) for c, by_year in raw.items() for y, v in by_year.items() if v == 1820]
        self.assertEqual(len(coded), 72)
        self.assertEqual({c for c, _ in coded}, {"AUS", "BEL", "NZL"})
        built = self.values("uduratio")
        values = [v for by_year in built.values() for v in by_year.values()]
        self.assertNotIn(1820, values)
        self.assertFalse({"AUS", "BEL", "NZL"} & set(built))
        self.assertEqual(sum(len(by_year) for by_year in built.values()), 875 - 72)
        item = self.items["uduratio"]
        self.assertEqual(item["valid_range"], [0, 300])
        self.assertLessEqual(max(values), 300)
        self.assertGreater(max(values), 300 * 0.5)  # граница согласована с данными (максимум 260)
        self.assertIn("Unlimited duration (coded 1820 weeks in the source) is not shown.", item["definition_note"])
        self.assertEqual(item["sentinel_values_set_to_gap"]["cells"], 72)

    def test_converted_shares_are_percent(self):
        for code in ("az2inds", "px2indst", "SK_COV", "WID_top1", "WID_bot50"):
            self.assertIn(code, SCALE)
            self.assertEqual(self.items[code]["value_transform"], "converted from fraction ×100")
        self.assertTrue(all(5 <= v <= 45 for by_year in self.values("WID_bot50").values() for v in by_year.values()))

    def test_sied_codes_that_differ_from_iso(self):
        for code in ("uduratio", "az2inds"):
            self.assertLessEqual({"GRC", "IRL", "PRT"}, set(self.values(code)), code)

    def test_student_support_block_not_extended(self):
        self.assertEqual(sum(1 for i in self.items.values() if i["block"] == "Student support and tuition"), 9)
        self.assertEqual(sum(1 for i in self.items.values() if i["block"] == "Education"), 51)

    def test_no_duplicates_in_selectors(self):
        names = [i["name"] for i in self.items.values()]
        self.assertEqual(len(names), len(set(names)))
        self.assertEqual(len(self.items), len(json.loads((OUT / "indicators.json").read_text(encoding="utf-8"))))


if __name__ == "__main__":
    unittest.main()
