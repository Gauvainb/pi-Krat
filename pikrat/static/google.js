// Source « Google Sheets » de l'APK, sans serveur : mêmes requêtes que pikrat/sheets.py, avec la clé
// du compte de service que l'utilisateur a créée lui-même (onboarding). La clé est signée sur le
// téléphone (WebCrypto, RS256) pour obtenir un jeton d'accès de 1 h ; elle ne quitte jamais l'appareil.
import { SheetUnavailable } from "./service.js";

const API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
// Toujours Google, jamais le « token_uri » de la clé : un QR ou un fichier piégé ne peut pas
// envoyer le jeton signé ailleurs.
export const TOKEN_URI = "https://oauth2.googleapis.com/token";
const SHEET_ID = /^[A-Za-z0-9_-]{20,100}$/;
const SHEET_URL = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})/;

// --- Onboarding : mêmes contrôles et mêmes messages que pikrat/setup.py ------------------------

/** Erreur à montrer telle quelle à l'utilisateur pendant l'onboarding. */
export class SetupError extends Error {
  constructor(message) {
    super(message);
    this.name = "SetupError";
  }
}

export function checkKey(key) {
  if (!(key && typeof key === "object" && key.type === "service_account" && typeof key.client_email === "string"
    && typeof key.private_key === "string" && key.private_key.includes("PRIVATE KEY"))) {
    throw new SetupError("Ce fichier n'est pas une clé JSON de compte de service Google.");
  }
}

/** Identifiant de la feuille depuis l'adresse copiée dans le navigateur (ou l'identifiant seul). */
export function sheetId(text) {
  const value = typeof text === "string" ? text.trim() : "";
  const match = value.match(SHEET_URL);
  if (match) return match[1];
  if (SHEET_ID.test(value)) return value;
  throw new SetupError("Adresse de feuille non reconnue : copiez l'adresse complète de la feuille "
    + "(elle contient /spreadsheets/d/…).");
}

/** Message pour une feuille injoignable pendant l'onboarding (numéros d'étape de l'assistant). */
export function explain(error) {
  const detail = error.detail || "";
  if (error.status === 403 && (detail.includes("SERVICE_DISABLED") || detail.includes("has not been used"))) {
    return "L'API Google Sheets n'est pas activée dans le projet de cette clé (étape 1).";
  }
  if (error.status === 403) return "La feuille n'est pas partagée en Éditeur avec l'adresse du compte de service (étape 3).";
  if (error.status === 404) return "Feuille introuvable : vérifiez son adresse (étape 4).";
  if (error.status === 400 || error.status === 401) return "Google refuse cette clé (supprimée ou désactivée ?) : créez-en une nouvelle (étape 1).";
  return "Google ne répond pas pour l'instant (réseau ?) : réessayez dans un moment.";
}

// --- Jeton d'accès à partir de la clé du compte de service -------------------------------------

const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const text64 = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));

async function signingKey(pem) {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

/** JWT signé (RS256) pour l'échange contre un jeton d'accès, comme le fait google-auth côté serveur. */
export async function assertion(key, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const unsigned = `${text64({ alg: "RS256", typ: "JWT" })}.${text64({
    iss: key.client_email, scope: SCOPE, aud: TOKEN_URI, iat, exp: iat + 3600,
  })}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await signingKey(key.private_key),
    new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64url(signature)}`;
}

// --- Feuille Google : même interface que FakeSheet / LocalSheet (voir service.js) --------------

const quoted = (tab) => `'${tab.replace(/'/g, "''")}'`;
const range = (tab, cells = "") => (cells ? `${quoted(tab)}!${cells}` : quoted(tab));

export function columnLetter(index) {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

// Le texte est toujours écrit tel quel (jamais interprété comme formule).
const cell = (value) => (value === null || value === undefined || value === ""
  ? {}
  : { userEnteredValue: Number.isInteger(value) ? { numberValue: value } : { stringValue: String(value) } });

export class GoogleSheet {
  /** `fetchImpl` : fetch (dans l'APK, il passe par le réseau natif d'Android, sans restriction CORS). */
  constructor(spreadsheetId, key, fetchImpl = (...args) => fetch(...args), timeout = 15000) {
    this.base = `${API}/${encodeURIComponent(spreadsheetId)}`;
    this.key = key;
    this.fetch = fetchImpl;
    this.timeout = timeout;
    this.token = null;  // { value, expires }
    this.ids = null;    // titre d'onglet -> sheetId
  }

  async request(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);
    let response;
    try {
      response = await this.fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      throw new SheetUnavailable(`${error.name || "Erreur"} pendant l'appel à Google`);
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 2000);
      const error = new SheetUnavailable(`réponse HTTP ${response.status} de Google`);
      error.status = response.status;
      error.detail = detail;
      throw error;
    }
    return response.json();
  }

  async accessToken() {
    if (this.token && Date.now() < this.token.expires) return this.token.value;
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: await assertion(this.key),
    });
    const data = await this.request(TOKEN_URI, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString(),
    });
    this.token = { value: data.access_token, expires: Date.now() + (Number(data.expires_in) - 60) * 1000 };
    return this.token.value;
  }

  async call(method, path, { params, json } = {}) {
    const url = new URL(this.base + path);
    for (const [name, value] of Object.entries(params || {})) url.searchParams.set(name, value);
    const headers = { Authorization: `Bearer ${await this.accessToken()}` };
    if (json !== undefined) headers["Content-Type"] = "application/json";
    return this.request(url.toString(), { method, headers, body: json === undefined ? undefined : JSON.stringify(json) });
  }

  async tabs() {
    const data = await this.call("GET", "", { params: { fields: "sheets.properties(sheetId,title)" } });
    this.ids = Object.fromEntries((data.sheets || []).map((s) => [s.properties.title, s.properties.sheetId]));
    return Object.keys(this.ids);
  }

  async sheetIdOf(tab) {
    if (!this.ids || !(tab in this.ids)) await this.tabs();
    return this.ids[tab];
  }

  async values(tab) {
    // FORMULA : une formule saisie dans une cellule reste visible comme telle (ligne « à vérifier »).
    const data = await this.call("GET", `/values/${encodeURIComponent(range(tab))}`, { params: { valueRenderOption: "FORMULA" } });
    return data.values || [];
  }

  async addTab(tab) {
    await this.call("POST", ":batchUpdate", { json: { requests: [{ addSheet: { properties: { title: tab } } }] } });
    this.ids = null;
  }

  async writeHeader(tab, titles) {
    const target = range(tab, `A1:${columnLetter(titles.length - 1)}1`);
    await this.call("PUT", `/values/${encodeURIComponent(target)}`, { params: { valueInputOption: "RAW" }, json: { values: [titles] } });
  }

  async writeCells(tab, cells) {
    const data = cells.map(([r, c, v]) => ({ range: range(tab, `${columnLetter(c)}${r}`), values: [[v]] }));
    await this.call("POST", "/values:batchUpdate", { json: { valueInputOption: "RAW", data } });
  }

  async appendRow(tab, values) {
    // appendCells écrit après la dernière ligne remplie : n'écrase rien.
    const request = { appendCells: { sheetId: await this.sheetIdOf(tab), fields: "userEnteredValue", rows: [{ values: values.map(cell) }] } };
    await this.call("POST", ":batchUpdate", { json: { requests: [request] } });
  }

  async deleteRow(tab, row) {
    const request = { deleteDimension: { range: { sheetId: await this.sheetIdOf(tab), dimension: "ROWS", startIndex: row - 1, endIndex: row } } };
    await this.call("POST", ":batchUpdate", { json: { requests: [request] } });
  }

  /** Import en fusion : cellules modifiées et lignes ajoutées en UNE requête (tout ou rien). */
  async importRows(tab, cells, rows) {
    const id = await this.sheetIdOf(tab);
    const requests = cells.map(([r, c, v]) => ({ updateCells: {
      start: { sheetId: id, rowIndex: r - 1, columnIndex: c }, fields: "userEnteredValue", rows: [{ values: [cell(v)] }] } }));
    if (rows.length) requests.push({ appendCells: { sheetId: id, fields: "userEnteredValue", rows: rows.map((line) => ({ values: line.map(cell) })) } });
    if (requests.length) await this.call("POST", ":batchUpdate", { json: { requests } });
  }

  /** Import en remplacement : tout l'onglet en UNE requête, le reste de l'ancienne zone vidé. */
  async replaceAll(tab, values, oldHeight, width) {
    const request = { updateCells: {
      range: { sheetId: await this.sheetIdOf(tab), startRowIndex: 0, endRowIndex: Math.max(oldHeight, values.length), startColumnIndex: 0, endColumnIndex: width },
      fields: "userEnteredValue", rows: values.map((line) => ({ values: line.map(cell) })) } };
    await this.call("POST", ":batchUpdate", { json: { requests: [request] } });
  }
}
