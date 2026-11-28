// Source « Sur ce téléphone » : enregistrement, relecture, et mêmes réponses que le serveur.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LocalSheet, localStore } from "../../pikrat/static/store-local.js";
import { HEADER, TODAY, fields } from "./helpers.js";

/** Stockage en mémoire ; `failNext` simule une écriture impossible (disque plein). */
function memory(initial = {}) {
  const saved = { ...initial };
  return {
    saved,
    failNext: false,
    async read(key) { return key in saved ? saved[key] : null; },
    async write(key, text) {
      if (this.failNext) { this.failNext = false; throw new Error("disque plein"); }
      saved[key] = text;
    },
  };
}

const open = (storage) => localStore({ storage, today: () => TODAY });

test("premier lancement : cave vide prête, avec les en-têtes enregistrés", async () => {
  const storage = memory();
  const snap = await open(storage).load();
  assert.deepEqual([snap.wines, snap.problems, snap.sheet_name], [[], [], "Ma cave"]);
  assert.deepEqual(JSON.parse(storage.saved["pikrat-cave"]).tabs, { Cave: [HEADER] });
});

test("ajout, +/−, modification, suppression, annulation, et tout est relu après redémarrage", async () => {
  const storage = memory();
  const store = open(storage);
  const { result: added } = await store.add(fields());
  assert.deepEqual([added.created, added.total], [true, 3]);
  const id = (await store.load()).wines[0].id;
  const { result: moved } = await store.move(id, -1);
  assert.equal(moved.total, 2);
  await store.undo(moved.id);
  await store.add(fields({ name: "Morgon", type: "Rouge", region: "Beaujolais" }));
  const seen = { ...fields(), year: 2022 };
  await store.edit(id, seen, fields({ bottles: 6, garde: 8 }));

  const again = await open(storage).load(); // « redémarrage » : nouvelle instance, même stockage
  assert.deepEqual(again.wines.map((w) => [w.name, w.bottles, w.garde]), [["Chablis", 6, 8], ["Morgon", 3, 5]]);
  const morgon = again.wines[1];
  await open(storage).remove(morgon.id, { ...fields({ name: "Morgon", type: "Rouge", region: "Beaujolais" }), year: 2022 });
  assert.deepEqual((await open(storage).load()).wines.map((w) => w.name), ["Chablis"]);
});

test("les alertes de garde ont la même forme que celles du serveur", async () => {
  const store = open(memory());
  await store.add(fields({ year: "2019", garde: 7 })); // fin 2026, on est le 27/11/2026
  const [wine] = (await store.load()).wines;
  assert.deepEqual(wine.alert, { status: "soon", end_year: 2026 });
});

test("refus et erreurs : mêmes statuts et mêmes corps que le serveur", async () => {
  const store = open(memory());
  await assert.rejects(store.add(fields({ bottles: -1 })),
    (e) => e.status === 400 && e.payload.state === "refused" && /Bouteilles/.test(e.payload.error));
  await assert.rejects(store.move("inconnu", 1), (e) => e.status === 404 && e.payload.state === "refused");
  await assert.rejects(store.undo("0000000000000000"), (e) => e.status === 404);
});

test("une écriture impossible ne laisse aucune trace, ni en mémoire ni sur le disque", async () => {
  const storage = memory();
  const store = open(storage);
  await store.add(fields());
  const before = storage.saved["pikrat-cave"];
  storage.failNext = true;
  await assert.rejects(store.add(fields({ name: "Morgon" })), (e) => e.status === 500);
  assert.equal(storage.saved["pikrat-cave"], before);
  assert.deepEqual((await store.load()).wines.map((w) => w.name), ["Chablis"]);
});

test("une cave enregistrée illisible n'est jamais écrasée", async () => {
  const storage = memory({ "pikrat-cave": "{pas du json" });
  const store = open(storage);
  await assert.rejects(store.load(), (e) => e.status === 503 && e.payload.state === "unreachable");
  await assert.rejects(store.add(fields()), (e) => e.status === 503);
  assert.equal(storage.saved["pikrat-cave"], "{pas du json");
});

test("feuille locale : lecture d'un onglet absent = erreur, copie indépendante des données", async () => {
  const sheet = new LocalSheet(memory());
  await assert.rejects(sheet.values("Cave"));
  await sheet.addTab("Cave");
  await sheet.writeHeader("Cave", HEADER);
  const copy = await sheet.values("Cave");
  copy[0][0] = "modifié";
  assert.equal((await sheet.values("Cave"))[0][0], "Nom");
});
