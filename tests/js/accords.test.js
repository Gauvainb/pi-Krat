// GAU-44 : accords mets-vins par profils (pikrat/static/accords.js, accords-base.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLATS, grapesOf, pairingsFor, profileOf, score, winesFor } from "../../pikrat/static/accords.js";
import { AROMES, APPELLATIONS, CEPAGES_REGION, PROFILS, STYLES, TERROIRS, VINS } from "../../pikrat/static/accords-base.js";
import { TYPES as WINE_TYPES } from "../../pikrat/static/cellar.js";
import { WINE_REGIONS } from "../../pikrat/static/regions.js";

const TODAY = "2026-12-13";
const MARKS = new Set(("iode chair oeuf acide acide2 piquant sale sucresale amer riche creme friture vinrouge vinblanc " +
  "vinjaune lait lave bleu chevre dur d1 d2 d3 chocolat").split(" "));
const tagsOf = (o) => [o.ar, o.evo, o.doux?.evo, ...Object.values(o.v || {}).flatMap((v) => [v.ar, v.evo])]
  .filter(Boolean).flatMap((t) => t.split(" "));

test("la base est cohérente : marqueurs, arômes, cépages, régions et plats connus", () => {
  for (const [plat, d] of Object.entries(PROFILS)) {
    assert.ok([1, 2, 3].includes(d.i) && [0, 1, 2].includes(d.g), plat);
    for (const m of d.m) assert.ok(MARKS.has(m), `${plat} : marqueur ${m}`);
    for (const a of d.ar) assert.ok(a in AROMES, `${plat} : arôme ${a}`);
    if (d.family === "dessert") assert.ok(["d1", "d2", "d3"].some((x) => d.m.has(x)), plat);
  }
  for (const [name, w] of [...Object.entries(VINS), ...Object.entries(STYLES)]) for (const a of tagsOf(w)) assert.ok(a in AROMES, `${name} : ${a}`);
  assert.deepEqual(Object.keys(STYLES).sort(), WINE_TYPES.filter((t) => t !== "Rouge" && t !== "Blanc").sort());
  for (const [, , byType] of APPELLATIONS) for (const g of Object.values(byType).flat()) assert.ok(g in VINS, g);
  for (const byRegion of Object.values(CEPAGES_REGION)) for (const g of Object.values(byRegion).flat()) assert.ok(g in VINS, g);
  for (const [k, plats] of Object.entries(TERROIRS)) {
    assert.ok(WINE_REGIONS.some((r) => r.key === k), k);
    for (const p of plats) assert.ok(p in PROFILS, p);
  }
});

test("chaque plat trouve au moins un vin de la base", () => {
  const wines = [
    ...Object.keys(VINS).map((g) => ({ name: g, type: VINS[g].t === undefined ? "Blanc" : "Rouge", region: "", grape: g })),
    ...Object.keys(STYLES).map((t) => ({ name: t, type: t, region: "", grape: "" })),
    { name: "Banyuls", type: "Fortifié", region: "Roussillon", grape: "Grenache" },
  ].map((w) => profileOf(w, TODAY));
  for (const plat of Object.keys(PROFILS)) assert.ok(wines.some((p) => score(p, plat)?.score >= 8), `aucun vin pour ${plat}`);
});

test("cépages reconnus dans la saisie libre, synonymes compris", () => {
  assert.deepEqual(grapesOf("Riesling, Gewurztraminer"), ["Riesling", "Gewurztraminer"]);
  assert.deepEqual(grapesOf("cabernet-sauvignon / Merlot"), ["Cabernet sauvignon", "Merlot"]);
  assert.deepEqual(grapesOf("Malbec"), ["Côt (Malbec)"]);
  assert.deepEqual(grapesOf("Syrah et Grenache"), ["Syrah", "Grenache"]);
  assert.deepEqual(grapesOf("Auxerrois"), []);  // blanc d'Alsace, pas le côt de Cahors
  assert.deepEqual(grapesOf(""), []);
});

test("profil : appellation, cépages déduits, sucre lu dans le nom", () => {
  const chablis = profileOf({ name: "Chablis 1er cru", type: "Blanc", region: "Bourgogne", grape: "", year: 2023 }, TODAY);
  assert.deepEqual([chablis.grapes, chablis.c, chablis.a, chablis.app.id], [["Chardonnay"], 1, 3, "chablis"]);
  const meursault = profileOf({ name: "Meursault", type: "Blanc", region: "Bourgogne", grape: "Chardonnay", year: 2023 }, TODAY);
  assert.equal(meursault.c, 3);
  const pauillac = profileOf({ name: "Château X", type: "Rouge", region: "Pauillac", grape: "", year: 2022 }, TODAY);
  assert.deepEqual(pauillac.grapes, ["Cabernet sauvignon", "Merlot"]);
  assert.equal(pauillac.t, 3);
  const sugar = (name, type, grape = "") => profileOf({ name, type, region: "", grape, year: "NM" }, TODAY).s;
  assert.equal(sugar("Champagne brut", "Champagne"), 0);
  assert.equal(sugar("Champagne demi-sec", "Champagne"), 1);
  assert.equal(sugar("Champagne sec", "Champagne"), 1);  // « sec » sur des bulles = demi-sec
  assert.equal(sugar("Gewurztraminer", "Blanc", "Gewurztraminer"), 1);  // demi-sec par défaut (décision du 13/12)
  assert.equal(sugar("Gewurztraminer sec", "Blanc", "Gewurztraminer"), 0);
  assert.equal(sugar("Riesling VT", "Blanc", "Riesling"), 2);
  assert.equal(sugar("Riesling SGN", "Blanc", "Riesling"), 3);
  assert.equal(sugar("Sauternes", "Moelleux / liquoreux"), 3);
  const champagneBdn = profileOf({ name: "Blanc de noirs", type: "Champagne", region: "Champagne", grape: "Pinot noir", year: "NM" }, TODAY);
  assert.equal(champagneBdn.c, 2);
});

test("garde : tanins fondus, arômes d'évolution seulement quand ils sont sûrs", () => {
  const old = profileOf({ name: "Pauillac", type: "Rouge", region: "Bordeaux", grape: "", year: 2000, garde: 20 }, TODAY);
  assert.equal(old.stage, "évolué");
  assert.ok(old.red && old.t === 1 && old.ar.has("cuir") && !old.ar.has("fruite"));
  const young = profileOf({ name: "Pauillac", type: "Rouge", region: "Bordeaux", grape: "", year: 2023, garde: 20 }, TODAY);
  assert.deepEqual([young.stage, young.t], ["jeune", 3]);
  // Mondeuse : pas de source sûre sur son évolution, donc pas d'arômes ajoutés (lignes ❓ désactivées).
  const mondeuse = profileOf({ name: "Mondeuse", type: "Rouge", region: "Savoie", grape: "Mondeuse", year: 2000 }, TODAY);
  assert.equal(mondeuse.stage, "évolué");
  assert.deepEqual([...mondeuse.ar].sort(), ["fruite", "poivre"]);
  // Un rouge vieilli reste un rouge : jamais d'huîtres.
  const pinot = profileOf({ name: "Pinot noir", type: "Rouge", region: "Alsace", grape: "Pinot noir", year: 2010 }, TODAY);
  assert.ok(pinot.red && pinot.t >= 1);
  assert.equal(score(pinot, "Huîtres"), null);
});

const CAVE = [
  { id: 1, name: "Blanc de noirs brut", type: "Champagne", region: "Champagne", grape: "Pinot noir", year: "NM", bottles: 2 },
  { id: 2, name: "Pinot noir", type: "Rouge", region: "Alsace", grape: "Pinot noir", year: 2023, bottles: 2 },
  { id: 3, name: "Madiran", type: "Rouge", region: "Sud-Ouest", grape: "Tannat", year: 2020, bottles: 2 },
  { id: 4, name: "Sauternes", type: "Moelleux / liquoreux", region: "Bordeaux", grape: "Sémillon", year: 2015, bottles: 2 },
  { id: 5, name: "Gewurztraminer", type: "Blanc", region: "Alsace", grape: "Gewurztraminer", year: 2022, bottles: 2 },
  { id: 6, name: "Sancerre", type: "Blanc", region: "Loire", grape: "", year: 2024, bottles: 2 },
  { id: 7, name: "Muscadet", type: "Blanc", region: "Loire", grape: "", year: 2024, bottles: 2 },
  { id: 8, name: "Banyuls", type: "Fortifié", region: "Roussillon", grape: "Grenache", year: 2010, bottles: 2 },
  { id: 9, name: "Meursault", type: "Blanc", region: "Bourgogne", grape: "Chardonnay", year: 2020, bottles: 2 },
  { id: 10, name: "Vin jaune", type: "Blanc", region: "Jura", grape: "Savagnin", year: 2015, bottles: 2 },
  { id: 11, name: "Vide", type: "Rouge", region: "Bordeaux", grape: "Merlot", year: 2020, bottles: 0 },
];
const ids = (plat, gout = null) => winesFor(plat, CAVE, gout, TODAY).map((f) => f.wine.id);

test("un vin : pas de coq au vin avec un champagne de pinot noir, des huîtres avec un Muscadet", () => {
  const champagne = pairingsFor(CAVE[0], 6, TODAY);
  assert.ok(!champagne.plats.includes("Coq au vin") && champagne.plats.includes("Huîtres"), champagne.plats.join());
  assert.equal(pairingsFor(CAVE[6], 6, TODAY).plats[0], "Huîtres");
  const sauternes = pairingsFor(CAVE[3], 6, TODAY);
  assert.ok(sauternes.plats.includes("Foie gras mi-cuit") && sauternes.plats.includes("Roquefort"));
  assert.match(sauternes.why["Roquefort"], /sel du bleu/);
  const madiran = pairingsFor(CAVE[2], 6, TODAY);
  assert.ok(madiran.plats.includes("Confit de canard") && !madiran.plats.some((p) => PLATS[p] === "poisson"), madiran.plats.join());
  // Variété : au plus trois plats de la même famille (les vins doux n'ont que desserts et fromages).
  for (const w of CAVE.filter((x) => profileOf(x, TODAY).s < 2)) {
    const fam = pairingsFor(w, 6, TODAY).plats.map((p) => PLATS[p]);
    for (const f of new Set(fam)) assert.ok(fam.filter((x) => x === f).length <= 3, `${w.name} : ${f}`);
  }
});

test("un plat : règles de sommelier, épuisés exclus", () => {
  assert.equal(ids("Huîtres")[0], 7);
  assert.ok(!ids("Huîtres").includes(2) && !ids("Huîtres").includes(3));  // iodé : jamais de rouge
  assert.ok(ids("Thon mi-cuit").includes(2) && !ids("Thon mi-cuit").includes(3));  // rouge léger oui, tannique non
  assert.equal(ids("Foie gras mi-cuit")[0], 4);
  assert.ok(!ids("Foie gras mi-cuit").includes(2) && !ids("Foie gras mi-cuit").includes(3));
  assert.equal(ids("Roquefort")[0], 4);
  assert.deepEqual(ids("Fondant au chocolat"), [8]);
  assert.equal(ids("Crottin de Chavignol")[0], 6);
  assert.equal(ids("Munster")[0], 5);
  assert.equal(ids("Poulet au vin jaune")[0], 10);
  assert.ok(!ids("Côte de bœuf grillée").includes(9));  // pas de blanc avec une côte de bœuf
  assert.ok(!ids("Côte de bœuf grillée").includes(11));  // épuisé
});

test("goût personnel : les vins du goût choisi d'abord, jamais un vin doux forcé sur un plat salé", () => {
  const flambee = winesFor("Tarte flambée", CAVE, "doux", TODAY);
  assert.ok(flambee.length && flambee.every((f) => !f.liked), flambee.map((f) => f.wine.name).join());  // aucun liquoreux ne va
  const fg = winesFor("Foie gras mi-cuit", CAVE, "sec", TODAY);
  assert.ok(fg.findIndex((f) => !f.liked) > fg.findIndex((f) => f.liked));  // groupe « mon goût » en tête
  const sec = ids("Foie gras mi-cuit", "sec");
  assert.ok(sec.indexOf(1) < sec.indexOf(5), sec.join());  // champagne brut avant le gewurztraminer demi-sec
  assert.equal(ids("Foie gras mi-cuit", "doux")[0], 4);
  assert.equal(ids("Poulet tikka masala", "demi-sec")[0], 5);
});
