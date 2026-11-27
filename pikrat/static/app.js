"use strict";
// Aucune donnée de la feuille n'est injectée en HTML : tout passe par textContent.

const $ = (id) => document.getElementById(id);
const SLUGS = {
  "Blanc": "blanc", "Rouge": "rouge", "Rosé": "rose", "Champagne": "champagne",
  "Champagne rosé": "champagne-rose", "Effervescent": "effervescent",
  "Effervescent rosé": "effervescent-rose", "Moelleux / liquoreux": "doux",
  "Orange": "orange", "Fortifié": "fortifie", "Autre": "autre",
};
const FIELDS = ["name", "type", "region", "year", "bottles", "grape", "garde"];

let data = null;          // dernier instantané reçu ; null tant que la feuille n'est pas lisible
let syncedAt = null;
let sheetName = "Pi-Krat";
let filter = "all";
let editing = null;       // vin tel qu'affiché à l'ouverture du formulaire
let busy = false;         // une écriture à la fois depuis cet appareil
let loadSequence = 0;
let loadStarted = 0;
let toastTimer = null;
const ignored = new Set();
let lastMove = JSON.parse(sessionStorage.getItem("lastMove") || "null");  // mouvement de CET appareil

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const fold = (value) => String(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

async function api(method, path, body) {
  const options = { method, cache: "no-store" };
  if (body !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error || "erreur");
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

async function load() {
  const sequence = ++loadSequence;
  loadStarted = Date.now();
  try {
    const snapshot = await api("GET", "/api/wines");
    if (sequence !== loadSequence) return;
    data = snapshot;
    sheetName = snapshot.sheet_name;
    syncedAt = Date.now();
    render();
  } catch (error) {
    if (sequence !== loadSequence) return;
    showError(error.payload);
  }
}

function showError(payload) {
  data = null;
  if (payload && payload.sheet_name) sheetName = payload.sheet_name;
  const headers = payload && payload.state === "bad_headers";
  $("errorBanner").hidden = false;
  $("errorBannerText").textContent =
    `⚠️ Fichier « ${sheetName} » (onglet Cave) ${headers ? "incomplet" : "injoignable"} : écriture bloquée`;
  $("errorTitle").textContent = headers ? "Écriture bloquée" : `Fichier « ${sheetName} » inaccessible`;
  $("errorText").textContent = headers
    ? `Feuille « ${sheetName} » : ${payload.error}. Rien n'est modifié tant que la feuille n'est pas corrigée.`
    : `Impossible de joindre la feuille Google Sheets « ${sheetName} ». Veuillez vérifier la connexion ou les autorisations.`;
  $("errorLast").textContent = syncedAt ? `Dernière synchronisation réussie : ${ago(syncedAt)}` : "";
  $("sheetsStatus").classList.add("offline");
  $("sheetsStatusText").textContent = "Sheets : Inaccessible (Écriture bloquée)";
  for (const id of ["statsCard", "breakdown", "historyBar", "viewList", "fabAdd"]) $(id).hidden = true;
  $("viewEmpty").classList.remove("active");
  $("viewError").classList.add("active");
  hideToast();
  closeModal();
}

function ago(time) {
  const minutes = Math.floor((Date.now() - time) / 60000);
  return minutes < 1 ? "à l'instant" : `il y a ${minutes} min`;
}

function render() {
  const wines = data.wines;
  const empty = wines.length === 0 && data.problems.length === 0;
  $("errorBanner").hidden = true;
  $("viewError").classList.remove("active");
  $("sheetsStatus").classList.remove("offline");
  $("sheetsStatusText").textContent = `Google Sheets : « ${sheetName} » (onglet Cave)`;
  $("viewEmpty").classList.toggle("active", empty);
  $("emptyTitle").textContent = `Votre fichier « ${sheetName} » (onglet Cave) est vierge`;
  $("viewList").hidden = empty;
  $("statsCard").hidden = empty;
  $("breakdown").hidden = empty;
  $("fabAdd").hidden = empty;
  renderHistory(empty);

  const total = wines.reduce((sum, w) => sum + w.bottles, 0);
  const out = wines.filter((w) => w.bottles === 0).length;
  $("totalCount").textContent = total;
  $("totalLabel").textContent = total > 1 ? "bouteilles" : "bouteille";
  $("statsMeta").textContent = plural(wines.length, "référence") + " " + (wines.length > 1 ? "répertoriées" : "répertoriée")
    + (out ? ` (dont ${out} ${out > 1 ? "épuisées" : "épuisée"} à 0)` : "")
    + (data.problems.length ? ` · ${plural(data.problems.length, "ligne")} à vérifier, non comptée${data.problems.length > 1 ? "s" : ""}` : "");
  $("syncTime").textContent = `Synchro : ${ago(syncedAt)}`;
  renderChips(total);
  renderBreakdown(total);
  renderProblems();
  renderList();
}

function renderHistory(hide) {
  $("historyBar").hidden = hide || !lastMove;
  if (lastMove) $("historyText").textContent = lastMove.label;
}

function renderChips(total) {
  const alerts = data.wines.filter((w) => w.alert && w.alert.status !== "ok").length;
  const chips = [["all", "Tous", total], ["alert", "🚨 À boire", alerts]];
  for (const type of data.types) {
    chips.push([type, type, data.wines.filter((w) => w.type === type).reduce((s, w) => s + w.bottles, 0)]);
  }
  const box = $("filterChips");
  const scroll = box.scrollLeft;
  box.replaceChildren(...chips.map(([key, label, count]) => {
    const chip = el("button", "chip" + (key === "alert" ? " alert-chip" : "") + (key === filter ? " active" : ""));
    chip.type = "button";
    chip.setAttribute("aria-pressed", key === filter);
    if (SLUGS[key]) chip.append(el("span", `type-dot dot-${SLUGS[key]}`));
    chip.append(label + " ", el("span", "chip-count", `(${count})`));
    chip.addEventListener("click", () => { filter = key; renderChips(total); renderList(); });
    return chip;
  }));
  box.scrollLeft = scroll;
}

// Totaux par type, région et millésime, calculés sur les vins en stock.
const BREAKDOWNS = [["Par type", (w) => w.type], ["Par région", (w) => w.region], ["Par millésime", (w) => String(w.year)]];

function renderBreakdown(total) {
  $("breakdownBody").replaceChildren(...BREAKDOWNS.map(([title, key]) => {
    const counts = new Map();
    for (const w of data.wines) if (w.bottles > 0) counts.set(key(w), (counts.get(key(w)) || 0) + w.bottles);
    const group = el("div", "breakdown-group");
    group.append(el("h3", "breakdown-title", title));
    for (const [label, count] of [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"))) {
      const line = el("div", "breakdown-row");
      const bar = el("span", "breakdown-bar");
      bar.style.width = `${Math.round((count / total) * 100)}%`;
      line.append(el("span", "breakdown-label", label), el("span", "breakdown-count", count), bar);
      group.append(line);
    }
    return group;
  }));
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
    if (filter === "alert" && !(w.alert && w.alert.status !== "ok")) return false;
    if (filter !== "all" && filter !== "alert" && w.type !== filter) return false;
    const text = fold([w.name, w.type, w.region, w.year, w.grape].join(" "));
    return terms.every((term) => text.includes(term));
  });
  $("wineList").replaceChildren(...shown.map(card));
  $("listEmpty").hidden = shown.length > 0 || data.wines.length === 0;
}

function gardeBadge(wine) {
  if (!wine.alert) return null;
  const { status, end_year: end } = wine.alert;
  if (status === "soon") return el("span", "garde-badge garde-soon", `⏰ À boire (Garde ${wine.garde} ans • fin ${end})`);
  if (status === "expired") return el("span", "garde-badge garde-expired", `⚠️ Garde dépassée (${wine.garde} ans • fin ${end})`);
  return el("span", "garde-badge garde-ok", `Garde : ${wine.garde} ans (${end})`);
}

function card(wine) {
  const root = el("div", "wine-card" + (wine.bottles === 0 ? " empty-stock" : ""));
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
  const badge = gardeBadge(wine);
  if (badge) header.append(badge);
  if (wine.bottles === 0) header.append(el("span", "out-stock-pill", "Épuisé (0 bt.)"));
  const footer = el("div", "wine-footer");
  const type = el("span", `type-badge type-${SLUGS[wine.type]}`);
  type.append(el("span", "type-dot"), wine.type);
  footer.append(type);
  if (wine.grape) footer.append(el("span", "cepage-tag", wine.grape));
  info.append(header, el("div", "wine-name", wine.name), footer);

  const stepper = el("div", "stepper");
  const button = (text, delta, label) => {
    const node = el("button", "stepper-btn", text);
    node.type = "button";
    node.setAttribute("aria-label", `${label} ${wine.name} ${wine.year}`);
    node.disabled = busy || (delta < 0 && wine.bottles === 0);
    node.addEventListener("click", () => move(wine, delta));
    return node;
  };
  stepper.append(
    button("−", -1, "Retirer une bouteille de"),
    el("span", "stepper-val" + (wine.bottles === 0 ? " zero" : ""), wine.bottles),
    button("+", 1, "Ajouter une bouteille de"),
  );
  root.append(info, stepper);
  return root;
}

function setLastMove(move) {
  lastMove = move;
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
  $("submitBtn").disabled = true;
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
    $("submitBtn").disabled = false;
    if (data) renderList();
  }
  await load();
}

const signed = (delta) => (delta > 0 ? `+${delta}` : `−${-delta}`);

function move(wine, delta) {
  write(() => api("PATCH", `/api/wines/${wine.id}/delta`, { delta }), (result) => {
    setLastMove({ id: result.id, label: `${signed(delta)} ${result.name}` });
    showToast(`${signed(delta)} ${result.name} (${delta > 0 ? "Total" : "Reste"} : ${result.total})`, true);
  });
}

function undo() {
  if (!lastMove) return;
  const { id } = lastMove;
  write(() => api("POST", `/api/movements/${id}/undo`, {}), (result) => {
    setLastMove(null);
    showToast(`Annulé : ${result.name}, ${result.total} bouteille(s)`);
  }, (message, error) => {
    if (error.status === 404) setLastMove(null);
    showToast(message);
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
    $("gardePreview").textContent = `Fin de garde : 31/12/${end} (alerte au 30/06/${end})`;
  }
}

function openModal(wine = null) {
  if (!data || busy) return;
  editing = wine;
  const form = $("wineForm");
  form.reset();
  form.elements.type.replaceChildren(...data.types.map((t) => new Option(t, t)));
  if (wine) for (const f of FIELDS) form.elements[f].value = wine[f] ?? "";
  else form.elements.bottles.value = 1;
  $("modalTitle").textContent = wine ? "Modifier la bouteille" : "Ajouter une bouteille";
  $("submitBtn").textContent = wine ? "Mettre à jour dans Sheets" : "Enregistrer dans Sheets";
  $("formError").hidden = true;
  updatePreview();
  hideToast();  // sinon il recouvre « Enregistrer » sur mobile
  $("modal").classList.add("open");
  form.elements.name.focus();
}

function closeModal() { $("modal").classList.remove("open"); }

function save(event) {
  event.preventDefault();
  const fields = formValues();
  const refused = (message) => {
    $("formError").textContent = message;
    $("formError").hidden = false;
  };
  if (editing) {
    const seen = Object.fromEntries(FIELDS.map((f) => [f, editing[f]]));
    write(() => api("PUT", `/api/wines/${editing.id}`, { seen, fields }), (result) => {
      closeModal();
      showToast(result.changed ? `Fiche mise à jour : ${result.name}` : "Aucun changement");
    }, refused);
  } else {
    write(() => api("POST", "/api/wines", fields), (result) => {
      closeModal();
      if (result.id) setLastMove({ id: result.id, label: `${signed(result.delta)} ${result.name}` });
      showToast(result.created
        ? `Ajouté à la feuille « Cave » : ${result.name} (${result.total} bt.)`
        : `Vin déjà présent : +${result.delta} (total ${result.total}). Sa fiche n'a pas été modifiée.`, Boolean(result.id));
    }, refused);
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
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
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeModal(); });
$("syncBtn").addEventListener("click", load);
$("searchInput").addEventListener("input", () => { if (data) renderList(); });
$("wineForm").addEventListener("submit", save);
$("wineForm").addEventListener("input", updatePreview);
// Relit la feuille au retour sur l'appli (modifications de l'autre téléphone ou de Gemini).
// « focus » et « visibilitychange » arrivent ensemble : une seule lecture (quota Google).
const refresh = () => { if (!document.hidden && Date.now() - loadStarted > 3000) load(); };
document.addEventListener("visibilitychange", refresh);
window.addEventListener("focus", refresh);
setInterval(() => { if (data) $("syncTime").textContent = `Synchro : ${ago(syncedAt)}`; }, 30000);
load();
