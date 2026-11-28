// Mêmes cas que tests/test_cellar.py : cellar.js doit donner les mêmes résultats que cellar.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as cellar from "../../pikrat/static/cellar.js";
import { HEADER, TODAY, row } from "./helpers.js";

const parse = (rows, header = HEADER) => cellar.parseSheet([header, ...rows], TODAY);

test("colonnes trouvées par leur titre, dans n'importe quel ordre, colonnes en plus ignorées", () => {
  const header = ["Note", "Bouteilles", "annee", "NOM", "Type", "Région", "Garde (ans)", "Cépage"];
  const sheet = parse([["x", "2", "nm", "Brut", "champagne", "Champagne", "", ""]], header);
  const { wine } = sheet.rows[0];
  assert.deepEqual([wine.name, wine.type, wine.year, wine.bottles, wine.garde], ["Brut", "Champagne", "NM", 2, null]);
  assert.equal(sheet.columns.bottles, 1);
});

test("les onze types sont acceptés", () => {
  const sheet = parse(cellar.TYPES.map((type, i) => row({ name: `v${i}`, type })));
  assert.deepEqual(sheet.rows.map((r) => r.wine.type), cellar.TYPES);
  assert.equal(cellar.TYPES.length, 11);
});

test("un en-tête manquant ou en double bloque tout", () => {
  assert.throws(() => parse([], HEADER.filter((t) => t !== "Bouteilles")),
    (e) => e instanceof cellar.HeaderError && e.missing.join() === "Bouteilles");
  assert.throws(() => parse([], [...HEADER, "nom"]),
    (e) => e instanceof cellar.HeaderError && e.duplicated.join() === "Nom");
  assert.throws(() => cellar.parseSheet([], TODAY), cellar.HeaderError);
});

test("les lignes invalides sont signalées avec leur numéro", () => {
  const bad = [row({ name: "" }), row({ type: "Jaune" }), row({ region: "" }), row({ year: "20XX?" }),
    row({ year: 1899 }), row({ year: 2027 }), row({ bottles: "" }), row({ bottles: -1 }), row({ bottles: 1.5 }),
    row({ bottles: "deux" }), row({ bottles: "=2+1" }), row({ garde: "5 ans" }), row({ garde: 0 }),
    row({ garde: 101 }), row({ name: "=HYPERLINK(1)" }), row({ bottles: true })];
  for (const values of bad) {
    const sheet = parse([values]);
    assert.equal(sheet.rows.length, 0, JSON.stringify(values));
    assert.equal(sheet.problems[0].number, 2);
  }
});

test("lignes vides ignorées, lignes courtes acceptées", () => {
  const sheet = parse([[], ["", "", "", "", "", "", ""], ["Vin", "Rouge", "Jura", "2020", 1]]);
  assert.deepEqual(sheet.rows.map((r) => [r.number, r.wine.name]), [[4, "Vin"]]);
  assert.deepEqual(sheet.problems, []);
});

test("les doublons sont tous signalés, même avec une autre casse, des accents ou des espaces", () => {
  const sheet = parse([row(), row({ name: "  chablis ", region: "BOURGOGNE", bottles: 9 }), row({ year: 2021 })]);
  assert.deepEqual(sheet.rows.map((r) => r.number), [4]);
  assert.deepEqual(sheet.problems.map((p) => p.number), [2, 3]);
  assert.match(sheet.problems[0].reasons[0], /ligne 3/);
});

test("un double invalide rend la ligne valide intouchable", () => {
  const sheet = parse([row(), row({ bottles: "?", year: 2022.0 })]);
  assert.equal(sheet.rows.length, 0);
  assert.deepEqual(sheet.problems.map((p) => p.number), [2, 3]);
});

test("accents et casse ignorés dans l'identité", () => {
  assert.equal(cellar.wineId("Côte Rôtie", "Rouge", "Rhône", 2019), cellar.wineId("cote  rotie", "ROUGE", "rhone", "2019"));
  assert.notEqual(cellar.wineId("Chablis", "Blanc", "Bourgogne", 2019), cellar.wineId("Chablis", "Blanc", "Bourgogne", 2020));
});

const status = (today, changes = {}) => {
  const garde = cellar.gardeOf({ name: "v", type: "Blanc", region: "r", year: 2022, bottles: 1, garde: 5, ...changes }, today);
  return garde && [garde.status, garde.endYear];
};

test("garde : limites", () => {
  for (const [today, expected] of [["2027-06-29", "ok"], ["2027-06-30", "soon"], ["2027-12-31", "soon"], ["2028-01-01", "expired"]]) {
    assert.deepEqual(status(today), [expected, 2027], today);
  }
});

test("garde : pas d'alerte sans stock, sans millésime ou sans durée", () => {
  assert.equal(status("2040-01-01", { bottles: 0 }), null);
  assert.equal(status("2040-01-01", { year: "NM" }), null);
  assert.equal(status("2040-01-01", { garde: null }), null);
});
