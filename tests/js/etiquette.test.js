// GAU-20 : lecture d'étiquettes à partir de sorties OCR simulées (une ligne = texte + hauteur à l'écran).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readLabel } from "../../pikrat/static/etiquette.js";

const AOC = JSON.parse(readFileSync(new URL("../../pikrat/static/aoc.json", import.meta.url), "utf8"));
const KNOWN = ["Cabernet sauvignon", "Chardonnay", "Gamay", "Merlot", "Pinot noir", "Riesling"];

// Étiquette simulée : [texte, hauteur]… -> un bloc ML Kit par ligne, de haut en bas.
const label = (...rows) => {
  let top = 0;
  return rows.map(([text, h]) => ({ lines: [{ text, boundingBox: { left: 0, right: 500, top, bottom: (top += h) } }] }));
};
const read = (...rows) => readLabel(label(...rows), AOC, KNOWN, 2026);

test("Chablis premier cru d'un domaine", () => {
  const r = read(["DOMAINE DU PÈRE", 60], ["CHABLIS PREMIER CRU", 40], ["Appellation Chablis Premier Cru Contrôlée", 12],
    ["2019", 30], ["Mis en bouteille au domaine", 10], ["12,5% vol", 10], ["750 ml", 10]);
  // « premier cru » est une dénomination de l'AOC Chablis, pas une appellation de la table.
  assert.deepEqual(r, { name: "Domaine du Père Chablis", year: "2019", region: "Bourgogne", type: "Blanc",
    grapes: ["Chardonnay"], appellation: "Chablis" });
});

test("château bordelais : St-Émilion grand cru, plusieurs cépages non devinés", () => {
  const r = read(["Château Belle-Vue", 50], ["SAINT-ÉMILION GRAND CRU", 25], ["Grand Vin de Bordeaux", 12], ["2015", 20]);
  assert.equal(r.appellation, "Saint-Emilion grand cru");
  assert.equal(r.name, "Château Belle-Vue Saint-Emilion grand cru");
  assert.equal(r.region, "Bordeaux");
  assert.equal(r.type, "Rouge");
  assert.deepEqual(r.grapes, []);
});

test("Alsace : cépage écrit sur l'étiquette, année de fondation ignorée", () => {
  const r = read(["Maison fondée en 1858", 10], ["RIESLING", 45], ["ALSACE", 20], ["2021", 15]);
  assert.equal(r.appellation, "Alsace ou Vin d'Alsace");
  assert.equal(r.year, "2021");
  assert.deepEqual(r.grapes, ["Riesling"]);
  assert.equal(r.region, "Alsace");
});

test("champagne brut sans millésime", () => {
  const r = read(["CHAMPAGNE", 50], ["Veuve Martin", 30], ["BRUT", 25], ["12% vol 75 cl", 10]);
  assert.equal(r.type, "Champagne");
  assert.equal(r.year, "");
  assert.equal(r.name, "Veuve Martin Champagne");
});

test("crémant rosé et appellation la plus longue", () => {
  const r = read(["Crémant de Bourgogne", 30], ["Rosé", 20], ["Brut", 15]);
  assert.equal(r.appellation, "Crémant de Bourgogne");
  assert.equal(r.type, "Effervescent rosé");
});

test("rien de reconnu : champs vides, la plus grande ligne sert de nom", () => {
  const r = read(["La Cuvée des Amis", 40], ["Vin de France", 12]);
  assert.deepEqual(r, { name: "La Cuvée des Amis", year: "", region: "", type: "", grapes: [], appellation: "" });
});

test("écriture manuscrite mal lue (Bléger, Cœur d'assemblage) : pas de nom inventé", () => {
  // Sortie réelle de ML Kit sur l'étiquette « ALSACE / Cœur d'assemblage / François Bléger » (30/11/2026).
  const r = read(["ALSACE", 40], ["rançeis", 116], ["Blig", 116]);
  assert.equal(r.appellation, "Alsace ou Vin d'Alsace");
  assert.equal(r.region, "Alsace");
  assert.equal(r.name, "Alsace");
});
