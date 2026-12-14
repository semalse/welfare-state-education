// Единицы и нули-заглушки на настоящих данных (web/data): доли показываются в процентах, подписи таблицы и CSV берут
// новую единицу. Запуск:  node --test tests/units_real_data.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { csvRowsCompare, statHeader } from "../web/logic.mjs";

const DATA = new URL("../web/data/", import.meta.url);
const skip = existsSync(new URL("indicators.json", DATA)) ? false : "web/data is missing";
const read = (name) => JSON.parse(readFileSync(new URL(name, DATA), "utf8"));
const flat = (values) => Object.values(values).flatMap((byYear) => Object.values(byYear));

const PERCENT = ["Pub_SocExP_Total", "barg", "ter_attain_25_34", "ter_attain_35_44", "pubaid_merged_ps_pc", "RR",
  "UE_COV", "SK_RR_S100", "SP_RR_S100", "PENCOV", "uz2inds", "TAX_S100"];

test("converted series are in percent: unit, values, table header and CSV unit", { skip }, () => {
  const byCode = new Map(read("indicators.json").map((i) => [i.code, i]));
  for (const code of PERCENT) {
    const item = byCode.get(code);
    const byCountry = read(`values/${code}.json`);
    const values = flat(byCountry);
    assert.ok(item.unit.startsWith("%"), `${code}: ${item.unit}`);
    assert.ok(Math.max(...values) > 1.5 && Math.min(...values) >= 0, code);
    assert.equal(statHeader("mean", item.unit), `Mean (${item.unit})`);
    const [iso3] = Object.keys(byCountry);
    const [year] = Object.keys(byCountry[iso3]);
    const [row] = csvRowsCompare([item], [byCountry], [{ iso3, name: iso3 }], Number(year), Number(year), "name", false);
    assert.deepEqual([row.unit, row.value], [item.unit, byCountry[iso3][year]], code);
  }
});

test("no unit or unit note still describes a 0-1 share", { skip }, () => {
  for (const item of read("indicators.json")) {
    assert.ok(!/share \(0-1\)|1 = 100%|means \d+%|\(0-1\)\s*$/.test(`${item.unit} ${item.unit_note ?? ""}`) ||
      item.type === "index", item.code);
  }
});

test("placeholder zeros are gaps in the built files", { skip }, () => {
  for (const [code, iso3, year] of [["he_odds_18-22", "HRV", 1994], ["he_odds_18-22", "POL", 1994],
    ["he_odds_18-22", "POL", 1995], ["SE.XPD.TOTL.GD.ZS", "TUR", 1998]]) {
    assert.equal(read(`values/${code}.json`)[iso3]?.[year], undefined, `${code} ${iso3} ${year}`);
  }
});
