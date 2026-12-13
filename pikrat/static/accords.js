// GAU-44 : accords mets-vins hors ligne. Chaque vin a un profil (corps, tanins, acidité, sucre, bulles,
// arômes, stade de garde), chaque plat aussi ; des règles de sommelier les comparent. La région n'est
// qu'un petit bonus. Données dans accords-base.js.
import { fold } from "./cellar.js";
import { regionOf } from "./regions.js";
import { AROMES, APPELLATIONS, CEPAGES_REGION, DEFAUTS, PROFILS, STYLES, TERROIRS, VINS } from "./accords-base.js";

/** Plat -> famille (liste affichée dans l'appli). */
export const PLATS = Object.fromEntries(Object.entries(PROFILS).map(([name, p]) => [name, p.family]));

/** Goûts proposés (un seul choix, retenu sur l'appareil). */
export const GOUTS = { "sec": "Sec", "demi-sec": "Demi-sec", "doux": "Liquoreux" };  // « doux » = moelleux ou liquoreux

// --- Profil d'un vin ---------------------------------------------------------------------------------

const key = (text) => fold(String(text).replace(/[-'’()]/g, " ")).replace(/\s+/g, " ").trim();
// Autres noms courants (INAO, étiquettes, saisie libre) -> cépage de la base.
const ALIASES = {
  "cabernet sauvignon": "Cabernet sauvignon", "cot": "Côt (Malbec)", "côt": "Côt (Malbec)", "malbec": "Côt (Malbec)",
  "cinsaut": "Cinsault", "melon": "Melon de Bourgogne", "muscadet": "Melon de Bourgogne",
  "meunier": "Pinot meunier", "rolle": "Vermentino", "piquepoul": "Picpoul", "piquepoul blanc": "Picpoul",
  "sciaccarello": "Sciaccarellu", "fer": "Fer servadou", "braucol": "Fer servadou", "mansois": "Fer servadou",
  "gewurz": "Gewurztraminer", "muscat a petits grains": "Muscat", "muscat ottonel": "Muscat", "muscat d alexandrie": "Muscat",
  "grenache noir": "Grenache", "savagnin blanc": "Savagnin", "naturé": "Savagnin", "roussette": "Altesse",
  "chenin blanc": "Chenin", "sauvignon blanc": "Sauvignon", "ploussard": "Poulsard", "niellucciu": "Nielluccio",
};
const BY_KEY = new Map([...Object.keys(VINS).map((c) => [key(c), c]), ...Object.entries(ALIASES).map(([a, c]) => [key(a), c])]);
const REDS = new Set(Object.keys(VINS).filter((c) => VINS[c].t !== undefined));

/** Cépages de la base trouvés dans la cellule « Cépage » (plusieurs, séparés par des virgules). */
export function grapesOf(text) {
  const found = [];
  for (const part of String(text || "").split(/[,;/+&]| et /)) {
    const k = key(part);
    const c = BY_KEY.get(k) ?? [...BY_KEY].find(([name]) => k.startsWith(`${name} `))?.[1];
    if (c && !found.includes(c)) found.push(c);
  }
  return found;
}

// Noms d'appellation, les plus longs d'abord (« Muscat de Rivesaltes » avant « Rivesaltes »).
const APP_NAMES = APPELLATIONS.flatMap(([id, names, grapes]) => names.map((n) => ({ id, label: n, k: key(n), grapes })))
  .sort((x, y) => y.k.length - x.k.length);
const appellationOf = (wine) => {
  const text = ` ${key(`${wine.name || ""} ${wine.region || ""}`)} `;
  return APP_NAMES.find((a) => text.includes(` ${a.k} `)) ?? null;
};

const EFFERVESCENTS = new Set(["Champagne", "Champagne rosé", "Effervescent", "Effervescent rosé"]);
/** Sucre lu dans le nom (null si rien). « Sec » sur un effervescent veut dire demi-sec. */
function sugarOf(name, type) {
  const t = ` ${key(name)} `;
  if (/ (sgn|selection de grains nobles|grains nobles|liquoreux) /.test(t)) return 3;
  if (/ (moelleux|doux|vt|vendanges tardives) /.test(t)) return 2;
  if (/ (demi sec|tendre|extra dry) /.test(t)) return 1;
  if (/ (brut nature|extra brut|brut) /.test(t)) return 0;
  if (/ sec /.test(t)) return EFFERVESCENTS.has(type) ? 1 : 0;
  return null;
}

const resolve = (base, keys) => {
  const variant = keys.map((k) => base.v?.[k]).find(Boolean);
  return { ...base, ...variant };
};
const tags = (text) => (text || "").split(" ").filter(Boolean);

/** Profil d'un vin de la cave. today : « AAAA-MM-JJ ». */
export function profileOf(wine, today = new Date().toISOString().slice(0, 10)) {
  const type = wine.type in STYLES || wine.type === "Rouge" || wine.type === "Blanc" ? wine.type : "Autre";
  const app = appellationOf(wine);
  const region = regionOf(wine.region || "");
  const keys = [app?.id, region.key].filter(Boolean);
  let grapes = grapesOf(wine.grape);
  let inferred = false;
  if (!grapes.length) {
    grapes = app?.grapes[type] ?? CEPAGES_REGION[type]?.[region.key] ?? [];
    inferred = grapes.length > 0;
  }
  const named = sugarOf(wine.name || "", type);
  const still = type === "Rouge" || type === "Blanc";
  // Rouge ou blanc tranquille : les cépages font le profil (couleur cohérente seulement).
  const own = grapes.filter((g) => still && REDS.has(g) === (type === "Rouge")).map((g) => resolve(VINS[g], keys));
  let p;
  if (own.length) {
    p = { c: Math.max(...own.map((x) => x.c)), t: Math.max(...own.map((x) => x.t || 0)),
      a: Math.round(own.reduce((n, x) => n + x.a, 0) / own.length), s: Math.max(...own.map((x) => x.s || 0)),
      ar: own.flatMap((x) => tags(x.ar)), g: own.map((x) => x.g).find(Boolean),
      evo: own.flatMap((x) => tags(x.evo)), doux: own.find((x) => x.doux)?.doux };
  } else {
    const base = still ? DEFAUTS[type] : resolve(STYLES[type], keys);
    const grape = grapes.map((g) => resolve(VINS[g], keys))[0];
    p = { c: base.c, t: base.t || 0, a: base.a, s: base.s || 0, ar: tags(base.ar), g: base.g, evo: tags(base.evo), b: base.b };
    if (grape) {
      // Le cépage n'apporte que ses arômes de fruit ; garde et évolution s'il fait des moelleux.
      p.ar.push(...tags(grape.ar).filter((x) => !["boise", "beurre", "cuir", "terreux"].includes(x)));
      if (type === "Moelleux / liquoreux") {
        const sweet = grape.doux ?? (grape.s >= 2 ? grape : null);
        if (sweet) { p.g = sweet.g; p.evo = tags(sweet.evo); }
        if (grape.s >= 2) p.s = Math.max(p.s, grape.s);
      }
      if (type === "Champagne" && ["Pinot noir", "Pinot meunier"].includes(grapes[0])) p.c = 2;  // blanc de noirs
    }
  }
  if (named !== null) p.s = named;
  // Couleur fixée avant la garde : un rouge évolué aux tanins fondus reste un rouge.
  const red = type === "Rouge" || (type === "Fortifié" && p.t >= 1);
  const white = !red && !["Rosé", "Champagne rosé", "Effervescent rosé", "Orange"].includes(type);
  if (still && p.s >= 2 && p.doux) { p.g = p.doux.g; p.evo = tags(p.doux.evo); }

  // Garde : la durée de la fiche prime ; l'évolution aromatique seulement pour les vins de garde (> 5 ans).
  let stage = null;
  const year = Number(wine.year);
  const garde = wine.garde ?? p.g?.[1];
  if (Number.isInteger(year) && garde) {
    const age = Number(today.slice(0, 4)) - year;
    stage = age < garde / 3 ? "jeune" : age < garde ? "maturité" : "évolué";
    // Les tanins se fondent, sans disparaître : un rouge garde au moins des tanins souples.
    const floor = Math.min(p.t, 1);
    if (age >= garde / 2) p.t = Math.max(floor, p.t - 1);
    if (stage === "évolué") {
      p.t = Math.max(floor, p.t - 1);
      if (p.g?.[1] > 5 && p.evo.length) p.ar = [...p.ar.filter((x) => x !== "fruite"), ...p.evo];
    }
  }
  return { ...p, ar: new Set(p.ar), b: Boolean(p.b), red, white, stage, type, grapes, inferred, region, app };
}

const CORPS = ["", "léger", "moyen", "corsé"];
const TANINS = ["sans tanins", "tanins souples", "tanins moyens", "tanins fermes"];
const ACIDITE = ["", "acidité douce", "acidité fraîche", "acidité vive"];
const SUCRE = ["sec", "demi-sec", "moelleux", "liquoreux"];

/** Résumé lisible d'un profil. */
export function describe(p) {
  const parts = [CORPS[p.c]];
  if (p.t || p.type === "Rouge") parts.push(TANINS[p.t]);
  parts.push(ACIDITE[p.a], SUCRE[p.s]);
  if (p.b) parts.push("bulles");
  const ar = [...p.ar].map((x) => AROMES[x]).filter(Boolean);
  if (ar.length) parts.push(ar.join(", "));
  if (p.stage === "évolué") parts.push("vin évolué");
  return parts.join(" · ");
}

// --- Règles d'accord ---------------------------------------------------------------------------------

const MIN_SCORE = 8;

/** Note d'un accord (null = à éviter) et raisons, la plus forte d'abord. */
export function score(p, plat) {
  const d = PROFILS[plat];
  const m = d.m;
  const why = [];
  let s = 10;
  const add = (n, text) => { s += n; if (n > 0 && text) why.push([n, text]); };
  const sweet = p.s >= 2;
  const dessert = d.family === "dessert";
  const red = p.red;

  // 4. Le vin doit être plus sucré que le dessert ; chocolat : vin doux aux notes de cacao seulement.
  if (dessert) {
    const need = m.has("d3") ? 3 : m.has("d2") ? 2 : 1;
    if (p.s < need) return null;
    if (m.has("chocolat")) {
      if (!p.ar.has("cacao") && !(red && sweet)) return null;
      add(3, "vin doux aux notes de cacao, pour le chocolat");
    } else if (red && !d.ar.includes("fruite")) return null;  // rouge doux : chocolat ou fruits rouges seulement
    else add(2, red ? "rouge doux et fruité pour les fruits rouges" : "plus sucré que le dessert");
  } else if (sweet) {
    // Un vin doux avec un plat salé : seulement quand le sucre répond à quelque chose.
    if (m.has("bleu")) add(6, "le sucre répond au sel du bleu");
    else if (red) return null;
    else if (m.has("riche")) add(6, "le sucre répond au fondant du foie gras");
    else if (m.has("lave")) add(3, "un vin doux tient tête au fromage puissant");
    else if (m.has("piquant") && p.s === 2) add(1, "le sucre calme le piquant");
    else if (m.has("sucresale") && p.s === 2) add(1, "sucre contre sucré-salé");
    else return null;
  } else if (p.s === 1) {
    if (m.has("piquant")) add(2, "un peu de sucre calme le piquant");
    else if (m.has("sucresale")) add(2, "un vin tendre pour le sucré-salé");
    else if (m.has("lave")) add(3, "blanc tendre et aromatique face au fromage puissant");
    else if (m.has("riche")) add(3, "vin tendre et gras pour le foie gras");
    else s -= 1;
  }

  // 1. L'intensité du plat va avec le corps du vin (vins doux jugés au sucre ; les bulles allègent).
  if (!sweet && !dessert) {
    const gap = Math.abs(p.c - d.i);
    if (gap >= 2) return null;
    s -= (p.b ? 1 : 1.5) * gap;
  }

  // 2. Tanins : l'iodé et l'œuf les rendent métalliques ; il leur faut protéines et gras.
  if (m.has("iode") && (red || p.t >= 2)) return null;
  if (red) {
    if (m.has("oeuf") && p.t >= 2) return null;
    if (m.has("oeuf") && !m.has("vinrouge")) s -= 2;
    if (d.family === "poisson") {
      if (!m.has("chair") || p.t >= 2 || p.c >= 3) return null;
      add(1, "rouge léger peu tannique : passe avec ce poisson charnu");
    }
    if (m.has("amer") || m.has("riche")) return null;
    if (d.family === "viande rouge" && p.c >= 2 && d.g >= 1) {
      add(2, p.t >= 2 ? "les tanins s'appuient sur la viande" : "un rouge charpenté pour la viande");
    }
    if (m.has("lave")) s -= 3;
    if (m.has("dur") && p.t >= 1) add(1, "un fromage affiné supporte les tanins");
    if (m.has("lait")) s -= p.t >= 2 ? 3 : 1;
    if (m.has("bleu")) s -= 3;
    if (m.has("chevre")) s -= 2;
    if (m.has("piquant") && p.t >= 2) s -= 4;
    if (m.has("sucresale") && p.t >= 3) s -= 2;
    if (m.has("creme")) s -= 1.5;
    if (p.t <= 1 && p.c <= 2 && !m.has("creme") && (d.family === "viande blanche" || (d.family === "entrée" && m.has("sale")))) {
      add(1, d.family === "entrée" ? "rouge souple pour la charcuterie" : "rouge souple pour la volaille et le porc");
    }
  } else if (d.family === "viande rouge" && !m.has("vinjaune")) {
    if (d.i === 3 && !sweet) return null;
    s -= 3;
  }

  if (!sweet) {
    // 3. Acidité : au moins celle du plat ; elle allège la crème et la friture.
    if (m.has("acide2") && p.a < 3) return null;
    if (m.has("acide") && p.a < 2) s -= 3;
    if (m.has("acide") && !m.has("chevre") && !m.has("iode") && p.a === 3) add(1.5, "l'acidité du vin répond à celle du plat");
    if (!red && !p.white && !p.b && p.type !== "Orange" && d.family === "entrée" && m.has("sale")) add(1.5, "un rosé pour la charcuterie et l'apéritif");
    if ((m.has("creme") || m.has("friture")) && !red) {
      if (p.a === 3) add(1.5, `l'acidité allège ${m.has("creme") ? "la crème" : "la friture"}`);
      else if (p.a === 1) s -= 1.5;
    }
    if (m.has("creme") && p.white && !p.b && (p.c === 3 || p.ar.has("beurre") || p.ar.has("boise"))) add(2, "un blanc ample pour la sauce à la crème");
    if (m.has("iode") && !red && p.a === 3) add(1.5, "un vin vif pour l'iodé");
    if (m.has("chevre") && p.a === 3 && !red) add(2.5, "l'acidité répond au chèvre");
    if (m.has("bleu")) s -= 2;
    if (m.has("riche") && p.s === 0 && !p.b) s -= 2;

    // 6. Piquant : ni tanins ni alcool ; un vin aromatique aide, un vin sec et neutre souffre.
    const aromatic = p.white && (p.ar.has("epice") || p.ar.has("floral") || p.ar.has("exotique"));
    if (m.has("piquant")) {
      if (p.c === 3) s -= 2;
      if (aromatic) add(2, "un vin aromatique face aux épices");
      else if (p.s === 0) s -= 1.5;
    }
    if (m.has("sucresale") && p.s === 0) s -= 1;
    // Plat amer ou végétal (asperges…) : blanc sec aromatique, sans bois.
    if (m.has("amer")) {
      if (p.ar.has("boise") || !p.white) s -= 2;
      if (p.ar.has("vegetal") || p.ar.has("floral")) add(2, "un blanc aromatique pour un légume difficile");
    }
    // 7. Une sauce au vin appelle un vin du même style.
    if (m.has("vinrouge")) {
      if (!red) return null;
      add(0.5, "un rouge, comme dans la sauce");
    }
    if (m.has("vinblanc")) {
      if (p.white && !p.b) add(1, "un blanc, comme dans la sauce");
      else if (p.t >= 2) s -= 2;
    }
    if (m.has("vinjaune")) {
      if (p.ar.has("oxydatif")) add(5, "vin oxydatif, comme la sauce au vin jaune");
      else if (red) return null;
    }
  }
  // Bulles : rafraîchissent le salé, la friture, l'iodé et le gras du foie gras.
  if (p.b) {
    if (m.has("riche")) add(3, "les bulles allègent le gras");
    else if (m.has("friture") || m.has("sale") || m.has("iode")) add(1.5, "les bulles rafraîchissent");
  }

  // 8. Arômes qui se répondent.
  const shared = d.ar.filter((x) => p.ar.has(x));
  if (shared.length) add(Math.min(3, 1.5 * shared.length), `arômes qui se répondent : ${shared.map((x) => AROMES[x]).join(", ")}`);

  // 9. Plat de la même région : petit bonus, qui départage seulement.
  if (TERROIRS[p.region.key]?.includes(plat)) add(1, "");

  why.sort((x, y) => y[0] - x[0]);
  return { score: s, why: why.map(([, text]) => text) };
}

const label = (p) => {
  const where = p.app ? p.app.label : p.region.key !== "autre" ? p.region.label : "";
  if (p.grapes.length && !p.inferred) return p.grapes.join(", ") + (where ? ` (${where})` : "");
  if (p.type === "Rouge" || p.type === "Blanc") return [where, p.type.toLowerCase()].filter(Boolean).join(", ");
  return [p.type, where].filter(Boolean).join(", ");
};

// Variété : au plus trois plats par famille de plats principaux, deux pour les autres, tant que possible.
const MAIN = new Set(["poisson", "viande blanche", "viande rouge"]);

/** Plats pour un vin : les meilleurs accords, variés. */
export function pairingsFor(wine, count = 6, today = undefined) {
  const p = profileOf(wine, today);
  // Seulement les plats qui ont une vraie raison d'aller avec ce vin (pas juste « rien ne cloche »).
  const ranked = Object.keys(PROFILS).map((plat) => ({ plat, r: score(p, plat) }))
    .filter((x) => x.r && x.r.score >= MIN_SCORE && x.r.why.length).sort((x, y) => y.r.score - x.r.score);
  const picked = [];
  const perFamily = new Map();
  for (const pass of [0, 1]) {
    for (const { plat } of ranked) {
      if (picked.length === count) break;
      const f = PLATS[plat];
      const cap = pass ? Infinity : MAIN.has(f) ? 3 : 2;
      if (picked.includes(plat) || (perFamily.get(f) || 0) >= cap) continue;
      picked.push(plat);
      perFamily.set(f, (perFamily.get(f) || 0) + 1);
    }
  }
  const why = Object.fromEntries(ranked.filter((x) => picked.includes(x.plat)).map((x) => [x.plat, x.r.why[0]]));
  return { plats: picked, why, reason: label(p), description: describe(p) };
}

const goutOf = (s) => (s === 0 ? "sec" : s === 1 ? "demi-sec" : "doux");

/**
 * Vins de la cave (en stock) pour un plat, meilleur accord d'abord. Avec un goût choisi, les vins de ce goût
 * passent tous devant (liked) ; les autres suivent, pour quand aucun vin du goût ne va avec le plat.
 */
export function winesFor(plat, wines, gout = null, today = undefined) {
  const found = [];
  for (const wine of wines) {
    if (!wine.bottles) continue;
    const p = profileOf(wine, today);
    const r = score(p, plat);
    if (!r || r.score < MIN_SCORE) continue;
    const ready = wine.alert && wine.alert.status !== "ok" ? 1 : 0;
    found.push({ wine, why: r.why[0] || "corps et intensité équilibrés", score: r.score, liked: goutOf(p.s) === gout, ready });
  }
  return found.sort((a, b) => b.liked - a.liked || b.score - a.score || b.ready - a.ready || a.wine.name.localeCompare(b.wine.name, "fr"));
}
