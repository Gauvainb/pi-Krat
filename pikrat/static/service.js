// Opérations sur la cave, portées de pikrat/service.py : chaque écriture relit la feuille juste
// avant, une écriture à la fois. Fonctionne sur toute « feuille » qui offre ces méthodes asynchrones :
//   tabs() -> [titres]          values(titre) -> [[cellules]]
//   addTab(titre)               writeHeader(titre, [textes])
//   writeCells(titre, [[ligne, colonne, valeur]])   appendRow(titre, [valeurs])   deleteRow(titre, ligne)
//   importRows(titre, [[ligne, colonne, valeur]], [lignes])   replaceAll(titre, [lignes], hauteur, largeur)
//     (import : une seule écriture, comme pikrat/sheets.py)
import * as cellar from "./cellar.js";

const MAX_MOVEMENTS = 500;

/** Demande refusée sans rien écrire. `code` est le statut HTTP équivalent côté serveur. */
export class Refused extends Error {
  constructor(message, code = 409) {
    super(message);
    this.name = "Refused";
    this.code = code;
  }
}

/** Le fichier contient des données mais pas d'onglet « Cave » : on n'y touche pas. */
export class MissingTab extends Error {
  constructor(message) {
    super(message);
    this.name = "MissingTab";
  }
}

/** La feuille ne répond pas (réseau, droits, stockage illisible). */
export class SheetUnavailable extends Error {
  constructor(message) {
    super(message);
    this.name = "SheetUnavailable";
  }
}

const randomHex = (bytes) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)),
  (b) => b.toString(16).padStart(2, "0")).join("");

export class CellarService {
  /** `today` : fonction sans argument -> date du jour « AAAA-MM-JJ ». */
  constructor(sheet, today) {
    this.sheet = sheet;
    this.today = today;
    this.movements = new Map(); // id -> [wineId, delta] ; en mémoire, perdu au rechargement
    this.queue = Promise.resolve();
  }

  // Une opération à la fois (équivalent du verrou côté serveur) : sans lui, deux « + » rapides
  // liraient le même stock.
  locked(action) {
    const run = this.queue.then(action, action);
    this.queue = run.catch(() => {});
    return run;
  }

  async read() {
    const tabs = await this.sheet.tabs();
    let values = tabs.includes(cellar.TAB) ? await this.sheet.values(cellar.TAB) : [];
    if (!values.length) {
      const others = await Promise.all(tabs.map((t) => this.sheet.values(t)));
      if (others.every((v) => !v.length)) {
        // Seul cas d'initialisation : aucun onglet du fichier ne contient quoi que ce soit.
        if (!tabs.includes(cellar.TAB)) await this.sheet.addTab(cellar.TAB);
        await this.sheet.writeHeader(cellar.TAB, Object.values(cellar.COLUMNS));
        values = await this.sheet.values(cellar.TAB);
      } else if (!tabs.includes(cellar.TAB)) {
        throw new MissingTab(`onglet « ${cellar.TAB} » absent`);
      }
    }
    return cellar.parseSheet(values, this.today());
  }

  load() {
    return this.locked(() => this.read());
  }

  static find(sheet, wineId) {
    const row = sheet.rows.find((r) => cellar.idOf(r.wine) === wineId);
    if (row) return row;
    if (sheet.problems.some((p) => p.wineId === wineId)) {
      throw new Refused("Ce vin est sur une ligne à vérifier : rien n'a été modifié.");
    }
    throw new Refused("Ce vin n'est plus dans la cave (modifié ailleurs ?). Liste actualisée.", 404);
  }

  remember(wineId, delta) {
    const movement = randomHex(8);
    this.movements.set(movement, [wineId, delta]);
    while (this.movements.size > MAX_MOVEMENTS) this.movements.delete(this.movements.keys().next().value);
    return movement;
  }

  async shift(sheet, wineId, delta) {
    const row = CellarService.find(sheet, wineId);
    const total = row.wine.bottles + delta;
    if (total < 0) throw new Refused(`Stock insuffisant : il reste ${row.wine.bottles} bouteille(s).`);
    if (total > cellar.MAX_BOTTLES) throw new Refused(`Maximum ${cellar.MAX_BOTTLES} bouteilles par ligne.`);
    await this.sheet.writeCells(cellar.TAB, [[row.number, sheet.columns.bottles, total]]);
    return { wine: row.wine, total };
  }

  /** Ajoute ou retire des bouteilles par rapport au stock lu à l'instant. */
  move(wineId, delta) {
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > cellar.MAX_BOTTLES) {
      return Promise.reject(new Refused("Mouvement invalide.", 400));
    }
    return this.locked(async () => {
      const { wine, total } = await this.shift(await this.read(), wineId, delta);
      return { id: this.remember(wineId, delta), delta, name: wine.name, total };
    });
  }

  /** Applique l'inverse d'un mouvement fait par l'appli ; les autres changements restent. */
  undo(movementId) {
    return this.locked(async () => {
      if (!this.movements.has(movementId)) throw new Refused("Mouvement déjà annulé ou expiré.", 404);
      const [wineId, delta] = this.movements.get(movementId);
      const { wine, total } = await this.shift(await this.read(), wineId, -delta);
      this.movements.delete(movementId);
      return { delta: -delta, name: wine.name, total };
    });
  }

  validated(fields) {
    const { wine, errors } = cellar.parseFields(fields, this.today());
    if (errors.length) throw new Refused(errors.join(" ; "), 400);
    return wine;
  }

  /** Nouveau vin, ou ajout de bouteilles à la ligne qui a la même identité. */
  async add(fields) {
    const wine = this.validated(fields);
    const id = cellar.idOf(wine);
    return this.locked(async () => {
      const sheet = await this.read();
      if (sheet.problems.some((p) => p.wineId === id)) {
        throw new Refused("Ce vin figure sur une ligne à vérifier : corrigez-la d'abord.");
      }
      const existing = sheet.rows.find((r) => cellar.idOf(r.wine) === id);
      let total;
      let created;
      if (existing) {
        total = existing.wine.bottles;
        if (wine.bottles) ({ total } = await this.shift(sheet, id, wine.bottles));
        created = false;
      } else {
        const line = new Array(sheet.width).fill("");
        for (const [field, column] of Object.entries(sheet.columns)) line[column] = wine[field] ?? "";
        await this.sheet.appendRow(cellar.TAB, line);
        total = wine.bottles;
        created = true;
      }
      const movement = wine.bottles ? this.remember(id, wine.bottles) : null;
      return { id: movement, delta: wine.bottles, name: wine.name, total, created };
    });
  }

  /**
   * Modifie une fiche. `seen` = valeurs affichées à l'ouverture du formulaire.
   * Seules les cellules réellement changées sont écrites ; refus si la ligne a changé depuis.
   */
  async edit(wineId, seen, fields) {
    const wine = this.validated(fields);
    const before = this.validated(seen);
    return this.locked(async () => {
      const sheet = await this.read();
      const row = CellarService.find(sheet, wineId);
      if (!cellar.sameWine(row.wine, before)) throw new Refused("Cette fiche a changé entre-temps : rouvrez-la.");
      const newId = cellar.idOf(wine);
      if (newId !== wineId && (sheet.rows.some((r) => cellar.idOf(r.wine) === newId)
        || sheet.problems.some((p) => p.wineId === newId))) {
        throw new Refused("Un autre vin a déjà ce Nom, ce Type, cette Région et cette Année.");
      }
      const cells = [];
      for (const [field, column] of Object.entries(sheet.columns)) {
        if (wine[field] !== row.wine[field]) cells.push([row.number, column, wine[field] ?? ""]);
      }
      if (cells.length) await this.sheet.writeCells(cellar.TAB, cells);
      return { name: wine.name, changed: cells.length };
    });
  }

  /**
   * Importe des vins déjà validés (cellar.readImport), en une seule écriture.
   * « merge » : ajoute les bouteilles aux vins de même identité, crée les autres.
   * « replace » : la cave ne contient plus que ces vins (les colonnes en plus de la feuille sont gardées).
   */
  importWines(wines, mode) {
    if (mode !== "merge" && mode !== "replace") return Promise.reject(new Refused("Mode d'import inconnu.", 400));
    return this.locked(async () => {
      const sheet = await this.read();
      const values = await this.sheet.values(cellar.TAB);
      const lineOf = (wine) => {
        const line = new Array(sheet.width).fill("");
        for (const [field, column] of Object.entries(sheet.columns)) line[column] = wine[field] ?? "";
        return line;
      };
      let added = 0;
      let updated = 0;
      if (mode === "replace") {
        const width = Math.max(sheet.width, ...values.map((line) => line.length));
        await this.sheet.replaceAll(cellar.TAB, [values[0], ...wines.map(lineOf)], values.length, width);
        added = wines.length;
      } else {
        // Seules les cellules « Bouteilles » des vins existants et les nouvelles lignes sont écrites :
        // les autres lignes (lignes à vérifier, formules, colonnes perso) ne sont pas réécrites.
        const blocked = wines.find((w) => sheet.problems.some((p) => p.wineId === cellar.idOf(w)));
        if (blocked) throw new Refused(`« ${blocked.name} » figure sur une ligne à vérifier : corrigez-la d'abord.`);
        const rows = new Map(sheet.rows.map((r) => [cellar.idOf(r.wine), r]));
        const cells = [];
        const fresh = [];
        for (const wine of wines) {
          const row = rows.get(cellar.idOf(wine));
          if (row) {
            const total = row.wine.bottles + wine.bottles;
            if (total > cellar.MAX_BOTTLES) throw new Refused(`« ${wine.name} » dépasserait ${cellar.MAX_BOTTLES} bouteilles.`);
            cells.push([row.number, sheet.columns.bottles, total]);
          } else {
            fresh.push(lineOf(wine));
          }
        }
        await this.sheet.importRows(cellar.TAB, cells, fresh);
        [added, updated] = [fresh.length, cells.length];
      }
      this.movements.clear(); // les « Annuler » en attente ne correspondent plus à rien
      return { added, updated, bottles: wines.reduce((sum, w) => sum + w.bottles, 0) };
    });
  }

  /** Supprime la ligne entière, quel que soit le stock. Refus si la fiche a changé depuis. */
  async delete(wineId, seen) {
    const before = this.validated(seen);
    return this.locked(async () => {
      const sheet = await this.read();
      const row = CellarService.find(sheet, wineId);
      if (!cellar.sameWine(row.wine, before)) throw new Refused("Cette fiche a changé entre-temps : rouvrez-la.");
      await this.sheet.deleteRow(cellar.TAB, row.number);
      return { name: row.wine.name };
    });
  }
}

/** Instantané pour l'interface : même forme que GET /api/wines du serveur. */
export function snapshot(sheet, today, sheetName, sheetUrl = null) {
  return {
    sheet_name: sheetName,
    sheet_url: sheetUrl,
    today,
    types: [...cellar.TYPES],
    wines: sheet.rows.map(({ number, wine }) => {
      const garde = cellar.gardeOf(wine, today);
      return {
        id: cellar.idOf(wine), row: number, ...wine,
        alert: garde && { status: garde.status, end_year: garde.endYear },
      };
    }),
    problems: sheet.problems.map((p) => ({ row: p.number, reasons: [...p.reasons], raw: [...p.raw] })),
  };
}

/**
 * Traduit les erreurs comme le fait le serveur (statut + corps JSON), pour que l'interface les
 * traite de la même façon quelle que soit la source de la cave.
 */
export function asHttpError(error, sheetName) {
  let status;
  let payload;
  if (error instanceof Refused) {
    [status, payload] = [error.code, { state: "refused", error: error.message }];
  } else if (error instanceof cellar.HeaderError || error instanceof MissingTab) {
    [status, payload] = [409, { state: "bad_headers", sheet_name: sheetName, error: error.message }];
  } else if (error instanceof SheetUnavailable) {
    [status, payload] = [503, { state: "unreachable", sheet_name: sheetName, error: "cave inaccessible", detail: error.message }];
  } else {
    console.error(error);
    [status, payload] = [500, { state: "unreachable", sheet_name: sheetName, error: "erreur interne",
      detail: String((error && error.message) || error).slice(0, 200) }];
  }
  const result = new Error(payload.error);
  result.status = status;
  result.payload = payload;
  return result;
}
