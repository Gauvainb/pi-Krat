// Règles métier pures, portées de pikrat/cellar.py (mêmes règles, mêmes messages).
// Aucune entrée/sortie. Une feuille = liste de lignes de cellules, la ligne 1 portant les en-têtes.
// Les dates sont des textes ISO « AAAA-MM-JJ » : la comparaison de textes suit l'ordre des dates.

export const TAB = "Cave";
// champ interne -> en-tête de la feuille (ordre utilisé pour initialiser un fichier vide)
export const COLUMNS = {
  name: "Nom",
  type: "Type",
  region: "Région",
  year: "Année",
  bottles: "Bouteilles",
  grape: "Cépage",
  garde: "Garde (ans)",
};
export const FIELDS = Object.keys(COLUMNS);
export const TYPES = [
  "Blanc", "Rouge", "Rosé", "Champagne", "Champagne rosé", "Effervescent",
  "Effervescent rosé", "Moelleux / liquoreux", "Orange", "Fortifié", "Autre",
];
export const NM = "NM";
export const MIN_YEAR = 1900;
export const MAX_BOTTLES = 9999;
export const MAX_GARDE = 100;
export const MAX_TEXT = 200;

const words = (text) => text.split(/\s+/).filter(Boolean).join(" ");

/** Forme de comparaison : sans casse, sans accents, espaces réduits. */
export function fold(value) {
  // ß -> ss : équivalent du casefold() de Python sur le texte français et allemand.
  return words(String(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss"));
}

const TYPES_BY_FOLD = new Map(TYPES.map((t) => [fold(t), t]));

/** Identité = Nom + Type + Région + Année. Clé lisible, stable, sans collision. */
export function wineId(name, type, region, year) {
  return [name, type, region, year].map(fold).join("\u001f");
}

export const idOf = (wine) => wineId(wine.name, wine.type, wine.region, wine.year);

/** Deux fiches identiques champ par champ (équivalent de l'égalité des dataclasses). */
export const sameWine = (a, b) => FIELDS.every((f) => a[f] === b[f]);

function blank(value) {
  if (value === null || value === undefined) return true;
  return typeof value === "string" && value.trim() === "";
}

/** Entier écrit comme nombre ou comme texte de chiffres ; null sinon. */
function integer(value) {
  if (typeof value === "number") return Number.isInteger(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  return /^[0-9]{1,9}$/.test(text) ? Number(text) : null;
}

/** Valide les 7 champs (feuille ou formulaire). Retourne { wine | null, errors }. */
export function parseFields(raw, today) {
  const errors = [];
  const thisYear = Number(today.slice(0, 4));

  const text = (field, required) => {
    const value = raw[field];
    if (blank(value)) {
      if (required) errors.push(`« ${COLUMNS[field]} » est vide`);
      return "";
    }
    if (typeof value === "object" || typeof value === "boolean") {
      errors.push(`« ${COLUMNS[field]} » n'est pas un texte`);
      return "";
    }
    const result = words(String(value));
    if (result.startsWith("=")) errors.push(`« ${COLUMNS[field]} » contient une formule`);
    if ([...result].length > MAX_TEXT) errors.push(`« ${COLUMNS[field]} » dépasse ${MAX_TEXT} caractères`);
    return result;
  };

  const name = text("name", true);
  const region = text("region", true);
  const grape = text("grape", false);

  const type = TYPES_BY_FOLD.get(fold(raw.type || "")) ?? null;
  if (type === null) errors.push("« Type » vide ou hors de la liste");

  let year;
  if (!blank(raw.year) && fold(raw.year) === fold(NM)) {
    year = NM;
  } else {
    year = blank(raw.year) ? null : integer(raw.year);
    if (year === null || year < MIN_YEAR || year > thisYear) {
      errors.push(`« Année » doit être un millésime de ${MIN_YEAR} à ${thisYear}, ou NM`);
    }
  }

  const bottles = blank(raw.bottles) ? null : integer(raw.bottles);
  if (bottles === null || bottles < 0 || bottles > MAX_BOTTLES) {
    errors.push(`« Bouteilles » doit être un entier de 0 à ${MAX_BOTTLES}`);
  }

  let garde = null;
  if (!blank(raw.garde)) {
    garde = integer(raw.garde);
    if (garde === null || garde < 1 || garde > MAX_GARDE) {
      errors.push(`« Garde (ans) » doit être vide ou un entier de 1 à ${MAX_GARDE}`);
    }
  }

  if (errors.length) return { wine: null, errors };
  return { wine: { name, type, region, year, bottles, grape, garde }, errors };
}

/** En-têtes manquants ou en double : aucune écriture possible. */
export class HeaderError extends Error {
  constructor(missing, duplicated) {
    const parts = [];
    if (missing.length) parts.push("en-tête(s) manquant(s) : " + missing.join(", "));
    if (duplicated.length) parts.push("en-tête(s) en double : " + duplicated.join(", "));
    super(parts.join(" ; "));
    this.name = "HeaderError";
    this.missing = missing;
    this.duplicated = duplicated;
  }
}

export function headerColumns(header) {
  const found = new Map();
  header.forEach((cell, index) => {
    const key = fold(cell);
    if (!found.has(key)) found.set(key, []);
    found.get(key).push(index);
  });
  const titles = Object.values(COLUMNS);
  const missing = titles.filter((t) => !found.has(fold(t)));
  const duplicated = titles.filter((t) => (found.get(fold(t)) || []).length > 1);
  if (missing.length || duplicated.length) throw new HeaderError(missing, duplicated);
  return Object.fromEntries(FIELDS.map((f) => [f, found.get(fold(COLUMNS[f]))[0]]));
}

/**
 * Lit la feuille : { columns, width, rows: [{ number, wine }], problems: [{ number, reasons, raw, wineId }] }.
 * `number` = numéro de ligne dans la feuille (1 = en-têtes).
 */
export function parseSheet(values, today) {
  const columns = headerColumns(values.length ? values[0] : []);
  const parsed = [];
  const problems = [];
  values.slice(1).forEach((cells, index) => {
    const number = index + 2;
    const raw = Object.fromEntries(FIELDS.map((f) => [f, columns[f] < cells.length ? cells[columns[f]] : ""]));
    if (FIELDS.every((f) => blank(raw[f]))) return;
    const { wine, errors } = parseFields(raw, today);
    const identity = wineId(raw.name, raw.type, raw.region, raw.year);
    const shown = FIELDS.map((f) => String(raw[f] ?? ""));
    if (wine) parsed.push({ row: { number, wine }, shown });
    else problems.push({ number, reasons: errors, raw: shown, wineId: identity });
  });

  // Un doublon est ambigu : aucune des lignes concernées n'est modifiable par l'appli.
  // Les lignes invalides comptent aussi : une ligne valide ne doit pas cacher son double.
  const numbers = new Map();
  const note = (id, number) => {
    if (!numbers.has(id)) numbers.set(id, []);
    numbers.get(id).push(number);
  };
  for (const { row } of parsed) note(idOf(row.wine), row.number);
  for (const problem of problems) note(problem.wineId, problem.number);
  const rows = [];
  for (const { row, shown } of parsed) {
    const id = idOf(row.wine);
    const same = numbers.get(id).filter((n) => n !== row.number);
    if (same.length) {
      const reason = "même vin (Nom, Type, Région, Année) que la ligne " + same.sort((a, b) => a - b).join(", ");
      problems.push({ number: row.number, reasons: [reason], raw: shown, wineId: id });
    } else {
      rows.push(row);
    }
  }
  problems.sort((a, b) => a.number - b.number);
  return { columns, width: values[0].length, rows, problems };
}

/**
 * Fin au 31/12 de (millésime + garde), alerte dès le 30/06 de cette année.
 * null : vin épuisé, non millésimé ou sans durée de garde.
 */
export function gardeOf(wine, today) {
  if (wine.bottles === 0 || wine.year === NM || wine.garde === null || wine.garde === undefined) return null;
  const end = wine.year + wine.garde;
  let status = "ok";
  if (today > `${end}-12-31`) status = "expired";
  else if (today >= `${end}-06-30`) status = "soon";
  return { status, endYear: end };
}
