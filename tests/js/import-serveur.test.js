// PK-1.4 : la réponse de GET /api/wines du serveur actuel s'importe telle quelle.
// fixtures/api-wines.json est une vraie réponse du serveur Python (scénario « probleme » de l'aperçu).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readImport } from "../../pikrat/static/cellar.js";
import { localStore } from "../../pikrat/static/store-local.js";
import { TODAY } from "./helpers.js";

const server = JSON.parse(readFileSync(new URL("./fixtures/api-wines.json", import.meta.url), "utf8"));

test("les vins valides du serveur sont lus tels quels, champs en plus ignorés", () => {
  const wines = readImport(server, TODAY);
  assert.equal(wines.length, server.wines.length);
  for (const [read, original] of wines.map((w, i) => [w, server.wines[i]])) {
    assert.deepEqual(read, Object.fromEntries(Object.keys(read).map((k) => [k, original[k]])));
  }
});

test("importé dans une cave vide, on retrouve la même cave (stock, garde, alertes)", async () => {
  const saved = {};
  const store = localStore({ storage: { read: async (k) => saved[k] ?? null, write: async (k, t) => { saved[k] = t; } },
    today: () => TODAY });
  await store.importCave(server, "replace");
  const keep = ({ name, type, region, year, bottles, grape, garde, alert }) => ({ name, type, region, year, bottles, grape, garde, alert });
  assert.deepEqual((await store.load()).wines.map(keep), server.wines.map(keep));
});

test("les lignes à vérifier du serveur ne sont pas importées", () => {
  assert.ok(server.problems.length > 0);
  assert.equal(readImport(server, TODAY).length, server.wines.length);
});
