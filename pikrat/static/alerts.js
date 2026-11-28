// Alertes de garde sur le téléphone : mêmes règles que pikrat/alerts.py (une fois par vin et par
// échéance, un message groupé), mais sans serveur. À chaque lecture de la cave, l'appli calcule :
//  - ce qu'il faut annoncer tout de suite (échéance atteinte, jamais annoncée) ;
//  - les rappels à confier à Android, à 9 h les jours où des vins arrivent à échéance (le 30/06 de
//    l'année de fin de garde). Android les affiche même appli fermée.
// L'état (`sent` : déjà annoncés, `scheduled` : confiés à Android) est gardé sur l'appareil.

export const HOUR = 9;
const MAX_LINES = 8;
const MAX_REMINDERS = 50;  // Android limite le nombre d'alarmes d'une appli ; les suivants au prochain passage

const keyOf = (wine) => `${wine.id}:${wine.alert.end_year}`;
const alertDay = (endYear) => `${endYear}-06-30`;
const dayId = (day) => Number(day.replace(/-/g, ""));  // identifiant stable : un rappel par jour

/** Texte de la notification (comme le message Home Assistant du serveur). */
export function notification(items) {
  const lines = items
    .slice()
    .sort((a, b) => a.alert.end_year - b.alert.end_year || a.name.localeCompare(b.name, "fr"))
    .map((w) => `• ${w.name} ${w.year} (${w.type}), ${w.bottles} bt : `
      + `${w.alert.status === "expired" ? "garde dépassée" : "à boire"}, fin 31/12/${w.alert.end_year}`);
  const more = lines.length > MAX_LINES ? [`… et ${lines.length - MAX_LINES} autre(s)`] : [];
  return {
    title: `Cave : ${items.length} vin${items.length > 1 ? "s" : ""} à boire`,
    body: lines.slice(0, MAX_LINES).concat(more).join("\n"),
  };
}

/**
 * Plan des alertes. `wines` : vins de l'instantané (avec `alert`), `now` : Date, `state` : { sent, scheduled }.
 * Retourne { immediate: [vins] | [], reminders: [{ day, id, wines }], state }.
 */
export function planAlerts(wines, now, state = {}) {
  const sent = { ...(state.sent || {}) };
  const scheduled = state.scheduled || {};
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const reminderTime = (day) => new Date(`${day}T${String(HOUR).padStart(2, "0")}:00:00`);
  const immediate = [];
  const byDay = new Map();
  const nextScheduled = {};
  for (const wine of wines) {
    if (!wine.alert) continue;  // épuisé, non millésimé ou sans garde
    const key = keyOf(wine);
    if (sent[key]) continue;
    const day = alertDay(wine.alert.end_year);
    const at = reminderTime(day);
    if (wine.alert.status !== "ok" && at <= now) {
      // Échéance atteinte : déjà affichée par Android si elle lui avait été confiée, sinon tout de suite.
      if (scheduled[key] && reminderTime(scheduled[key]) <= now) sent[key] = scheduled[key];
      else immediate.push(wine);
      continue;
    }
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(wine);
    nextScheduled[key] = day;
  }
  for (const wine of immediate) sent[keyOf(wine)] = today;
  const reminders = [...byDay].sort(([a], [b]) => a.localeCompare(b)).slice(0, MAX_REMINDERS)
    .map(([day, items]) => ({ day, id: dayId(day), at: reminderTime(day), wines: items }));
  for (const key of Object.keys(nextScheduled)) {
    if (!reminders.some((r) => r.day === nextScheduled[key])) delete nextScheduled[key];
  }
  return { immediate, reminders, todayId: dayId(today), state: { sent, scheduled: nextScheduled } };
}
