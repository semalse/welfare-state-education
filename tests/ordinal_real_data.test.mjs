// Порядковые шкалы на настоящих данных (web/data): среднее, SD, корреляция, преобразования и среднее за период отключены,
// в режим «Связь» они не предлагаются. Запуск:  node --test tests/ordinal_real_data.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import {
  averageStatus, effectiveSettings, isOrdinal, relationCodes, relationPair, readState, statColumns, statsFor, transformStatus,
} from "../web/logic.mjs";

const DATA = new URL("../web/data/", import.meta.url);
const ready = existsSync(new URL("indicators.json", DATA));
const SCALES = ["gov_party", "Coord", "Level"];
const NEW_OTHERS = ["tu_dens", "barg", "coordination_index_LCT", "Wage9to5", "turn12_25-54", "strict_v5"];

const read = (name) => JSON.parse(readFileSync(new URL(name, DATA), "utf8"));
const flat = (values) => Object.values(values).flatMap((byYear) => Object.values(byYear));

test("the three scales are ordinal in the real indicators.json, the others are not", { skip: !ready }, () => {
  const items = read("indicators.json");
  const byCode = new Map(items.map((i) => [i.code, i]));
  for (const code of SCALES) assert.equal(isOrdinal(byCode.get(code)), true, code);
  for (const code of NEW_OTHERS) assert.equal(isOrdinal(byCode.get(code)), false, code);
  assert.deepEqual(items.filter(isOrdinal).map((i) => i.code).sort(), [...SCALES].sort());
});

test("ordinal scales: no mean, no SD, no transformations, no period average (real values)", { skip: !ready }, () => {
  const byCode = new Map(read("indicators.json").map((i) => [i.code, i]));
  for (const code of SCALES) {
    const item = byCode.get(code);
    const values = read(`values/${code}.json`);
    const stats = statsFor(flat(values), isOrdinal(item));
    assert.equal(stats.mean, null, code);
    assert.equal(stats.sd, null, code);
    assert.ok(stats.n > 1000 && stats.min === 1 && stats.max === 5 && Number.isFinite(stats.median), code);
    assert.deepEqual(statColumns(isOrdinal(item)), ["n", "median", "min", "max"]);
    const status = transformStatus(item, values);
    assert.equal(status.ok, false, code);
    assert.deepEqual(effectiveSettings("index", "log", status), { transform: "none", scale: "linear" });
    assert.equal(averageStatus([item]).ok, false, code);
    assert.equal(averageStatus([byCode.get("tu_dens"), item]).ok, false, code); // и в паре с обычным показателем
  }
});

test("the other new indicators keep mean, SD, transformations and period average", { skip: !ready }, () => {
  const byCode = new Map(read("indicators.json").map((i) => [i.code, i]));
  for (const code of NEW_OTHERS) {
    const item = byCode.get(code);
    const stats = statsFor(flat(read(`values/${code}.json`)), isOrdinal(item));
    assert.ok(stats.mean !== null && stats.sd !== null, code);
    assert.equal(transformStatus(item, read(`values/${code}.json`)).ok, true, code);
    assert.equal(averageStatus([item]).ok, true, code);
  }
});

test("ordinal scales are not offered in Relationship mode and are dropped from its address", { skip: !ready }, () => {
  const items = read("indicators.json");
  const allowed = relationCodes(items);
  for (const code of SCALES) assert.ok(!allowed.includes(code), code);
  for (const code of NEW_OTHERS) assert.ok(allowed.includes(code), code);
  const all = items.map((i) => i.code);
  const state = readState("?mode=relation&x=Level&y=tu_dens", all, ["DEU"], allowed);
  assert.deepEqual(state.indicators, ["tu_dens"]); // Level отброшен, второй показатель добирается в приложении
  assert.deepEqual(relationPair(["Level", "Coord"], allowed, allowed.slice(0, 2)), allowed.slice(0, 2));
  assert.equal(readState("?mode=relation&x=gov_party&y=Coord", all, ["DEU"], allowed).indicators, null);
});
