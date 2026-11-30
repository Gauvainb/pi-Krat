// GAU-20 : lecture d'une étiquette à partir du texte reconnu par l'OCR (ML Kit, lignes avec leur position).
// Tout est déduit hors ligne : millésime, appellation (table aoc.json), région, type, cépages, domaine.
import { fold } from "./cellar.js";
import { WINE_REGIONS } from "./regions.js";

// Forme de comparaison : sans casse ni accents, ponctuation et tirets en espaces, « St » = « Saint ».
const norm = (text) => ` ${fold(String(text).replace(/[^\p{L}\p{N}]+/gu, " ")).replace(/\bst\b/g, "saint").replace(/\bste\b/g, "sainte")} `;

// Lignes sans intérêt pour le nom du domaine (mentions légales, contenance…).
const NOISE = /\b(mis en bouteille|mise en bouteille|contient|sulfites|vol|alc|cl|ml|produit de france|product of france|produce of france|appellation|controlee|protegee|grand vin|vin de france|www|tel|recoltant|eleve|elabore|negociant|sas|sarl|earl|gaec|scea|lot)\b/;
const ESTATE = /^\s*(domaine|chateau|clos|mas|maison|cave|caves|cellier|famille|vignobles?)\b/;

function lines(blocks) {
  return blocks.flatMap((b) => b.lines || [b]).map((l) => ({
    text: String(l.text || "").trim(),
    height: l.boundingBox ? l.boundingBox.bottom - l.boundingBox.top : 0,
  })).filter((l) => l.text);
}

/** Millésime : année plausible, la plus grande à l'écran ; « NM » est laissé à l'utilisateur. */
function vintage(all, now) {
  const found = [];
  for (const l of all) {
    if (/\b(depuis|since|fonde|founded|etabli|est)\b/.test(norm(l.text))) continue;  // « Maison fondée en 1858 »
    for (const m of l.text.matchAll(/(?<![\d,.])(19[5-9]\d|20\d\d)(?![\d,.%])/g)) {
      if (Number(m[1]) <= now) found.push({ year: m[1], height: l.height });
    }
  }
  found.sort((a, b) => b.height - a.height);
  return found.length ? found[0].year : "";
}

/** Appellation la plus précise présente dans le texte (« Chablis premier cru » plutôt que « Chablis »). */
function appellation(text, aoc) {
  let best = null;
  for (const a of aoc) {
    for (const variant of a.appellation.split(" ou ")) {
      const key = norm(variant);
      if (key.trim().length >= 3 && text.includes(key) && (!best || key.length > best.key.length)) best = { a, key };
    }
  }
  return best ? best.a : null;
}

function wineType(text, a) {
  const sparkling = /\b(brut|extra brut|demi sec|cremant|methode traditionnelle|mousseux)\b/.test(text);
  const rose = /\brose\b/.test(text);
  if (sparkling || (a && a.types.every((t) => /Champagne|Effervescent/.test(t)))) {
    const base = a && a.region === "champagne" ? "Champagne" : "Effervescent";
    return rose ? `${base} rosé` : base;
  }
  if (/\b(moelleux|liquoreux|vendanges tardives|selection de grains nobles)\b/.test(text)) return "Moelleux / liquoreux";
  for (const [word, type] of [["rose", "Rosé"], ["rouge", "Rouge"], ["blanc", "Blanc"]]) {
    if (new RegExp(`\\b${word}\\b`).test(text)) return type;
  }
  return a && a.types.length === 1 ? a.types[0] : "";
}

// Noms INAO -> noms de la liste de l'appli (sinon : première lettre en majuscule).
const GRAPE_ALIASES = { "cabernet-sauvignon": "Cabernet sauvignon", "cinsaut": "Cinsault", "cot": "Côt (Malbec)",
  "fer-servadou": "Fer servadou", "meunier": "Pinot meunier", "sciaccarello": "Sciaccarellu" };

function grapes(text, a, known) {
  const display = (name) => GRAPE_ALIASES[name] ?? known.find((g) => fold(g) === fold(name)) ?? name[0].toUpperCase() + name.slice(1);
  const pool = a ? a.cepages : Object.keys(GRAPE_ALIASES).concat(known.map((g) => g.toLowerCase()));
  const named = pool.filter((g) => text.includes(norm(g)));  // « Riesling » écrit sur l'étiquette
  if (named.length) return [...new Set(named.map(display))];
  return a && a.cepages.length === 1 ? [display(a.cepages[0])] : [];
}

function estate(all, a, year) {
  const skip = (l) => NOISE.test(norm(l.text)) || (a && norm(l.text).trim() === norm(a.appellation.split(" ou ")[0]).trim())
    || (year && l.text.replace(/\D/g, "") === year) || l.text.replace(/[^\p{L}]/gu, "").length < 3;
  const named = all.find((l) => ESTATE.test(norm(l.text)) && !skip(l));
  // Sans « Domaine… », la plus grande ligne, seulement si elle ressemble à un nom : une écriture
  // manuscrite mal lue donne des bouts de mot (« rançeis », « Blig ») qu'il vaut mieux ne pas proposer.
  const plausible = (l) => /^\p{Lu}/u.test(l.text) && l.text.replace(/[^\p{L}]/gu, "").length >= 6;
  const biggest = [...all].filter((l) => !skip(l) && plausible(l)).sort((x, y) => y.height - x.height)[0];
  const line = named || biggest;
  if (!line) return "";
  // Étiquettes souvent en capitales : « DOMAINE DU PÈRE » -> « Domaine du Père ».
  const text = line.text.replace(/\s+/g, " ");
  return text === text.toUpperCase()
    ? text.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, sep, c) => sep + c.toUpperCase())
      .replace(/\b(Du|De|Des|La|Le|Les|Et|En|Sur|Aux|D|L)\b/g, (w, _, i) => (i === 0 ? w : w.toLowerCase()))
    : text;
}

/**
 * Champs du formulaire déduits d'une étiquette. `blocks` : sortie de l'OCR ({lines: [{text, boundingBox}]}).
 * `aoc` : contenu de aoc.json ; `known` : cépages proposés par l'appli. Un champ non trouvé vaut "".
 */
export function readLabel(blocks, aoc, known = [], now = new Date().getFullYear()) {
  const all = lines(blocks);
  const text = norm(all.map((l) => l.text).join(" "));
  const a = appellation(text, aoc);
  const year = vintage(all, now);
  const region = a ? (WINE_REGIONS.find((r) => r.key === a.region) || { label: "" }).label : "";
  const domain = estate(all, a, year);
  const short = a ? a.appellation.split(" ou ")[0] : "";
  const name = !a || norm(domain).includes(norm(short)) ? domain || short : [domain, short].filter(Boolean).join(" ");
  return { name, year, region, type: wineType(text, a), grapes: grapes(text, a, known), appellation: a ? a.appellation : "" };
}
