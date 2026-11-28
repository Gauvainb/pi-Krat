// PK-1.3 : export / import d'une cave. Fichier validé en entier avant toute écriture.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as cellar from "../../pikrat/static/cellar.js";
import { Refused } from "../../pikrat/static/service.js";
import { localStore } from "../../pikrat/static/store-local.js";
import { HEADER, TODAY, fields, make, row } from "./helpers.js";

const wine = (changes = {}) => ({ ...fields(), year: 2022, ...changes });
const file = (wines) => ({ format: cellar.EXPORT_FORMAT, version: cellar.EXPORT_VERSION, exported: TODAY, wines });

function memory() {
  const saved = {};
  return { saved, read: async (k) => saved[k] ?? null, write: async (k, t) => { saved[k] = t; } };
}

test("l'export contient les 7 champs de chaque vin, la date, le format et la version", () => {
  const snap = { today: TODAY, wines: [{ id: "x", row: 2, alert: null, ...wine({ garde: null }) }] };
  assert.deepEqual(cellar.exportCave(snap), file([wine({ garde: null })]));
});

test("un export se relit à l'identique", () => {
  const wines = [wine(), wine({ name: "Morgon", type: "Rouge", year: "NM", garde: null, grape: "" })];
  assert.deepEqual(cellar.readImport(file(wines), TODAY), wines);
});

test("fichiers refusés en entier : pas une cave, autre version, vin invalide, doublon", () => {
  const refused = [null, [], "texte", {}, { wines: "x" }, { format: "autre", version: 1, wines: [] },
    file([]) && { ...file([]), version: 2 }, file([wine(), wine({ bottles: -1 })]), file([wine(), 42]),
    file([wine(), wine({ name: " CHABLIS " })]), file(Array.from({ length: cellar.MAX_IMPORT + 1 }, () => wine()))];
  for (const data of refused) assert.throws(() => cellar.readImport(data, TODAY), cellar.ImportError);
});

test("le message dit quel vin pose problème", () => {
  assert.throws(() => cellar.readImport(file([wine(), wine({ name: "Morgon", bottles: "x" })]), TODAY),
    /Vin n° 2 \(« Morgon »\).*Bouteilles/);
});

test("fusionner : ajoute les bouteilles aux vins existants, crée les autres, en une écriture", async () => {
  const { service, sheet } = make([[...row({ bottles: 2 }), ""], row({ name: "Morgon", type: "Rouge" })]);
  const result = await service.importWines([wine({ bottles: 4 }), wine({ name: "Arbois" })], "merge");
  assert.deepEqual(result, { added: 1, updated: 1, bottles: 7 });
  assert.deepEqual(sheet.data.Cave.map((r) => [r[0], r[4]]),
    [["Nom", "Bouteilles"], ["Chablis", 6], ["Morgon", 3], ["Arbois", 3]]);
  assert.equal(sheet.writes, 1);
});

test("remplacer : la cave ne contient plus que le fichier, les en-têtes sont gardés", async () => {
  const header = [...HEADER, "Note"];
  const { service, sheet } = make([[...row(), "perso"]], header);
  await service.importWines([wine({ name: "Arbois" })], "replace");
  assert.deepEqual(sheet.data.Cave, [header, ["Arbois", "Blanc", "Bourgogne", 2022, 3, "Chardonnay", 5, ""]]);
});

test("fusionner refuse un vin sur une ligne à vérifier ou au-delà du maximum, sans rien écrire", async () => {
  const { service, sheet } = make([row({ bottles: "?" }), row({ name: "Plein", bottles: 9998 })]);
  await assert.rejects(service.importWines([wine()], "merge"), Refused);
  await assert.rejects(service.importWines([wine({ name: "Plein", bottles: 2 })], "merge"), Refused);
  await assert.rejects(service.importWines([wine()], "autre"), Refused);
  assert.equal(sheet.writes, 0);
});

test("de bout en bout : exporter une cave puis l'importer dans une autre", async () => {
  const today = () => TODAY;
  const first = localStore({ storage: memory(), today });
  await first.add(fields());
  await first.add(fields({ name: "Morgon", type: "Rouge", region: "Beaujolais", year: "NM", garde: null }));
  const exported = JSON.parse(JSON.stringify(await first.exportCave()));

  const second = localStore({ storage: memory(), today });
  await second.add(fields({ bottles: 1 }));
  const { result } = await second.importCave(exported, "merge");
  assert.deepEqual([result.added, result.updated], [1, 1]);
  assert.deepEqual((await second.load()).wines.map((w) => [w.name, w.bottles]), [["Chablis", 4], ["Morgon", 3]]);

  await assert.rejects(second.importCave({ wines: [{ name: "?" }] }, "replace"),
    (e) => e.status === 400 && /rien n'a été importé/.test(e.payload.error));
  assert.equal((await second.load()).wines.length, 2);
});
