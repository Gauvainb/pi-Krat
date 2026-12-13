// Aucune donnée de la cave n'est injectée en HTML : tout passe par textContent.
import { ImportError, exportCave, readImport } from "./cellar.js";
import { VIEWBOX, BACKGROUND, REGION_PATHS } from "./carte.js";
import { OTHER, WINE_REGIONS, regionOf } from "./regions.js";
import { serverStore } from "./store-server.js";
import { browserStorage, fileStorage, localStore, sheetsStore } from "./store-local.js";
import { GoogleSheet, SetupError, checkKey, explain, sheetId as parseSheetId } from "./google.js";
import { isNative, plugin } from "./native.js";
import { notification, planAlerts } from "./alerts.js";
import { decodeShare, encodeShare } from "./share.js";
import { PLATS, pairingsFor, winesFor } from "./accords.js";

// Deux éditions : l'installation locale (la feuille via le serveur) et l'appli (APK, ou aperçu dans un
// navigateur), où chacun choisit sa source : « Sur ce téléphone » ou son propre « Google Sheets ».
const LOCAL = document.documentElement.dataset.edition === "local";  // l'appli (et non le serveur)
const device = LOCAL && isNative() ? deviceStorage() : browserStorage;  // fichiers privés de l'appli
let store = LOCAL ? localStore({ storage: device }) : serverStore();

window.pikratStep = "interface chargée";  // étape affichée par boot.js si le démarrage échoue

// Fichier de l'appli (APK) : le plugin n'est chargé qu'au premier accès à la cave, pour que
// l'interface s'affiche toujours, et qu'une erreur passe par l'écran d'erreur habituel.
function deviceStorage() {
  let storage = null;
  const ready = async () => {
    window.pikratStep = "chargement des fonctions du téléphone";
    storage = storage || fileStorage(await plugin("Filesystem"));
    window.pikratStep = "lecture de la cave sur le téléphone";
    return storage;
  };
  return {
    read: async (key) => (await ready()).read(key),
    write: async (key, text) => (await ready()).write(key, text),
  };
}
const WHERE = LOCAL ? "votre cave" : "la feuille";

// --- Source de la cave dans l'appli -----------------------------------------------------------
// Réglage gardé dans les fichiers privés de l'appli : { source: "local" | "sheets", sheetId, key }.
// La clé du compte de service n'en sort jamais (elle n'est envoyée qu'à Google, signée).
const SOURCE_KEY = "pikrat-source";
const readSource = async () => JSON.parse((await device.read(SOURCE_KEY)) || "{}");
const writeSource = (source) => device.write(SOURCE_KEY, JSON.stringify(source));
const sheetUrl = (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
const openSheets = (source) => sheetsStore(new GoogleSheet(source.sheetId, source.key), { url: sheetUrl(source.sheetId) });

async function openStore() {
  const source = await readSource();
  return source.source === "sheets" && source.sheetId && source.key ? openSheets(source) : localStore({ storage: device });
}

async function useSource(kind) {
  const source = await readSource();
  if (kind === "sheets" && !(source.sheetId && source.key)) return startSheetsSetup();
  await writeSource({ ...source, source: kind });
  store = kind === "sheets" ? openSheets(source) : localStore({ storage: device });
  setLastMove(null);
  applySourceTexts();
  toggleCellar(false);
  showToast(kind === "sheets" ? "Cave : votre Google Sheets" : "Cave : sur ce téléphone");
  await load();
}

// Textes qui dépendent de l'édition et de la source.
function applySourceTexts() {
  if (!LOCAL) return;
  const sheets = store.kind === "sheets";
  $("syncBtn").hidden = $("sheetsStatus").hidden = !sheets;  // Synchro : modifications d'un autre téléphone ou de Gemini
  document.querySelector(".modal-sub").textContent = sheets ? "Enregistré dans votre Google Sheets" : "Enregistré sur cet appareil";
  $("emptyTitle").textContent = sheets ? "Votre cave Google Sheets est prête" : "Bienvenue dans Pi-Krat";
  document.querySelector("#viewEmpty .state-desc").textContent = sheets
    ? "Ajoutez votre premier vin ici, dans la feuille, ou à la voix avec Gemini."
    : "Votre cave est enregistrée sur cet appareil. Ajoutez votre premier vin, reprenez une cave exportée depuis Pi-Krat, ou utilisez un Google Sheets.";
  $("emptySheets").hidden = sheets;
}

const $ = (id) => document.getElementById(id);
const SLUGS = {
  "Blanc": "blanc", "Rouge": "rouge", "Rosé": "rose", "Champagne": "champagne",
  "Champagne rosé": "champagne-rose", "Effervescent": "effervescent",
  "Effervescent rosé": "effervescent-rose", "Moelleux / liquoreux": "doux",
  "Orange": "orange", "Fortifié": "fortifie", "Autre": "autre",
};
const FIELDS = ["name", "type", "region", "year", "bottles", "grape", "garde"];
// Suggestions de base ; les valeurs déjà présentes dans la feuille s'y ajoutent.
const REGIONS = [
  "Alsace", "Beaujolais", "Bordeaux", "Bourgogne", "Bugey", "Champagne", "Corse", "Jura", "Languedoc",
  "Lorraine", "Provence", "Roussillon", "Savoie", "Sud-Ouest", "Vallée de la Loire", "Vallée du Rhône",
  "Afrique du Sud", "Allemagne", "Argentine", "Australie", "Autriche", "Chili", "Espagne", "États-Unis",
  "Italie", "Nouvelle-Zélande", "Portugal", "Suisse",
];
const GRAPES = [
  // rouges
  "Cabernet franc", "Cabernet sauvignon", "Carignan", "Cinsault", "Côt (Malbec)", "Counoise", "Duras",
  "Fer servadou", "Gamay", "Grenache", "Grolleau", "Marselan", "Merlot", "Mondeuse", "Mourvèdre", "Négrette",
  "Nielluccio", "Petit verdot", "Pineau d'Aunis", "Pinot meunier", "Pinot noir", "Poulsard", "Sciaccarellu",
  "Syrah", "Tannat", "Trousseau",
  // blancs
  "Aligoté", "Altesse", "Bourboulenc", "Chardonnay", "Chasselas", "Chenin", "Clairette", "Colombard",
  "Gewurztraminer", "Grenache blanc", "Gros manseng", "Jacquère", "Len de l'El", "Marsanne", "Mauzac",
  "Melon de Bourgogne", "Muscadelle", "Muscat", "Petit manseng", "Picpoul", "Pinot blanc", "Pinot gris",
  "Riesling", "Roussanne", "Savagnin", "Sauvignon blanc", "Sauvignon gris", "Sémillon", "Sylvaner",
  "Ugni blanc", "Vermentino", "Viognier",
];

let data = null;          // dernier instantané reçu ; null tant que la feuille n'est pas lisible
let syncedAt = null;
let sheetName = "Pi-Krat";
let filter = "all";
let breakdownTab = 0;
let editing = null;       // vin tel qu'affiché à l'ouverture du formulaire
let busy = false;         // une écriture à la fois depuis cet appareil
let loadSequence = 0;
let loadStarted = 0;
let toastTimer = null;
const ignored = new Set();
let grapes = [];          // cépages du formulaire ouvert
// Dernière série de mouvements de CET appareil : { wine, name, steps: [{ id, delta }], open }.
// Les +/− successifs sur un même vin s'ajoutent à la série ; « Annuler » la défait en entier.
let lastMove = JSON.parse(sessionStorage.getItem("lastMove") || "null");
if (lastMove && !Array.isArray(lastMove.steps)) lastMove = null;  // ancien format (une seule étape)

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const fold = (value) => String(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;
const typeColor = (type) => `var(--t-${SLUGS[type] || "autre"})`;
const isAlert = (w) => w.alert && w.alert.status !== "ok";

// `quiet` : relecture automatique ; en cas d'échec, l'écran reste tel quel (réseau faible à la cave).
async function load(quiet = false) {
  const sequence = ++loadSequence;
  loadStarted = Date.now();
  try {
    const snapshot = await store.load();
    window.pikratStep = "affichage";
    if (sequence !== loadSequence) return;
    for (const { id, delta } of moveQueue) {  // clics pas encore envoyés : toujours affichés
      const wine = snapshot.wines.find((w) => w.id === id);
      if (wine) wine.bottles += delta;
    }
    data = snapshot;
    sheetName = snapshot.sheet_name;
    syncedAt = Date.now();
    render();
    scheduleAlerts();
  } catch (error) {
    if (sequence !== loadSequence || (quiet && data)) return;
    if (error.payload && error.payload.state === "setup") showSetup();
    else showError(error.payload);
  }
}

function showError(payload) {
  data = null;
  if (payload && payload.sheet_name) sheetName = payload.sheet_name;
  const headers = payload && payload.state === "bad_headers";
  $("errorBanner").hidden = false;
  $("errorBannerText").textContent =
    `⚠️ Fichier « ${sheetName} » (onglet Cave) ${headers ? "incomplet" : "injoignable"} : écriture bloquée`;
  $("errorTitle").textContent = headers ? "Écriture bloquée" : LOCAL ? "Cave inaccessible" : `Fichier « ${sheetName} » inaccessible`;
  $("errorText").textContent = LOCAL && store.kind === "sheets"
    ? (headers ? `Votre Google Sheets : ${payload.error}. Rien n'est modifié tant que la feuille n'est pas corrigée.`
      : "Impossible de joindre votre Google Sheets. Vérifiez la connexion internet, puis réessayez.")
    : LOCAL
    ? "La cave enregistrée sur cet appareil n'a pas pu être lue. Rien n'a été effacé ni modifié."
    : headers
      ? `Feuille « ${sheetName} » : ${payload.error}. Rien n'est modifié tant que la feuille n'est pas corrigée.`
      : `Impossible de joindre la feuille Google Sheets « ${sheetName} ». Veuillez vérifier la connexion ou les autorisations.`;
  $("errorLast").textContent = syncedAt ? `Dernière synchronisation réussie : ${ago(syncedAt)}`
    : payload && payload.detail ? `Détail : ${payload.detail}` : "";
  for (const id of ["statsCard", "breakdownBtn", "accordsBtn", "cellarBtn", "historyBar", "viewList", "fabAdd"]) $(id).hidden = true;
  toggleBreakdown(false);
  $("viewEmpty").classList.remove("active");
  $("viewSetup").hidden = true;
  $("viewError").classList.add("active");
  hideToast();
  closeModal();
}

// Installation : la clé est lue dans le navigateur pour afficher l'adresse à partager,
// puis envoyée une seule fois au serveur, qui vérifie l'accès avant de l'enregistrer.
let setupKey = null;

// L'assistant s'ouvre pré-rempli avec la clé et la feuille déjà enregistrées : rien à ressaisir pour
// changer seulement de feuille, ou après un passage par « Sur ce téléphone ».
async function startSheetsSetup() {
  toggleCellar(false);
  showSetup();
  const saved = await readSource().catch(() => ({}));
  if (saved.key && saved.sheetId) {
    setupKey = saved.key;
    $("setupEmail").value = saved.key.client_email;
    $("setupCopy").disabled = false;
    $("setupSheet").value = sheetUrl(saved.sheetId);
    $("setupKeyNote").hidden = false;
  }
}

function showSetup() {
  data = null;
  $("setupKeyNote").hidden = true;
  $("setupBack").hidden = !LOCAL;
  $("setupScanZone").hidden = !(LOCAL && isNative());
  $("setupForm").hidden = false;
  $("copyOffer").hidden = true;
  if (LOCAL) {
    $("setupTitle").textContent = "Cave dans Google Sheets";
    document.querySelector("#viewSetup > .state-desc").textContent =
      "Votre cave vivra dans un Google Sheets qui vous appartient, partageable avec vos proches et pilotable avec Gemini. Quatre étapes, une seule fois.";
  }
  for (const id of ["errorBanner", "statsCard", "breakdownBtn", "accordsBtn", "cellarBtn", "historyBar", "viewList", "fabAdd"]) $(id).hidden = true;
  $("viewEmpty").classList.remove("active");
  $("viewError").classList.remove("active");
  $("viewSetup").hidden = false;
}

function setupMessage(id, text) {
  $(id).textContent = text || "";
  $(id).hidden = !text;
}

async function readSetupKey() {
  setupKey = null;
  $("setupEmail").value = "";
  $("setupCopy").disabled = true;
  setupMessage("setupKeyError", "");
  $("setupKeyNote").hidden = true;
  const file = $("setupKey").files[0];
  if (!file) return;
  try {
    const key = JSON.parse(await file.text());
    if (key.type !== "service_account" || typeof key.client_email !== "string") throw new Error();
    setupKey = key;
    $("setupEmail").value = key.client_email;
    $("setupCopy").disabled = false;
  } catch {
    setupMessage("setupKeyError", "Ce fichier n'est pas une clé JSON de compte de service.");
  }
}

async function copySetupEmail() {
  const input = $("setupEmail");
  try {
    await navigator.clipboard.writeText(input.value);  // absent hors https / localhost
    showToast("Adresse copiée");
  } catch {
    input.select();
    showToast("Adresse sélectionnée : copiez-la");
  }
}

// Appli : vérifie la clé et la feuille directement auprès de Google, prépare une feuille vide, puis
// enregistre le réglage. Si le téléphone a déjà des vins, propose de les copier dans la feuille.
async function connectSheets(shared = null) {
  let candidate = shared;
  try {
    if (!candidate) {
      checkKey(setupKey);
      candidate = { source: "sheets", sheetId: parseSheetId($("setupSheet").value), key: setupKey };
    }
    await openSheets(candidate).service.load();  // crée l'onglet « Cave » et ses en-têtes si la feuille est vide
  } catch (error) {
    const message = error instanceof SetupError ? error.message
      : error.name === "HeaderError" || error.name === "MissingTab"
        ? "Cette feuille contient déjà autre chose qu'une cave Pi-Krat : utilisez une feuille vide (étape 3)."
        : error.name === "SheetUnavailable" ? explain(error) : `Erreur inattendue : ${error.message}`;
    return setupMessage("setupError", message);
  }
  const before = store.kind === "local" ? await store.load().catch(() => null) : null;
  await writeSource(candidate);
  store = openSheets(candidate);
  setLastMove(null);
  applySourceTexts();
  showToast("Google Sheets connecté");
  if (before && before.wines.length) {
    const bottles = before.wines.reduce((sum, w) => sum + w.bottles, 0);
    $("copyText").textContent = `Ce téléphone contient ${plural(before.wines.length, "vin")} (${plural(bottles, "bouteille")}). `
      + "Les copier dans la feuille ? Ceux qui y sont déjà gagnent ces bouteilles ; la cave du téléphone reste intacte.";
    $("copyYes").onclick = () => copyToSheets(before);
    $("setupForm").hidden = true;
    $("copyOffer").hidden = false;
    return;
  }
  await load();
}

async function copyToSheets(before) {
  $("copyYes").disabled = true;
  try {
    const { result } = await store.importCave(exportCave(before), "merge");
    showToast(`Copié dans la feuille : ${plural(result.added, "vin")} ajouté${result.added > 1 ? "s" : ""}`
      + (result.updated ? `, ${result.updated} complété${result.updated > 1 ? "s" : ""}` : ""));
  } catch (error) {
    showToast(error.payload ? error.payload.error : "Copie impossible : réessayez depuis Paramètres › Importer.");
  } finally {
    $("copyYes").disabled = false;
  }
  await load();
}

async function finishSetup(event) {
  event.preventDefault();
  if (busy) return;
  if (!setupKey) return setupMessage("setupError", "Choisissez d'abord le fichier de clé (étape 2).");
  busy = true;
  $("setupSubmit").disabled = true;
  $("setupSubmit").textContent = "Vérification…";
  setupMessage("setupError", "");
  try {
    if (LOCAL) return await connectSheets();
    await store.setup({ key: setupKey, sheet: $("setupSheet").value });
    showToast("Cave connectée");
    await load();
  } catch (error) {
    if (error.status === 409) await load();  // déjà configuré (autre appareil)
    else setupMessage("setupError", error.payload ? error.payload.error : "Serveur injoignable, réessayez.");
  } finally {
    busy = false;
    $("setupSubmit").disabled = false;
    $("setupSubmit").textContent = "Connecter ma cave";
  }
}

// --- Partage de la cave Google Sheets par QR code (APK) -----------------------------------------
// Le téléphone qui a la cave affiche un QR code (feuille + clé) ; l'autre le scanne : rien à saisir.
async function showShare() {
  const { default: qrcode } = await import("./qrcode.mjs");  // copié dans l'APK par build-web.sh
  const qr = qrcode(0, "L");  // écran à caméra : peu d'erreurs, et des carrés plus gros
  qr.addData(encodeShare(await readSource()), "Alphanumeric");
  qr.make();
  const size = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${size + 8} ${size + 8}`);  // marge blanche de 4 carrés, exigée par les lecteurs
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "QR code de partage de la cave");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  svg.append(path);
  $("shareQr").replaceChildren(svg);
  toggleCellar(false);
  $("shareView").hidden = false;
}

async function scanShare() {
  if (busy) return;
  setupMessage("setupError", "");
  let text;
  try {
    const scanner = await plugin("CapacitorBarcodeScanner");
    ({ ScanResult: text } = await scanner.scanBarcode({
      hint: 0,  // QR code
      scanInstructions: "Visez le QR code affiché sur le téléphone de votre proche",
    }));
  } catch (error) {
    if (!/cancel/i.test(error.message || "")) setupMessage("setupError", `Scan impossible : ${error.message}`);
    return;
  }
  let shared;
  try {
    shared = decodeShare(text);
  } catch (error) {
    return setupMessage("setupError", error.message);
  }
  busy = true;
  $("setupScan").disabled = true;
  $("setupScan").textContent = "Vérification…";
  try {
    await connectSheets(shared);
  } finally {
    busy = false;
    $("setupScan").disabled = false;
    $("setupScan").textContent = "Scanner le QR code d'un proche";
  }
}

// Alertes de garde (APK) : recalculées après chaque lecture, au plus toutes les 2 s (clics rapides).
const ALERTS_KEY = "pikrat-alertes";
let alertsTimer = null;

function scheduleAlerts() {
  if (!LOCAL || !isNative()) return;
  clearTimeout(alertsTimer);
  alertsTimer = setTimeout(runAlerts, 2000);
}

// Un seul calcul à la fois : deux calculs simultanés pendant la demande d'autorisation se
// marchaient dessus (l'un sans le dernier vin, l'autre noté « refusé »). Une demande arrivée
// pendant un calcul relance un calcul avec la cave la plus récente.
let alertsRunning = false;
let alertsAgain = false;

async function runAlerts() {
  if (alertsRunning) {
    alertsAgain = true;
    return;
  }
  alertsRunning = true;
  try {
    do {
      alertsAgain = false;
      if (data) await syncAlerts(data.wines);
    } while (alertsAgain);
  } catch (error) {
    console.error("alertes", error);
  } finally {
    alertsRunning = false;
  }
}

const alertSettings = () => JSON.parse(localStorage.getItem(ALERTS_KEY) || "{}");

async function cancelReminders(ln) {
  const pending = (await ln.getPending()).notifications;
  if (pending.length) await ln.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
}

async function syncAlerts(wines) {
  const saved = alertSettings();
  if (saved.refused || saved.off) return;  // refusées ou coupées : rien, et on ne redemande pas
  const plan = planAlerts(wines, new Date(), saved);
  const ln = await plugin("LocalNotifications");
  await cancelReminders(ln);
  if (!plan.immediate.length && !plan.reminders.length) {
    localStorage.setItem(ALERTS_KEY, JSON.stringify(plan.state));
    return;
  }
  let permission = await ln.checkPermissions();
  if (permission.display !== "granted") permission = await ln.requestPermissions();
  if (permission.display !== "granted") {
    localStorage.setItem(ALERTS_KEY, JSON.stringify({ ...saved, refused: true }));
    return;
  }
  const toSend = (items, id, at) => {
    const { title, body } = notification(items);
    // isExactNotification: false : « vers 9 h » suffit. Par défaut, le plugin exige une alarme exacte
    // et ouvre les Réglages d'Android (« Alarmes et rappels ») si l'autorisation manque.
    return { id, title, body, largeBody: body, isExactNotification: false, ...(at ? { schedule: { at } } : {}) };
  };
  await ln.schedule({ notifications: [
    ...(plan.immediate.length ? [toSend(plan.immediate, plan.todayId)] : []),
    ...plan.reminders.map((r) => toSend(r.wines, r.id, r.at)),
  ] });
  localStorage.setItem(ALERTS_KEY, JSON.stringify(plan.state));
}

function ago(time) {
  const minutes = Math.floor((Date.now() - time) / 60000);
  return minutes < 1 ? "à l'instant" : `il y a ${minutes} min`;
}

function render() {
  const wines = data.wines;
  const empty = wines.length === 0 && data.problems.length === 0;
  $("errorBanner").hidden = true;
  $("viewSetup").hidden = true;
  $("viewError").classList.remove("active");
  $("sheetsStatus").title = LOCAL && store.kind === "local" ? "Cave enregistrée sur cet appareil" : `Google Sheets : « ${sheetName} » (onglet Cave)`;
  $("viewEmpty").classList.toggle("active", empty);
  if (!LOCAL) $("emptyTitle").textContent = "Votre cave Pi-Krat attend sa première mise en bouteille.";
  $("viewList").hidden = empty;
  $("statsCard").hidden = empty;
  $("breakdownBtn").hidden = empty;
  $("accordsBtn").hidden = empty;
  $("cellarBtn").hidden = false;
  if (empty) { toggleBreakdown(false); toggleAccords(false); }
  else if (!$("accords").hidden) renderAccords();
  $("fabAdd").hidden = empty;
  renderHistory(empty);

  const total = wines.reduce((sum, w) => sum + w.bottles, 0);
  const out = wines.filter((w) => w.bottles === 0).length;
  $("totalCount").textContent = total;
  $("totalLabel").textContent = total > 1 ? "bouteilles" : "bouteille";
  $("statsMeta").textContent = plural(wines.length, "référence")
    + (out ? ` · ${out} ${out > 1 ? "épuisées" : "épuisée"}` : "")
    + (data.problems.length ? ` · ${plural(data.problems.length, "ligne")} à vérifier` : "");
  $("syncTime").textContent = ago(syncedAt);
  renderChips(total);
  renderBreakdown(total);
  renderProblems();
  renderList();
}

// « Annuler » reste proposé UNDO_DELAY après le dernier mouvement ; l'anneau montre le temps restant.
const UNDO_DELAY = 10000;
let undoTimer = null;

function renderHistory(hide) {
  clearTimeout(undoTimer);
  const left = lastMove ? lastMove.expires - Date.now() : 0;
  if (lastMove && !(left > 0)) setLastMove(null, false);  // délai écoulé (aussi après un rechargement)
  $("historyBar").hidden = hide || !lastMove;
  $("statsCard").classList.toggle("undoing", !$("historyBar").hidden);
  if (hide || !lastMove) return;
  $("historyText").textContent = signed(netOf(lastMove));
  $("undoBtn").setAttribute("aria-label", `Annuler : ${seriesLabel(lastMove)}`);
  $("undoBtn").title = `Annuler : ${seriesLabel(lastMove)}`;
  const ring = $("undoRing");
  ring.style.animation = "none";
  void ring.getBoundingClientRect();  // relance l'animation, reprise au temps déjà écoulé
  ring.style.animation = `undo-countdown ${UNDO_DELAY}ms linear ${left - UNDO_DELAY}ms forwards`;
  undoTimer = setTimeout(() => { setLastMove(null, false); renderHistory(); }, left);
}

function renderChips(total) {
  const alerts = data.wines.filter(isAlert).length;
  const chips = [["all", "Tous", total], ["alert", "À boire", alerts]];
  for (const type of data.types) {
    chips.push([type, type, data.wines.filter((w) => w.type === type).reduce((s, w) => s + w.bottles, 0)]);
  }
  const box = $("filterChips");
  const scroll = box.scrollLeft;
  box.replaceChildren(...chips.map(([key, label, count]) => {
    const chip = el("button", "chip" + (key === filter ? " active" : ""));
    chip.type = "button";
    chip.setAttribute("aria-pressed", key === filter);
    if (key !== "all") chip.append(dot(key === "alert" ? "var(--warn)" : typeColor(key)));
    chip.append(label, el("span", "chip-count", count));
    chip.addEventListener("click", () => { filter = key; renderChips(total); renderList(); });
    return chip;
  }));
  box.scrollLeft = scroll;
}

function dot(color) {
  const node = el("span", "type-dot");
  node.style.setProperty("--tc", color);
  return node;
}

// Totaux par type, région et millésime, calculés sur les vins en stock.
const BREAKDOWNS = [["Type", (w) => w.type], ["Région", (w) => regionOf(w.region).label], ["Millésime", (w) => String(w.year)]];
const REGION_TAB = 1;
const WINE_REGION_LABELS = new Map(WINE_REGIONS.map((r) => [r.key, r.label]));
let selectedRegion = null;  // nom affiché de la région mise en évidence sur la carte
const SVG = "http://www.w3.org/2000/svg";

// Carte construite une fois ; chaque contour garde le nom de sa région.
function regionMap() {
  if ($("regionMap").firstChild) return $("regionMap").firstChild;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", VIEWBOX);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Carte des régions viticoles françaises");
  const shape = (d, className) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.setAttribute("class", className);
    return path;
  };
  svg.append(shape(BACKGROUND, "map-bg"));
  for (const [key, d] of Object.entries(REGION_PATHS)) {
    const path = shape(d, "map-region");
    path.dataset.key = key;
    svg.append(path);
  }
  $("regionMap").append(svg);
  return svg;
}

function selectRegion(label, total) {
  selectedRegion = selectedRegion === label ? null : label;
  renderBreakdown(total);
}

function renderRegionMap(rows, colors, total) {
  const svg = regionMap();
  const colorOf = new Map(rows.map(([label], i) => [label, colors[i]]));
  for (const path of svg.querySelectorAll(".map-region")) {
    const label = WINE_REGION_LABELS.get(path.dataset.key);
    const color = colorOf.get(label);
    path.classList.toggle("empty", !color);
    path.classList.toggle("selected", label === selectedRegion);
    path.style.color = color || "";  // remplissage et contour suivent la couleur ; le CSS garde la main sur la sélection
    path.onclick = color ? () => selectRegion(label, total) : null;
    path.replaceChildren(Object.assign(document.createElementNS(SVG, "title"),
      { textContent: color ? `${label} : ${plural(rows.find((r) => r[0] === label)[1], "bouteille")}` : label }));
  }
  $("regionMap").classList.toggle("has-selection", Boolean(selectedRegion));
  let note = "Touchez une région ou une ligne pour la situer.";
  if (selectedRegion === OTHER.label) {
    const names = [...new Set(data.wines.filter((w) => w.bottles > 0 && regionOf(w.region) === OTHER).map((w) => w.region))];
    note = `Autre (hors France ou région non reconnue) : ${names.join(", ")}`;
  } else if (selectedRegion) {
    const count = rows.find((r) => r[0] === selectedRegion)[1];
    note = `${selectedRegion} : ${plural(count, "bouteille")}, ${Math.round((count / total) * 100)} % de la cave`;
  }
  $("regionNote").textContent = note;
}
const PALETTE = ["#8e2a3c", "#d9c48e", "#c9a96e", "#d98a8f", "#b56a76", "#a9b89e", "#c8893a", "#6b3a4a", "#c99aa6", "#7d756d"];

function renderBreakdown(total) {
  $("breakdownTabs").replaceChildren(...BREAKDOWNS.map(([title], index) => {
    const tab = el("button", "", title);
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", index === breakdownTab);
    tab.addEventListener("click", () => { breakdownTab = index; renderBreakdown(total); });
    return tab;
  }));
  const key = BREAKDOWNS[breakdownTab][1];
  const onMap = breakdownTab === REGION_TAB;
  const counts = new Map();
  for (const w of data.wines) if (w.bottles > 0) counts.set(key(w), (counts.get(key(w)) || 0) + w.bottles);
  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"));
  const colors = rows.map(([label], i) => (breakdownTab === 0 ? typeColor(label)
    : onMap && label === OTHER.label ? "var(--t-autre)" : PALETTE[i % PALETTE.length]));
  if (onMap && !rows.some(([label]) => label === selectedRegion)) selectedRegion = null;
  let start = 0;
  const stops = rows.map(([, count], i) => {
    const end = start + (count / total) * 100;
    const stop = `${colors[i]} ${start}% ${end}%`;
    start = end;
    return stop;
  });
  $("donut").style.background = total ? `conic-gradient(${stops.join(", ")})` : "var(--line)";
  $("donut").hidden = onMap;
  $("regionMap").hidden = !onMap;
  $("regionNote").hidden = !onMap;
  if (onMap) renderRegionMap(rows, colors, total);
  $("donutTotal").textContent = total;
  $("breakdownBody").replaceChildren(...rows.map(([label, count], i) => {
    const line = el(onMap ? "button" : "div", "breakdown-row");
    if (onMap) {
      line.type = "button";
      line.setAttribute("aria-pressed", label === selectedRegion);
      line.addEventListener("click", () => selectRegion(label, total));
    }
    line.append(dot(colors[i]), el("span", "breakdown-label", label), el("span", "breakdown-count", count),
      el("span", "breakdown-pct", `${Math.round((count / total) * 100)} %`));
    return line;
  }));
}

function toggleBreakdown(open) {
  $("breakdown").hidden = !open;
  document.body.style.overflow = open ? "hidden" : "";
}

// --- GAU-43 : accords mets-vins. Par vin (plats proposés) ou par plat (bouteilles de la cave). ---
let accordsTab = "wine";
let accordsWine = null;   // id du vin choisi
let accordsDish = null;   // plat choisi
const GOUT_KEY = "pikrat-gout";  // goût personnel (sec, demi-sec, doux), propre à l'appareil
let accordsGout = localStorage.getItem(GOUT_KEY) || "sec";
const ACCORDS_MAX = 8;  // les meilleurs accords seulement, pas toute la cave
const GOUT_WORDS = { "sec": ["secs", "sec"], "demi-sec": ["demi-secs", "demi-sec"], "doux": ["moelleux ou liquoreux", "moelleux ou liquoreux"] };

const wineLabel = (w) => {
  const same = data.wines.filter((o) => o.name === w.name && o.year === w.year);
  return `${w.name} ${w.year}` + (same.length > 1 ? ` (${w.type})` : "");
};

function toggleAccords(open, wine = null) {
  if (open) {
    toggleBreakdown(false);
    if (wine) { accordsTab = "wine"; accordsWine = wine.id; }
    renderAccords();
  }
  $("accords").hidden = !open;
  document.body.style.overflow = open ? "hidden" : "";
}

function accordsRow(main, side, onClick = null) {
  const row = el(onClick ? "button" : "div", "accords-row");
  if (onClick) { row.type = "button"; row.addEventListener("click", onClick); }
  row.append(el("span", "accords-main", main), el("span", "accords-side", side));
  return row;
}

function renderAccords() {
  for (const tab of document.querySelectorAll("[data-accords-tab]")) tab.setAttribute("aria-selected", tab.dataset.accordsTab === accordsTab);
  $("accordsGout").hidden = accordsTab !== "dish";
  for (const b of document.querySelectorAll("[data-gout]")) b.setAttribute("aria-checked", b.dataset.gout === accordsGout);
  const input = $("accordsInput");
  const body = $("accordsBody");
  let note = "";
  let rows = [];
  if (accordsTab === "wine") {
    input.placeholder = "Choisir un vin de la cave";
    input.setAttribute("aria-label", "Vin de la cave");
    const wine = data.wines.find((w) => w.id === accordsWine);
    input.value = wine ? wineLabel(wine) : "";
    if (wine) {
      const found = pairingsFor(wine);
      note = `D'après ${found.reason}${found.description ? ` : ${found.description}` : ""}.`;
      rows = found.plats.map((p) => accordsRow(p, found.why[p]));
    } else note = "Choisissez un vin pour voir les plats qui l'accompagnent.";
  } else {
    input.placeholder = "Quel plat ? (ex : côte de bœuf)";
    input.setAttribute("aria-label", "Plat");
    input.value = accordsDish || "";
    if (accordsDish) {
      const found = winesFor(accordsDish, data.wines, accordsGout);
      const dish = accordsDish.toLowerCase();
      const [several, one] = GOUT_WORDS[accordsGout];
      const liked = found.filter((f) => f.liked).slice(0, ACCORDS_MAX);
      const others = found.filter((f) => !f.liked).slice(0, ACCORDS_MAX);
      const row = ({ wine, why }) => accordsRow(`${wineLabel(wine)} · ${plural(wine.bottles, "bouteille")}`,
        (isAlert(wine) ? "à boire · " : "") + why, () => { toggleAccords(false); openModal(wine); });
      // Le goût choisi d'abord ; s'il n'a rien de bon pour ce plat, on le dit au lieu de proposer l'opposé en silence.
      if (!found.length) note = `Aucun vin de la cave ne va avec ${dish}.`;
      else if (liked.length) note = `Vos vins ${several} avec ${dish} :`;
      else note = `Aucun vin ${one} de la cave ne va avec ${dish}. Meilleurs accords dans les autres styles :`;
      rows = liked.map(row);
      if (liked.length && others.length) rows.push(el("div", "accords-group", "Autres bons accords"));
      rows.push(...others.slice(0, liked.length ? 3 : ACCORDS_MAX).map(row));
    } else note = "Choisissez un plat pour voir quelles bouteilles ouvrir.";
  }
  $("accordsNote").textContent = note;
  body.replaceChildren(...rows);
  body.hidden = rows.length === 0;
}

function renderProblems() {
  const visible = data.problems.filter((p) => !ignored.has(JSON.stringify(p)));
  $("problems").replaceChildren(...visible.map((problem) => {
    const card = el("div", "warning-row-card");
    const header = el("div", "warning-header");
    header.append(el("span", "", `⚠️ Ligne ${problem.row} à vérifier dans Sheets`), el("span", "warning-badge", "Non écrasée"));
    const body = el("div", "warning-body", problem.reasons.join(" ; ") + ". La ligne est conservée intacte.");
    body.append(el("span", "warning-raw", `L${problem.row} : ` + problem.raw.map((v) => `"${v}"`).join(" | ")));
    const actions = el("div", "warning-actions");
    if (data.sheet_url) {
      const link = el("a", "warning-btn", "Inspecter dans Google Sheets");
      link.href = data.sheet_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      actions.append(link);
    }
    const ignore = el("button", "warning-btn", "Ignorer temporairement");
    ignore.type = "button";
    ignore.addEventListener("click", () => { ignored.add(JSON.stringify(problem)); renderProblems(); });
    actions.append(ignore);
    card.append(header, body, actions);
    return card;
  }));
}

function renderList() {
  const terms = fold($("searchInput").value).split(/\s+/).filter(Boolean);
  const shown = data.wines.filter((w) => {
    if (filter === "alert" && !isAlert(w)) return false;
    if (filter !== "all" && filter !== "alert" && w.type !== filter) return false;
    const text = fold([w.name, w.type, w.region, w.year, w.grape].join(" "));
    return terms.every((term) => text.includes(term));
  });
  $("wineList").replaceChildren(...shown.map(card));
  const label = filter === "all" ? "Toute la cave" : filter === "alert" ? "À boire bientôt" : filter;
  $("listTitle").textContent = `${label} · ${shown.length}`;
  $("listEmpty").hidden = shown.length > 0 || data.wines.length === 0;
}

function gardeBadge(wine) {
  if (!wine.alert) return null;
  const { status, end_year: end } = wine.alert;
  if (status === "soon") return el("span", "tag tag-soon", `À boire · fin ${end}`);
  if (status === "expired") return el("span", "tag tag-expired", `Garde dépassée · ${end}`);
  return el("span", "tag", `Garde · jusqu'en ${end}`);
}

function card(wine) {
  const root = el("div", "wine-card" + (wine.bottles === 0 ? " empty-stock" : ""));
  root.style.setProperty("--tc", typeColor(wine.type));
  const info = el("div", "wine-info");
  info.tabIndex = 0;
  info.setAttribute("role", "button");
  info.setAttribute("aria-label", `Modifier ${wine.name} ${wine.year}`);
  info.addEventListener("click", () => openModal(wine));
  info.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openModal(wine); }
  });
  const header = el("div", "wine-header");
  header.append(el("span", "wine-year", wine.year), el("span", "wine-region", wine.region));
  const tags = el("div", "wine-tags");
  const badge = gardeBadge(wine);
  if (badge) tags.append(badge);
  if (wine.bottles === 0) tags.append(el("span", "tag", "Épuisé"));
  const body = el("div", "wine-body");
  body.append(header, el("div", "wine-name", wine.name),
    el("div", "wine-sub", wine.grape ? `${wine.type} · ${wine.grape}` : wine.type), tags);
  info.append(body);

  const stepper = el("div", "stepper");
  const button = (text, delta, label) => {
    const node = el("button", "stepper-btn raised", text);
    node.type = "button";
    node.setAttribute("aria-label", `${label} ${wine.name} ${wine.year}`);
    node.disabled = delta < 0 && wine.bottles === 0;  // pas désactivé pendant une écriture : le clic part en file
    node.addEventListener("click", () => move(wine, delta));
    return node;
  };
  stepper.append(
    button("+", 1, "Ajouter une bouteille de"),
    el("span", "stepper-val" + (wine.bottles === 0 ? " zero" : ""), wine.bottles),
    button("−", -1, "Retirer une bouteille de"),
  );
  root.append(info, stepper);
  return root;
}

// `restart` : un nouveau mouvement redonne UNDO_DELAY pour annuler.
function setLastMove(move, restart = true) {
  lastMove = move && restart ? { ...move, expires: Date.now() + UNDO_DELAY } : move;
  if (move) sessionStorage.setItem("lastMove", JSON.stringify(move));
  else sessionStorage.removeItem("lastMove");
}

function showToast(text, withUndo = false) {
  $("toastText").textContent = text;
  $("toastUndo").hidden = !withUndo;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 4000);
}

function hideToast() { $("toast").classList.remove("show"); }

// Exécute une écriture puis relit la feuille. `onRefused` permet au formulaire de garder la saisie.
async function write(request, onSuccess, onRefused) {
  if (busy) return;
  busy = true;
  $("submitBtn").disabled = $("deleteOk").disabled = true;
  if (data) renderList();
  try {
    const { result } = await request();
    onSuccess(result);
  } catch (error) {
    const state = error.payload && error.payload.state;
    if (state === "unreachable" || state === "bad_headers") {
      showError(error.payload);
      return;
    }
    const message = error.payload ? error.message : "Résultat inconnu (réseau) : vérifiez le stock avant de recommencer.";
    if (onRefused) onRefused(message, error); else showToast(message);
  } finally {
    busy = false;
    $("submitBtn").disabled = $("deleteOk").disabled = false;
    if (data) renderList();
  }
  await load();
  if (moveQueue.length && !busy) sendMoves();  // clics tapés pendant cette écriture
}

const signed = (delta) => (delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : "±0");
const netOf = (series) => series.steps.reduce((sum, step) => sum + step.delta, 0);
const seriesLabel = (series) => `${signed(netOf(series))} ${series.name}`;

// Une autre action (ajout, modification, suppression) termine la série : le clic suivant en ouvre une autre.
const closeSeries = () => { if (lastMove && lastMove.open) setLastMove({ ...lastMove, open: false }, false); };

// Clics +/− tapés pendant une écriture : affichés tout de suite, envoyés ensuite, regroupés par vin.
const moveQueue = [];

function move(wine, delta) {
  const shown = data && data.wines.find((w) => w.id === wine.id);
  if (!shown || shown.bottles + delta < 0 || shown.bottles + delta > 9999) return;
  shown.bottles += delta;
  render();
  const last = moveQueue[moveQueue.length - 1];
  if (last && last.id === wine.id) last.delta += delta;
  else moveQueue.push({ id: wine.id, delta });
  sendMoves();
}

async function sendMoves() {
  while (moveQueue.length && !busy) {
    const { id, delta } = moveQueue[0];
    moveQueue.shift();
    if (delta !== 0) await sendMove(id, delta);
  }
}

function sendMove(wineId, delta) {
  return write(() => store.move(wineId, delta), (result) => {
    const step = { id: result.id, delta };
    const series = lastMove && lastMove.open && lastMove.wine === wineId
      ? { ...lastMove, steps: [...lastMove.steps, step] }
      : { wine: wineId, name: result.name, steps: [step], open: true };
    setLastMove(series);
    const net = netOf(series);
    showToast(`${seriesLabel(series)} (${net >= 0 ? "Total" : "Reste"} : ${result.total})`, true);
  });
}

function undo() {
  if (!lastMove) return;
  const series = lastMove;
  const pending = [...series.steps];  // défaites de la plus récente à la plus ancienne
  write(async () => {
    let last;
    try {
      while (pending.length) {
        try {
          ({ result: last } = await store.undo(pending[pending.length - 1].id));
        } catch (error) {
          if (error.status === 404) pending.pop();  // étape expirée (serveur redémarré) : plus annulable
          throw error;
        }
        pending.pop();
      }
    } finally {
      // Quoi qu'il arrive (refus, panne), on ne garde que ce qui reste vraiment à annuler.
      setLastMove(pending.length ? { ...series, steps: pending, open: false } : null);
    }
    return { result: last };
  }, (result) => {
    showToast(`Annulé : ${result.name}, ${plural(result.total, "bouteille")}`);
  }, (message) => {
    showToast(pending.length < series.steps.length ? `Annulation partielle : ${message}` : message);
  });
}

// Plusieurs cépages = une seule cellule « Cépage », séparés par des virgules (lisible par Gemini).
const splitGrapes = (text) => String(text || "").split(/[,;/]/).map((g) => g.trim()).filter(Boolean);

function uniqueSorted(values) {
  const seen = new Map();
  for (const v of values) if (v && !seen.has(fold(v))) seen.set(fold(v), v);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "fr"));
}

function renderGrapes() {
  $("f-grape").value = grapes.join(", ");
  $("grapeChips").replaceChildren(...grapes.map((grape, index) => {
    const chip = el("span", "grape-chip", grape);
    const remove = el("button", "", "✕");
    remove.type = "button";
    remove.setAttribute("aria-label", `Retirer ${grape}`);
    remove.addEventListener("click", () => { grapes.splice(index, 1); renderGrapes(); $("f-grape-input").focus(); });
    chip.append(remove);
    return chip;
  }));
}

function addGrape(value) {
  const grape = value.trim();
  if (grape && !grapes.some((g) => fold(g) === fold(grape))) grapes.push(grape);
  $("f-grape-input").value = "";
  renderGrapes();
}

// Liste de suggestions sous un champ : filtre sans accents, flèches + Entrée, toucher pour choisir.
function setupCombo(input, list, { source, pick, create = false, openOnFocus = true }) {
  let items = [];
  let active = -1;
  const close = () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };
  const highlight = (index) => {
    active = index;
    [...list.children].forEach((option, n) => option.setAttribute("aria-selected", n === index));
    if (index >= 0) input.setAttribute("aria-activedescendant", list.children[index].id);
    else input.removeAttribute("aria-activedescendant");
  };
  const choose = (index) => { pick(items[index].value); close(); };
  const open = () => {
    const typed = input.value.trim();
    const query = fold(typed);
    const all = source();
    items = all.filter((v) => fold(v).includes(query))
      .sort((a, b) => fold(b).startsWith(query) - fold(a).startsWith(query))
      .map((value) => ({ value, label: value }));
    if (create && typed && !all.some((v) => fold(v) === query)) items.push({ value: typed, label: `Ajouter « ${typed} »`, create: true });
    list.replaceChildren(...items.map((item, index) => {
      const option = el("li", "combo-option" + (item.create ? " create" : ""), item.label);
      option.id = `${list.id}-${index}`;
      option.setAttribute("role", "option");
      option.addEventListener("click", () => choose(index));  // au relâcher : le doigt peut faire défiler la liste
      return option;
    }));
    list.hidden = items.length === 0;
    input.setAttribute("aria-expanded", String(!list.hidden));
    highlight(-1);
  };
  list.addEventListener("mousedown", (event) => event.preventDefault());  // garde le focus dans le champ
  input.addEventListener("input", open);
  if (openOnFocus) input.addEventListener("focus", open);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (list.hidden) open();
      highlight(event.key === "ArrowDown" ? Math.min(active + 1, items.length - 1) : Math.max(active - 1, -1));
    } else if (event.key === "Enter" && !list.hidden && active >= 0) {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape" && !list.hidden) {
      event.stopPropagation();
      close();
    }
  });
}

function formValues() {
  const form = $("wineForm").elements;
  const values = Object.fromEntries(FIELDS.map((f) => [f, form[f].value.trim()]));
  values.bottles = values.bottles === "" ? "" : Number(values.bottles);
  values.garde = values.garde === "" ? null : Number(values.garde);
  return values;
}

function updatePreview() {
  const { year, garde } = formValues();
  const show = /^\d{4}$/.test(year) && Number.isInteger(garde) && garde >= 1 && garde <= 100;
  $("gardePreview").hidden = !show;
  if (show) {
    const end = Number(year) + garde;
    $("gardePreview").textContent = `À boire jusqu'en ${end} (alerte au 30/06/${end})`;
  }
}

function openModal(wine = null) {
  if (!data || busy) return;
  toggleBreakdown(false);
  editing = wine;
  const form = $("wineForm");
  form.reset();
  $("typePicker").replaceChildren(...data.types.map((t) => {
    const option = el("label", "type-option");
    const input = el("input");
    Object.assign(input, { type: "radio", name: "type", value: t, required: true });
    const text = el("span");
    text.append(dot(typeColor(t)), t);
    option.append(input, text);
    return option;
  }));
  if (wine) for (const f of FIELDS) form.elements[f].value = wine[f] ?? "";
  else form.elements.bottles.value = 1;
  grapes = wine ? splitGrapes(wine.grape) : [];
  renderGrapes();
  $("modalTitle").textContent = wine ? wine.name : "Nouveau vin";
  $("submitBtn").textContent = wine ? "Enregistrer" : "Ajouter";
  $("formError").hidden = true;
  $("deleteZone").hidden = !wine;
  $("pairBtn").hidden = !wine;
  $("deleteBtn").hidden = false;
  $("deleteConfirm").hidden = true;
  updatePreview();
  hideToast();  // sinon il recouvre « Enregistrer » sur mobile
  $("modal").classList.add("open");
  $("modalSheet").focus({ preventScroll: true });  // pas sur un champ : n'ouvre pas le clavier Android
}

function closeModal() { $("modal").classList.remove("open"); }

const seenOf = (wine) => Object.fromEntries(FIELDS.map((f) => [f, wine[f]]));

function askDelete() {
  const w = editing;
  $("deleteText").textContent = `Supprimer définitivement « ${w.name} » (${w.year}) de ${WHERE} ?`
    + (w.bottles ? ` ${plural(w.bottles, "bouteille")} en stock ${w.bottles > 1 ? "seront perdues" : "sera perdue"}.` : "");
  $("deleteBtn").hidden = true;
  $("formError").hidden = true;
  $("deleteConfirm").hidden = false;
  $("deleteConfirm").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function confirmDelete() {
  const w = editing;
  write(() => store.remove(w.id, seenOf(w)), (result) => {
    closeModal();
    closeSeries();
    showToast(`Supprimé de ${WHERE} : ${result.name}`);
  }, (message) => {
    $("deleteConfirm").hidden = true;
    $("deleteBtn").hidden = false;
    $("formError").textContent = message;
    $("formError").hidden = false;
  });
}

function save(event) {
  event.preventDefault();
  addGrape($("f-grape-input").value);  // cépage tapé mais pas encore validé
  const fields = formValues();
  const refused = (message) => {
    $("formError").textContent = message;
    $("formError").hidden = false;
  };
  if (editing) {
    write(() => store.edit(editing.id, seenOf(editing), fields), (result) => {
      closeModal();
      closeSeries();
      showToast(result.changed ? `Fiche mise à jour : ${result.name}` : "Aucun changement");
    }, refused);
  } else {
    write(() => store.add(fields), (result) => {
      closeModal();
      if (result.id) setLastMove({ wine: null, name: result.name, steps: [{ id: result.id, delta: result.delta }], open: false });
      else closeSeries();
      showToast(result.created
        ? `Ajouté à ${LOCAL ? "votre cave" : "la feuille « Cave »"} : ${result.name} (${result.total} bt.)`
        : `Vin déjà présent : +${result.delta} (total ${result.total}). Sa fiche n'a pas été modifiée.`, Boolean(result.id));
    }, refused);
  }
}

// Ma cave : export / import. La validation complète du fichier a lieu avant toute écriture.
let importing = null; // contenu JSON du fichier choisi, en attente du choix « fusionner / remplacer »

function renderSettings() {
  const sheets = store.kind === "sheets";
  $("sourceText").textContent = !LOCAL ? `Cave dans Google Sheets : « ${sheetName} »`
    : sheets ? "Cave dans votre Google Sheets" : "Cave enregistrée sur ce téléphone";
  $("sourceZone").hidden = !LOCAL;
  for (const button of document.querySelectorAll("#sourceChoice button")) {
    button.setAttribute("aria-checked", String(button.dataset.source === store.kind));
  }
  $("sourceHint").textContent = sheets
    ? "Partagée avec vos proches et Gemini. La cave du téléphone est gardée à part : revenez-y à tout moment."
    : "Seulement sur cet appareil. Avec Google Sheets, la cave est partagée entre téléphones et pilotable avec Gemini.";
  $("sourceSetup").hidden = !sheets;
  $("shareBtn").hidden = !(sheets && isNative());
  const version = document.querySelector('meta[name="pikrat-version"]');
  $("versionText").textContent = `Pi-Krat ${version ? version.content : "(installation locale)"}`;
  $("alertsZone").hidden = !(LOCAL && isNative());
  const saved = alertSettings();
  $("alertsToggle").checked = !saved.off && !saved.refused;
  $("alertsHint").textContent = saved.refused
    ? "Autorisation refusée : activez pour la redemander (ou dans les réglages Android de Pi-Krat)."
    : "Le 30/06 de l'année de fin de garde, à 9 h, même appli fermée.";
}

async function toggleAlerts() {
  const on = $("alertsToggle").checked;
  const saved = alertSettings();
  delete saved.refused;
  if (on) delete saved.off; else saved.off = true;
  localStorage.setItem(ALERTS_KEY, JSON.stringify(saved));
  try {
    const ln = await plugin("LocalNotifications");
    if (on) {
      let permission = await ln.checkPermissions();
      if (permission.display !== "granted") permission = await ln.requestPermissions();
      if (permission.display !== "granted") {
        localStorage.setItem(ALERTS_KEY, JSON.stringify({ ...saved, refused: true }));
        renderSettings();
        return showToast("Notifications refusées par Android");
      }
      await runAlerts();
      showToast("Notifications de garde activées");
    } else {
      await cancelReminders(ln);
      showToast("Notifications de garde coupées");
    }
  } catch (error) {
    console.error("alertes", error);
  }
  renderSettings();
}

function toggleCellar(open) {
  if (open) renderSettings();
  $("cellarModal").classList.toggle("open", open);
  $("importConfirm").hidden = true;
  $("importError").hidden = true;
  $("importFile").value = "";
  importing = null;
  if (open) $("cellarSheet").focus({ preventScroll: true });
}

function importMessage(text) {
  hideToast();
  $("importConfirm").hidden = true;
  $("importError").textContent = text;
  $("importError").hidden = false;
}

// Dans l'APK, le fichier part par le menu Partager d'Android (Drive, mail, messagerie…) ;
// dans un navigateur, il est téléchargé.
async function shareFile(name, text) {
  const fs = await plugin("Filesystem");
  const { uri } = await fs.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" });
  try {
    await (await plugin("Share")).share({ title: "Ma cave Pi-Krat", files: [uri], dialogTitle: "Exporter ma cave" });
    return true;
  } catch (error) {
    if (/cancel/i.test(String(error && error.message))) return false;  // partage abandonné : pas une erreur
    throw error;
  }
}

function downloadFile(name, text) {
  const link = el("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return true;
}

async function exportCellar() {
  try {
    const file = await store.exportCave();
    const name = `pikrat-cave-${file.exported}.json`;
    const text = JSON.stringify(file, null, 2);
    if (await (isNative() ? shareFile(name, text) : downloadFile(name, text))) {
      showToast(`Cave exportée : ${plural(file.wines.length, "vin")}`);
    }
  } catch (error) {
    importMessage(error.payload ? error.payload.error : "Export impossible : réessayez.");
  }
}

async function chooseImport() {
  const file = $("importFile").files[0];
  if (!file || !data) return;
  $("importError").hidden = true;
  let wines;
  try {
    importing = JSON.parse(await file.text());
    wines = readImport(importing, data.today);
  } catch (error) {
    importing = null;
    return importMessage(error instanceof ImportError ? error.message : "Ce fichier n'est pas une cave Pi-Krat.");
  }
  const bottles = wines.reduce((sum, w) => sum + w.bottles, 0);
  const current = data.wines.length + data.problems.length;
  const skipped = Array.isArray(importing.problems) ? importing.problems.length : 0;  // réponse du serveur
  $("importText").textContent = `Ce fichier contient ${plural(wines.length, "vin")} (${plural(bottles, "bouteille")}).`
    + (skipped ? ` ${plural(skipped, "ligne")} à vérifier ne ${skipped > 1 ? "seront" : "sera"} pas importée${skipped > 1 ? "s" : ""}.` : "")
    + (current ? ` Votre cave en a ${current} : les ajouter, ou remplacer votre cave par ce fichier ?` : "");
  const choice = (label, mode, className) => {
    const button = el("button", className, label);
    button.type = "button";
    button.addEventListener("click", () => runImport(mode));
    return button;
  };
  $("importChoices").replaceChildren(...(current
    ? [choice("Ajouter à ma cave", "merge", "btn-primary"), choice(`Remplacer (${plural(current, "vin")} effacé${current > 1 ? "s" : ""})`, "replace", "btn-danger")]
    : [choice("Importer", "replace", "btn-primary")]));
  $("importConfirm").hidden = false;
}

function runImport(mode) {
  const file = importing;
  write(() => store.importCave(file, mode), (result) => {
    toggleCellar(false);
    setLastMove(null);
    showToast(`Import terminé : ${plural(result.added, "vin")} ajouté${result.added > 1 ? "s" : ""}`
      + (result.updated ? `, ${result.updated} complété${result.updated > 1 ? "s" : ""}` : ""));
  }, (message) => importMessage(message));
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#1d1b1e" : "#ebe6df";
  localStorage.setItem("theme", theme);
}

applyTheme(localStorage.getItem("theme") || "dark");
$("themeBtn").addEventListener("click", () =>
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-add], [data-close], [data-retry], [data-undo]");
  if (event.target === $("modal")) closeModal();
  if (!target) return;
  if (target.hasAttribute("data-add")) openModal();
  else if (target.hasAttribute("data-close")) closeModal();
  else if (target.hasAttribute("data-retry")) load();
  else undo();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") { closeModal(); toggleBreakdown(false); toggleAccords(false); toggleCellar(false); }
});
$("syncBtn").addEventListener("click", () => load());
$("cellarBtn").addEventListener("click", () => toggleCellar(true));
$("cellarModal").addEventListener("click", (event) => {
  if (event.target === $("cellarModal") || event.target.closest("[data-close-cellar]")) toggleCellar(false);
});
$("exportBtn").addEventListener("click", exportCellar);
$("alertsToggle").addEventListener("change", toggleAlerts);
$("importBtn").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", chooseImport);
// Le sélecteur de fichiers d'Android grise souvent les .json (type mal reconnu) : pas de filtre dans
// l'APK, le contenu est de toute façon vérifié avant import.
if (isNative()) $("importFile").removeAttribute("accept");
$("importZone").hidden = $("emptyImport").hidden = !store.importCave;
$("emptyImport").addEventListener("click", () => { toggleCellar(true); $("importFile").click(); });
$("breakdownBtn").addEventListener("click", () => toggleBreakdown(true));
$("accordsBtn").addEventListener("click", () => toggleAccords(true));
document.querySelector("[data-close-accords]").addEventListener("click", () => toggleAccords(false));
for (const tab of document.querySelectorAll("[data-accords-tab]")) {
  tab.addEventListener("click", () => { accordsTab = tab.dataset.accordsTab; renderAccords(); });
}
for (const b of document.querySelectorAll("[data-gout]")) {
  b.addEventListener("click", () => { accordsGout = b.dataset.gout; localStorage.setItem(GOUT_KEY, accordsGout); renderAccords(); });
}
setupCombo($("accordsInput"), $("accordsList"), {
  source: () => (accordsTab === "wine"
    ? data.wines.filter((w) => w.bottles > 0).map(wineLabel).sort((a, b) => a.localeCompare(b, "fr"))
    : Object.keys(PLATS).sort((a, b) => a.localeCompare(b, "fr"))),
  pick: (value) => {
    if (accordsTab === "wine") accordsWine = (data.wines.find((w) => wineLabel(w) === value) || {}).id ?? null;
    else accordsDish = value;
    renderAccords();
    $("accordsInput").blur();
  },
});
$("pairBtn").addEventListener("click", () => { const wine = editing; closeModal(); toggleAccords(true, wine); });
document.querySelector("[data-close-breakdown]").addEventListener("click", () => toggleBreakdown(false));
for (const step of document.querySelectorAll("[data-step]")) {
  step.addEventListener("click", () => {
    const input = $("f-bottles");
    input.value = Math.max(0, (Number(input.value) || 0) + Number(step.dataset.step));
  });
}
$("searchInput").addEventListener("input", () => { if (data) renderList(); });
$("wineForm").addEventListener("submit", save);
$("setupForm").addEventListener("submit", finishSetup);
$("setupKey").addEventListener("change", readSetupKey);
$("setupCopy").addEventListener("click", copySetupEmail);
$("deleteBtn").addEventListener("click", askDelete);
setupCombo($("f-region"), $("regionList"), {
  source: () => uniqueSorted([...REGIONS, ...(data ? data.wines.map((w) => w.region) : [])]),
  pick: (value) => { $("f-region").value = value; },
});
setupCombo($("f-grape-input"), $("grapeList"), {
  source: () => uniqueSorted([...GRAPES, ...(data ? data.wines.flatMap((w) => splitGrapes(w.grape)) : [])])
    .filter((g) => !grapes.some((chosen) => fold(chosen) === fold(g))),
  pick: addGrape,
  create: true,
  openOnFocus: false,  // sinon la liste masque « Enregistrer » après le retrait d'un cépage
});
$("f-grape-input").addEventListener("input", (event) => {
  const parts = event.target.value.split(/[,;]/);
  if (parts.length < 2) return;
  const rest = parts.pop();
  parts.forEach(addGrape);
  event.target.value = rest;
  event.target.dispatchEvent(new Event("input"));  // rafraîchit les suggestions
});
$("grapeField").addEventListener("click", (event) => { if (event.target === $("grapeField")) $("f-grape-input").focus(); });
$("f-grape-input").addEventListener("keydown", (event) => {
  const input = event.target;
  if (event.defaultPrevented) return;
  if (event.key === "Enter" && input.value.trim()) {
    event.preventDefault();
    addGrape(input.value);
    input.dispatchEvent(new Event("input"));  // rafraîchit les suggestions
  } else if (event.key === "Backspace" && !input.value && grapes.length) {
    grapes.pop();
    renderGrapes();
  }
});
$("deleteOk").addEventListener("click", confirmDelete);
$("deleteCancel").addEventListener("click", () => { $("deleteConfirm").hidden = true; $("deleteBtn").hidden = false; });
$("wineForm").addEventListener("input", updatePreview);
// Relit la feuille au retour sur l'appli (modifications de l'autre téléphone ou de Gemini).
// « focus » et « visibilitychange » arrivent ensemble : une seule lecture (quota Google).
// Pas pendant l'assistant : le réaffichage le refermerait (aller-retour vers la console Google).
const refresh = () => { if (!document.hidden && $("viewSetup").hidden && Date.now() - loadStarted > 3000) load(); };
document.addEventListener("visibilitychange", refresh);
window.addEventListener("focus", refresh);
setInterval(() => { if (data) $("syncTime").textContent = ago(syncedAt); }, 30000);
// Modifications de l'autre téléphone (ou de Gemini) visibles sans appuyer sur Synchro : relecture
// toutes les 15 s tant que l'appli est à l'écran, sauf pendant une saisie, l'assistant ou le partage.
// Sources Google Sheets et serveur seulement (bouton Synchro visible).
const POLL = 15000;
setInterval(() => {
  const busy = $("modal").classList.contains("open") || !$("viewSetup").hidden || !$("shareView").hidden;
  if (data && !busy && !document.hidden && !$("syncBtn").hidden && Date.now() - loadStarted >= POLL - 1000) load(true);
}, POLL);
$("setupBack").addEventListener("click", () => useSource("local"));
$("copyNo").addEventListener("click", () => load());
$("emptySheets").addEventListener("click", () => useSource("sheets"));  // feuille déjà configurée : on la reprend
$("sourceSetup").addEventListener("click", startSheetsSetup);
$("shareBtn").addEventListener("click", showShare);
$("shareClose").addEventListener("click", () => { $("shareView").hidden = true; $("shareQr").replaceChildren(); });
$("setupScan").addEventListener("click", scanShare);
for (const button of document.querySelectorAll("#sourceChoice button")) {
  button.addEventListener("click", () => { if (button.dataset.source !== store.kind) useSource(button.dataset.source); });
}

// --- Ce qui est ouvert à l'écran survit à un arrêt de l'appli en arrière-plan ---------------------
// Sur un téléphone, passer au navigateur peut faire arrêter l'appli par Android ; au retour, elle
// redémarre. On note ce qui était ouvert au moment de passer en arrière-plan, et on le rouvre.
const DRAFT_KEY = "pikrat-ecran";
const DRAFT_MAX_AGE = 2 * 60 * 60 * 1000;

function saveScreen() {
  const screen = { at: Date.now() };
  if ($("modal").classList.contains("open")) {
    const form = $("wineForm").elements;
    screen.wine = { id: editing ? editing.id : null, grapes, input: $("f-grape-input").value,
      values: Object.fromEntries(FIELDS.filter((f) => f !== "grape").map((f) => [f, form[f].value])) };
  }
  if ($("cellarModal").classList.contains("open")) screen.settings = true;
  if (!$("breakdown").hidden) screen.breakdown = breakdownTab;
  if (!$("viewSetup").hidden) {
    // La clé n'est gardée que dans l'appli (stockage privé), jamais dans l'installation locale.
    screen.setup = { sheet: $("setupSheet").value, key: LOCAL ? setupKey : null };
  }
  if (Object.keys(screen).length > 1) localStorage.setItem(DRAFT_KEY, JSON.stringify(screen));
  else localStorage.removeItem(DRAFT_KEY);
}

function restoreScreen() {
  const screen = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
  localStorage.removeItem(DRAFT_KEY);
  if (!screen || Date.now() - screen.at > DRAFT_MAX_AGE) return;
  if (screen.setup) {
    showSetup();
    $("setupSheet").value = screen.setup.sheet || "";
    if (screen.setup.key) {
      setupKey = screen.setup.key;
      $("setupEmail").value = setupKey.client_email;
      $("setupCopy").disabled = false;
    }
    return;
  }
  if (!data) return;
  if (screen.breakdown !== undefined) {
    breakdownTab = screen.breakdown;
    toggleBreakdown(true);
    renderBreakdown(data.wines.reduce((sum, w) => sum + w.bottles, 0));
  }
  if (screen.settings) toggleCellar(true);
  if (screen.wine) {
    const wine = screen.wine.id && data.wines.find((w) => w.id === screen.wine.id);
    if (screen.wine.id && !wine) return;  // vin supprimé ou modifié ailleurs entre-temps
    openModal(wine || null);
    const form = $("wineForm").elements;
    for (const [field, value] of Object.entries(screen.wine.values)) form[field].value = value;
    grapes = screen.wine.grapes || [];
    renderGrapes();
    $("f-grape-input").value = screen.wine.input || "";
    for (const radio of document.querySelectorAll('#typePicker input')) radio.checked = radio.value === screen.wine.values.type;
    updatePreview();
  }
}

document.addEventListener("visibilitychange", () => { if (document.hidden) saveScreen(); });
window.addEventListener("pagehide", saveScreen);

// --- Tuto de la première ouverture (appli) : 3 écrans, « Passer » à tout moment ------------------
const TUTO_KEY = "pikrat-tuto";

function showTuto(step) {
  const slides = document.querySelectorAll(".tuto-slide");
  if (step >= slides.length) {
    localStorage.setItem(TUTO_KEY, "vu");
    $("tutoView").hidden = true;
    return;
  }
  slides.forEach((slide, i) => { slide.hidden = i !== step; });
  document.querySelectorAll(".tuto-dots span").forEach((dot, i) => dot.classList.toggle("on", i === step));
  $("tutoView").setAttribute("aria-labelledby", `tutoTitle${step}`);
  $("tutoNext").textContent = step === slides.length - 1 ? "C'est parti" : "Suivant";
  $("tutoNext").onclick = () => showTuto(step + 1);
  $("tutoView").hidden = false;
}
$("tutoSkip").addEventListener("click", () => showTuto(Infinity));

async function start() {
  if (LOCAL) {
    try {
      store = await openStore();
    } catch (error) {
      console.error("source", error);  // réglage illisible : on reste sur la cave du téléphone
    }
  }
  applySourceTexts();
  await load();
  restoreScreen();
  if (LOCAL && !localStorage.getItem(TUTO_KEY)) showTuto(0);
}
start();
