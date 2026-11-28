// Source « Sur ce téléphone » : la cave est une feuille en mémoire, enregistrée en entier à chaque
// écriture dans un stockage clé -> texte (localStorage dans le navigateur, fichier dans l'APK).
import { ImportError, exportCave, readImport } from "./cellar.js";
import { CellarService, Refused, SheetUnavailable, asHttpError, snapshot } from "./service.js";

export const FORMAT = "pikrat-local";
export const VERSION = 1;
const KEY = "pikrat-cave";

/** Feuille locale : mêmes méthodes que la feuille Google, voir service.js. */
export class LocalSheet {
  constructor(storage) {
    this.storage = storage;
    this.data = null; // { titre: [[cellules]] } ; lu au premier accès
  }

  async load() {
    if (this.data) return this.data;
    const text = await this.storage.read(KEY);
    if (text === null || text === undefined) return (this.data = {});
    try {
      const saved = JSON.parse(text);
      if (saved.format !== FORMAT || saved.version !== VERSION || typeof saved.tabs !== "object") throw new Error();
      return (this.data = saved.tabs);
    } catch {
      // Jamais écrasé : l'utilisateur garde une chance de récupérer ses données.
      throw new SheetUnavailable("cave enregistrée illisible");
    }
  }

  // Le stockage remplace la valeur d'un seul coup : une coupure laisse l'ancienne ou la nouvelle cave.
  async save() {
    await this.storage.write(KEY, JSON.stringify({ format: FORMAT, version: VERSION, tabs: this.data }));
  }

  async change(update) {
    const before = JSON.stringify(await this.load());
    try {
      update(this.data);
      await this.save();
    } catch (error) {
      this.data = JSON.parse(before); // rien d'enregistré : on revient à l'état précédent
      throw error;
    }
  }

  async tabs() {
    return Object.keys(await this.load());
  }

  async values(tab) {
    const data = await this.load();
    if (!(tab in data)) throw new SheetUnavailable("onglet inconnu");
    return structuredClone(data[tab]);
  }

  addTab(tab) {
    return this.change((data) => { data[tab] = []; });
  }

  writeHeader(tab, titles) {
    return this.change((data) => { data[tab].splice(0, 1, [...titles]); });
  }

  writeCells(tab, cells) {
    return this.change((data) => {
      for (const [row, column, value] of cells) {
        const line = data[tab][row - 1];
        while (line.length <= column) line.push("");
        line[column] = value;
      }
    });
  }

  appendRow(tab, values) {
    return this.change((data) => {
      const rows = data[tab];
      while (rows.length && rows[rows.length - 1].every((v) => v === "" || v === null)) rows.pop();
      rows.push([...values]);
    });
  }

  deleteRow(tab, row) {
    return this.change((data) => { data[tab].splice(row - 1, 1); });
  }

  importRows(tab, cells, rows) {
    return this.change((data) => {
      for (const [row, column, value] of cells) {
        const line = data[tab][row - 1];
        while (line.length <= column) line.push("");
        line[column] = value;
      }
      data[tab].push(...structuredClone(rows));
    });
  }

  replaceAll(tab, values) {
    return this.change((data) => { data[tab] = structuredClone(values); });
  }
}

/**
 * Stockage dans un fichier de l'appli (APK), via le plugin Filesystem de Capacitor.
 * Écriture : copie complète « .tmp », puis elle remplace l'ancienne. Une coupure entre les deux laisse
 * la copie complète, relue au démarrage suivant. Un fichier présent mais illisible remonte une erreur :
 * il n'est jamais pris pour une cave vide (ce qui l'écraserait).
 */
export function fileStorage(fs, timeout = 8000) {
  const where = { directory: "DATA" };
  // Un appel au téléphone qui ne répond jamais devient une erreur explicite (affichée à l'écran).
  const call = (label, promise) => Promise.race([promise, new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error(`le téléphone ne répond pas (${label})`)), timeout);
  })]);
  const names = async () => (await call("liste des fichiers", fs.readdir({ path: "", ...where })))
    .files.map((f) => (typeof f === "string" ? f : f.name));
  const readFile = async (path) => (await call("lecture", fs.readFile({ path, ...where, encoding: "utf8" }))).data;
  return {
    async read(key) {
      const present = await names();
      for (const path of [`${key}.json`, `${key}.json.tmp`]) {
        if (present.includes(path)) return readFile(path);
      }
      return null;
    },
    async write(key, text) {
      const path = `${key}.json`;
      await call("écriture", fs.writeFile({ path: `${path}.tmp`, data: text, ...where, encoding: "utf8" }));
      if ((await names()).includes(path)) await call("suppression", fs.deleteFile({ path, ...where }));
      await call("remplacement", fs.rename({ from: `${path}.tmp`, to: path, ...where, toDirectory: "DATA" }));
    },
  };
}

/** Stockage du navigateur (aperçu et tests manuels). */
export const browserStorage = {
  read: async (key) => localStorage.getItem(key),
  write: async (key, text) => localStorage.setItem(key, text),
};

const isoToday = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** Source « Sur ce téléphone ». Mêmes fonctions et mêmes réponses que store-server.js. */
export function localStore({ storage = browserStorage, today = isoToday, name = "Ma cave" } = {}) {
  return cellarStore(new LocalSheet(storage), { today, name, kind: "local" });
}

/** Source « Google Sheets » de l'APK : la feuille de l'utilisateur, avec sa clé (voir google.js). */
export function sheetsStore(sheet, { today = isoToday, url = null } = {}) {
  return cellarStore(sheet, { today, name: "Google Sheets", kind: "sheets", url });
}

/** La cave sur n'importe quelle feuille (locale ou Google) : mêmes règles, mêmes réponses. */
export function cellarStore(sheet, { today = isoToday, name, kind, url = null }) {
  const service = new CellarService(sheet, today);
  const call = async (action) => {
    try {
      return { result: await action() };
    } catch (error) {
      throw asHttpError(error, name);
    }
  };
  return {
    kind,
    service,
    async load() {
      try {
        return snapshot(await service.load(), today(), name, url);
      } catch (error) {
        throw asHttpError(error, name);
      }
    },
    add: (fields) => call(() => service.add(fields)),
    move: (id, delta) => call(() => service.move(id, delta)),
    edit: (id, seen, fields) => call(() => service.edit(id, seen, fields)),
    remove: (id, seen) => call(() => service.delete(id, seen)),
    undo: (movement) => call(() => service.undo(movement)),
    async exportCave() {
      return exportCave(await this.load());
    },
    /** `data` : contenu JSON du fichier. Validé en entier avant toute écriture. */
    importCave: (data, mode) => call(() => {
      let wines;
      try {
        wines = readImport(data, today());
      } catch (error) {
        throw error instanceof ImportError ? new Refused(error.message, 400) : error;
      }
      return service.importWines(wines, mode);
    }),
  };
}
