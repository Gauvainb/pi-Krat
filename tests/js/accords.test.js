// GAU-43 : accords mets-vins (pikrat/static/accords.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CEPAGES, PLATS, REGIONS, TYPES, grapesOf, pairingsFor, winesFor } from "../../pikrat/static/accords.js";
import { TYPES as WINE_TYPES } from "../../pikrat/static/cellar.js";
import { WINE_REGIONS } from "../../pikrat/static/regions.js";

test("la base est cohérente : chaque plat cité existe, chaque plat sert au moins une fois", () => {
  const cited = [...Object.values(CEPAGES).flatMap(([, l]) => l), ...Object.values(REGIONS).flat(), ...Object.values(TYPES).flatMap(([, l]) => l)];
  for (const p of cited) assert.ok(p in PLATS, `plat inconnu : ${p}`);
  for (const p of Object.keys(PLATS)) assert.ok(cited.includes(p), `plat jamais proposé : ${p}`);
  assert.deepEqual(Object.keys(TYPES).sort(), [...WINE_TYPES].sort());
  for (const k of Object.keys(REGIONS)) assert.ok(WINE_REGIONS.some((r) => r.key === k), k);
});

test("cépages reconnus dans la saisie libre, synonymes compris", () => {
  assert.deepEqual(grapesOf("Riesling, Gewurztraminer"), ["Riesling", "Gewurztraminer"]);
  assert.deepEqual(grapesOf("cabernet-sauvignon / Merlot"), ["Cabernet sauvignon", "Merlot"]);
  assert.deepEqual(grapesOf("Malbec"), ["Côt (Malbec)"]);
  assert.deepEqual(grapesOf("Syrah et Grenache"), ["Syrah", "Grenache"]);
  assert.deepEqual(grapesOf("Auxerrois"), []);  // blanc d'Alsace, pas le côt de Cahors
  assert.deepEqual(grapesOf(""), []);
});

test("un vin : cépage d'abord, puis région, puis type ; 6 plats variés", () => {
  const chablis = pairingsFor({ name: "Chablis", type: "Blanc", region: "Bourgogne", grape: "Chardonnay" });
  assert.equal(chablis.reason, "Chardonnay (Bourgogne)");
  assert.equal(chablis.plats.length, 6);
  assert.equal(chablis.plats[0], "Saint-Jacques snackées");
  const families = chablis.plats.map((p) => PLATS[p]);
  for (const f of new Set(families)) assert.ok(families.filter((x) => x === f).length <= 2, f);

  const sansCepage = pairingsFor({ name: "X", type: "Rouge", region: "Cahors", grape: "" });
  assert.equal(sansCepage.reason, "Sud-Ouest");
  assert.ok(sansCepage.plats.includes("Confit de canard"));

  const rose = pairingsFor({ name: "Bandol", type: "Rosé", region: "Provence", grape: "Mourvèdre, Grenache" });
  assert.ok(!rose.plats.includes("Daube provençale") && !rose.plats.includes("Sanglier en civet"), rose.plats.join());
  assert.ok(rose.plats.includes("Ratatouille"));
  const moelleux = pairingsFor({ name: "Vouvray", type: "Moelleux / liquoreux", region: "Loire", grape: "Chenin" });
  assert.ok(moelleux.plats.includes("Tarte Tatin") && moelleux.plats.includes("Foie gras mi-cuit"));
  assert.ok(!moelleux.plats.includes("Sandre au beurre blanc"));

  // Le cépage ne suffit pas : la région compte, et un pinot noir d'Alsace (léger) va avec un poisson.
  const alsace = pairingsFor({ name: "Pinot noir", type: "Rouge", region: "Alsace", grape: "Pinot noir" });
  assert.ok(alsace.plats.includes("Choucroute garnie") && alsace.plats.includes("Thon mi-cuit"), alsace.plats.join());
  const bourgogne = pairingsFor({ name: "Pommard", type: "Rouge", region: "Bourgogne", grape: "Pinot noir" });
  assert.ok(!bourgogne.plats.includes("Thon mi-cuit"), bourgogne.plats.join());
  assert.equal(winesFor("Thon mi-cuit", [{ name: "Pinot noir", type: "Rouge", region: "Alsace", grape: "Pinot noir", bottles: 1 }])[0]?.why, "Pinot noir, rouge léger");

  // Le style prime sur le cépage : pas de coq au vin avec un champagne de pinot noir.
  const champagne = pairingsFor({ name: "Blanc de noirs", type: "Champagne", region: "Champagne", grape: "Pinot noir" });
  assert.equal(champagne.reason, "Champagne");
  assert.equal(champagne.plats[0], "Gougères");
  assert.ok(!champagne.plats.includes("Coq au vin"), champagne.plats.join());
  assert.equal(winesFor("Coq au vin", [{ name: "Blanc de noirs", type: "Champagne", region: "Champagne", grape: "Pinot noir", bottles: 1 }]).length, 0);

  const inconnu = pairingsFor({ name: "Y", type: "Rosé", region: "Mendoza", grape: "" });
  assert.equal(inconnu.reason, "Rosé");
  assert.ok(inconnu.plats.includes("Salade niçoise"));
});

test("un plat : les vins de la cave, cépage avant région avant type, épuisés exclus", () => {
  const wines = [
    { id: 1, name: "Madiran", type: "Rouge", region: "Sud-Ouest", grape: "Tannat", bottles: 2 },
    { id: 2, name: "Bordeaux sup", type: "Rouge", region: "Bordeaux", grape: "", bottles: 3 },
    { id: 3, name: "Côtes du Rhône", type: "Rouge", region: "Rhône", grape: "Syrah, Grenache", bottles: 1, alert: { status: "soon" } },
    { id: 4, name: "Vide", type: "Rouge", region: "Rhône", grape: "Syrah", bottles: 0 },
    { id: 5, name: "Muscadet", type: "Blanc", region: "Loire", grape: "Melon", bottles: 6 },
  ];
  const found = winesFor("Côte de bœuf grillée", wines);
  assert.deepEqual(found.map((f) => f.wine.id), [3, 2, 1]);
  assert.deepEqual(found.map((f) => f.why), ["Syrah", "Rouge", "Rouge"]);
  // Huîtres : plat du Bordelais, mais pas avec un bordeaux rouge.
  assert.deepEqual(winesFor("Huîtres", wines).map((f) => f.wine.id), [5]);
});
