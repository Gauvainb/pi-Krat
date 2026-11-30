// GAU-17 : table AOC embarquée (pikrat/static/aoc.json, générée par outils/aoc_generer.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TYPES, fold } from "../../pikrat/static/cellar.js";
import { OTHER, WINE_REGIONS } from "../../pikrat/static/regions.js";

const AOC = JSON.parse(readFileSync(new URL("../../pikrat/static/aoc.json", import.meta.url), "utf8"));
const byName = new Map(AOC.map((a) => [a.appellation, a]));

test("chaque appellation est complète et utilise le vocabulaire de l'appli", () => {
  const regions = new Set([...WINE_REGIONS.map((r) => r.key), OTHER.key]);
  assert.ok(AOC.length > 300);
  assert.equal(new Set(AOC.map((a) => fold(a.appellation))).size, AOC.length, "noms en double");
  for (const a of AOC) {
    assert.ok(regions.has(a.region), `${a.appellation} : région ${a.region}`);
    assert.ok(a.types.length && a.types.every((t) => TYPES.includes(t)), `${a.appellation} : types ${a.types}`);
    assert.ok(a.cepages.length && a.cepages.every((c) => c === c.toLowerCase() && c.length < 30), a.appellation);
    assert.ok(["inao", "inao-corrige", "memoire"].includes(a.source), a.appellation);
  }
});

test("appellations connues", () => {
  const cases = {
    "Chablis": ["bourgogne", ["Blanc"], ["chardonnay"]],
    "Pauillac": ["bordeaux", ["Rouge"], ["cabernet franc", "cabernet-sauvignon", "carmenère", "cot", "merlot", "petit verdot"]],
    "Morgon": ["beaujolais", ["Rouge"], ["gamay"]],
    "Madiran": ["sud-ouest", ["Rouge"], ["tannat"]],
    "Tavel": ["rhone", ["Rosé"], null],
    "Champagne": ["champagne", ["Champagne", "Champagne rosé"], null],
  };
  for (const [name, [region, types, cepages]] of Object.entries(cases)) {
    const a = byName.get(name);
    assert.equal(a.region, region, name);
    assert.deepEqual(a.types, types, name);
    if (cepages) assert.deepEqual(a.cepages, cepages, name);
  }
});
