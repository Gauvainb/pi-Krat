// Mêmes cas que tests/test_service.py : service.js doit se comporter comme service.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as cellar from "../../pikrat/static/cellar.js";
import { CellarService, MissingTab, Refused, SheetUnavailable } from "../../pikrat/static/service.js";
import { FakeSheet, HEADER, TODAY, fields, make, row } from "./helpers.js";

const firstId = async (service) => cellar.idOf((await service.load()).rows[0].wine);

test("initialisation : un fichier vide reçoit l'onglet et les en-têtes, une seule fois", async () => {
  const sheet = new FakeSheet({ "Feuille 1": [] });
  const service = new CellarService(sheet, () => TODAY);
  assert.deepEqual((await service.load()).rows, []);
  await service.load();
  assert.deepEqual(sheet.data, { "Feuille 1": [], Cave: [HEADER] });
  assert.equal(sheet.writes, 2);
});

test("initialisation : un onglet Cave vide reçoit les en-têtes", async () => {
  const sheet = new FakeSheet({ Cave: [] });
  await new CellarService(sheet, () => TODAY).load();
  assert.deepEqual(sheet.data, { Cave: [HEADER] });
});

test("initialisation : un fichier qui contient quoi que ce soit n'est jamais initialisé", async () => {
  for (const [tabs, error] of [[{ Notes: [["à garder"]] }, MissingTab],
    [{ Cave: [], Notes: [["à garder"]] }, cellar.HeaderError],
    [{ Cave: [["Chablis", "Blanc"]] }, cellar.HeaderError]]) {
    const sheet = new FakeSheet(tabs);
    await assert.rejects(new CellarService(sheet, () => TODAY).load(), error);
    assert.deepEqual([sheet.data, sheet.writes], [tabs, 0]);
  }
});

test("mouvement appliqué au stock lu juste avant l'écriture", async () => {
  const { service, sheet } = make([row({ bottles: 3 })]);
  const id = await firstId(service);
  sheet.data.Cave[1][4] = 10; // Gemini modifie la feuille
  assert.equal((await service.move(id, -1)).total, 9);
  assert.deepEqual(sheet.data.Cave[1], row({ bottles: 9 }));
});

test("la ligne est retrouvée après avoir bougé", async () => {
  const { service, sheet } = make([row()]);
  const id = await firstId(service);
  sheet.data.Cave.splice(1, 0, row({ name: "Autre vin", bottles: 7 }));
  await service.move(id, 1);
  assert.deepEqual(sheet.data.Cave.slice(1).map((r) => r[4]), [7, 4]);
});

test("jamais sous zéro, et la ligne vide reste", async () => {
  const { service, sheet } = make([row({ bottles: 1 })]);
  const id = await firstId(service);
  await service.move(id, -1);
  await assert.rejects(service.move(id, -1), Refused);
  assert.deepEqual(sheet.data.Cave, [HEADER, row({ bottles: 0 })]);
});

test("mouvements invalides refusés", async () => {
  const { service, sheet } = make([row()]);
  const id = await firstId(service);
  for (const delta of [0, null, "1", 1.5, true, 100000]) {
    await assert.rejects(service.move(id, delta), Refused, String(delta));
  }
  assert.equal(sheet.writes, 0);
});

test("deux appareils en même temps : rien n'est perdu", async () => {
  const sheet = new FakeSheet({ Cave: [HEADER, row({ bottles: 0 })] });
  sheet.slow = 2;
  const service = new CellarService(sheet, () => TODAY);
  const id = await firstId(service);
  await Promise.all(Array.from({ length: 20 }, () => service.move(id, 1)));
  assert.equal(sheet.data.Cave[1][4], 20);
});

test("annuler n'inverse que son propre mouvement, une seule fois", async () => {
  const { service, sheet } = make([row({ bottles: 4 })]);
  const id = await firstId(service);
  const mine = await service.move(id, -1);
  await service.move(id, 2); // l'autre téléphone
  sheet.data.Cave[1][4] += 3; // Gemini
  assert.equal((await service.undo(mine.id)).total, 9);
  await assert.rejects(service.undo(mine.id), Refused);
  assert.equal(sheet.data.Cave[1][4], 9);
});

test("annuler sous zéro est refusé et n'écrit rien", async () => {
  const { service, sheet } = make([row({ bottles: 0 })]);
  const id = await firstId(service);
  const added = await service.move(id, 2);
  sheet.data.Cave[1][4] = 1; // une bouteille bue ailleurs
  await assert.rejects(service.undo(added.id), Refused);
  assert.equal(sheet.data.Cave[1][4], 1);
});

test("ajout : nouvelle ligne dans l'ordre des colonnes de la feuille", async () => {
  const header = ["Perso", "Bouteilles", "Nom", "Type", "Région", "Année", "Cépage", "Garde (ans)"];
  const { service, sheet } = make([], header);
  const result = await service.add(fields({ garde: null, grape: "" }));
  assert.equal(result.created, true);
  assert.deepEqual(sheet.data.Cave[1], ["", 3, "Chablis", "Blanc", "Bourgogne", 2022, "", ""]);
});

test("ajout : même identité = la ligne augmente, rien d'autre ne change", async () => {
  const { service, sheet } = make([row({ bottles: 2, grape: "", garde: "" })]);
  const result = await service.add(fields({ name: " CHABLIS ", bottles: 3, garde: 8 }));
  assert.deepEqual([result.created, result.total], [false, 5]);
  assert.deepEqual(sheet.data.Cave, [HEADER, row({ bottles: 5, grape: "", garde: "" })]);
});

test("ajout : une autre année est un autre vin", async () => {
  const { service, sheet } = make([row()]);
  await service.add(fields({ year: "NM" }));
  assert.equal(sheet.data.Cave.length, 3);
});

test("annuler l'ajout d'un nouveau vin laisse la ligne à zéro", async () => {
  const { service, sheet } = make();
  await service.undo((await service.add(fields())).id);
  assert.equal(sheet.data.Cave[1][4], 0);
});

test("saisie invalide refusée avant toute écriture", async () => {
  const { service, sheet } = make();
  for (const changes of [{ name: "" }, { name: "=1+1" }, { type: "Bière" }, { year: "20" }, { bottles: -1 },
    { garde: 0 }, { region: { a: 1 } }]) {
    await assert.rejects(service.add(fields(changes)), (e) => e instanceof Refused && e.code === 400);
  }
  assert.equal(sheet.writes, 0);
});

test("lignes à vérifier et doublons jamais écrits", async () => {
  const rows = [row({ bottles: "?" }), row({ name: "Double" }), row({ name: "Double", bottles: 1 })];
  const { service, sheet } = make(rows);
  const broken = cellar.wineId("Chablis", "Blanc", "Bourgogne", 2022);
  const double = cellar.wineId("Double", "Blanc", "Bourgogne", 2022);
  for (const [id, name] of [[broken, "Chablis"], [double, "Double"]]) {
    await assert.rejects(service.move(id, 1), Refused);
    await assert.rejects(service.add(fields({ name })), Refused);
    await assert.rejects(service.edit(id, fields({ name }), fields({ name, bottles: 1 })), Refused);
  }
  assert.deepEqual([sheet.data.Cave, sheet.writes], [[HEADER, ...rows], 0]);
});

test("en-tête manquant : toute écriture bloquée", async () => {
  const header = HEADER.filter((t) => t !== "Cépage");
  const { service, sheet } = make([["Chablis", "Blanc", "Bourgogne", 2022, 3, 5]], header);
  const id = cellar.wineId("Chablis", "Blanc", "Bourgogne", 2022);
  for (const action of [() => service.move(id, 1), () => service.add(fields()),
    () => service.edit(id, fields(), fields({ bottles: 1 }))]) {
    await assert.rejects(action(), cellar.HeaderError);
  }
  assert.equal(sheet.writes, 0);
});

test("panne signalée, et l'annulation reste possible après", async () => {
  const { service, sheet } = make([row({ bottles: 1 })]);
  const mine = await service.move(await firstId(service), 1);
  sheet.down = true;
  await assert.rejects(service.undo(mine.id), SheetUnavailable);
  sheet.down = false;
  assert.equal((await service.undo(mine.id)).total, 1);
});

const editing = async () => {
  const made = make([[...row(), "note perso"], row({ name: "Autre" })], [...HEADER, "Note"]);
  return { ...made, id: await firstId(made.service) };
};

test("modification : seules les cellules changées sont écrites", async () => {
  const { service, sheet, id } = await editing();
  sheet.data.Cave[1][1] = "blanc"; // casse saisie à la main : conservée
  const result = await service.edit(id, fields(), fields({ name: "Chablis 1er Cru", garde: null }));
  assert.equal(result.changed, 2);
  assert.deepEqual(sheet.data.Cave[1], ["Chablis 1er Cru", "blanc", "Bourgogne", 2022, 3, "Chardonnay", "", "note perso"]);
});

test("modification refusée si la ligne a changé depuis l'ouverture du formulaire", async () => {
  const { service, sheet, id } = await editing();
  sheet.data.Cave[1][4] = 1;
  await assert.rejects(service.edit(id, fields(), fields({ bottles: 6 })), Refused);
  assert.equal(sheet.writes, 0);
});

test("modification refusée si elle crée un doublon", async () => {
  const { service, sheet, id } = await editing();
  await assert.rejects(service.edit(id, fields(), fields({ name: "autre" })), Refused);
  assert.equal(sheet.writes, 0);
});

test("suppression de la ligne entière, même à zéro bouteille", async () => {
  const { service, sheet } = make([row({ bottles: 0 }), row({ name: "Morgon", type: "Rouge" })]);
  const id = await firstId(service);
  assert.equal((await service.delete(id, fields({ bottles: 0 }))).name, "Chablis");
  assert.deepEqual(sheet.data.Cave, [HEADER, row({ name: "Morgon", type: "Rouge" })]);
});

test("suppression refusée si la ligne a changé depuis l'affichage", async () => {
  const { service, sheet } = make([row()]);
  const id = await firstId(service);
  sheet.data.Cave[1][4] = 7;
  await assert.rejects(service.delete(id, fields()), Refused);
  assert.equal(sheet.data.Cave.length, 2);
});
