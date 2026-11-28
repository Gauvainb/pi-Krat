// PK-1.8 : reconnaissance des régions pour la carte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OTHER, WINE_REGIONS, regionOf } from "../../pikrat/static/regions.js";
import { REGION_PATHS } from "../../pikrat/static/carte.js";

test("noms usuels reconnus sans casse, accents, tirets ni « St »", () => {
  const cases = { "Loire": "loire", "VALLEE DE LA LOIRE": "loire", "Rhône": "rhone", "cotes du rhone": "rhone",
    "Sud Ouest": "sud-ouest", "sud-ouest": "sud-ouest", "Languedoc-Roussillon": "languedoc", "St-Emilion": "bordeaux",
    " bourgogne ": "bourgogne", "Corsica": "corse", "Vallée du Rhône": "rhone" };
  for (const [text, key] of Object.entries(cases)) assert.equal(regionOf(text).key, key, text);
});

test("hors France ou inconnu : Autre", () => {
  for (const text of ["Italie", "Espagne", "Mendoza", "", "France", "Bourgogne-Franche-Comté"]) {
    assert.equal(regionOf(text), OTHER, text);
  }
});

test("chaque région de la liste a son contour sur la carte, et inversement", () => {
  assert.deepEqual(WINE_REGIONS.map((r) => r.key).sort(), Object.keys(REGION_PATHS).sort());
  for (const d of Object.values(REGION_PATHS)) assert.match(d, /^M[\d LMZ]+Z$/);
});
