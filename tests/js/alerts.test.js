// PK-2.4 : alertes de garde sur le téléphone (mêmes règles que pikrat/alerts.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { notification, planAlerts } from "../../pikrat/static/alerts.js";

const wine = (id, endYear, status, extra = {}) => ({
  id, name: id, year: endYear - 5, type: "Rouge", bottles: 2, alert: { status, end_year: endYear }, ...extra,
});
const at = (text) => new Date(text);

test("échéance atteinte et jamais annoncée : tout de suite, une seule fois", () => {
  const wines = [wine("Dépassé", 2020, "expired"), wine("Proche", 2026, "soon"), wine("Plus tard", 2031, "ok"),
    { ...wine("Épuisé", 2020, "expired"), alert: null }];
  const first = planAlerts(wines, at("2026-11-27T12:00:00"));
  assert.deepEqual(first.immediate.map((w) => w.name), ["Dépassé", "Proche"]);
  assert.deepEqual(first.reminders.map((r) => [r.day, r.id, r.wines.map((w) => w.name)]), [["2031-06-30", 20310630, ["Plus tard"]]]);
  const again = planAlerts(wines, at("2026-11-28T12:00:00"), first.state);
  assert.deepEqual(again.immediate, []);
  assert.deepEqual(planAlerts(wines, at("2028-01-02T12:00:00"), again.state).immediate, []);  // « dépassé » ne relance pas
});

test("rappels groupés par jour, à 9 h, et pas de double annonce quand Android l'a déjà affiché", () => {
  const wines = [wine("A", 2027, "ok"), wine("B", 2027, "ok"), wine("C", 2028, "ok")];
  const plan = planAlerts(wines, at("2026-11-27T12:00:00"));
  assert.deepEqual(plan.reminders.map((r) => [r.day, r.wines.length, r.at.getHours()]), [["2027-06-30", 2, 9], ["2028-06-30", 1, 9]]);
  // l'appli est rouverte après le rappel du 30/06/2027 : A et B sont « à boire », déjà annoncés par Android
  const later = [wine("A", 2027, "soon"), wine("B", 2027, "soon"), wine("C", 2028, "ok")];
  const after = planAlerts(later, at("2027-07-02T12:00:00"), plan.state);
  assert.deepEqual(after.immediate, []);
  assert.deepEqual(after.reminders.map((r) => r.day), ["2028-06-30"]);
});

test("le jour même avant 9 h : rappel à 9 h, pas d'annonce immédiate", () => {
  const plan = planAlerts([wine("A", 2027, "soon")], at("2027-06-30T07:00:00"));
  assert.deepEqual([plan.immediate.length, plan.reminders[0].day], [0, "2027-06-30"]);
});

test("une durée de garde modifiée annonce de nouveau", () => {
  const first = planAlerts([wine("A", 2025, "expired")], at("2026-11-27T12:00:00"));
  assert.equal(planAlerts([wine("A", 2026, "soon")], at("2026-11-28T12:00:00"), first.state).immediate.length, 1);
});

test("texte : titre au pluriel, une ligne par vin triée par échéance, plafonné", () => {
  const text = notification([wine("Proche", 2026, "soon"), wine("Dépassé", 2020, "expired")]);
  assert.equal(text.title, "Cave : 2 vins à boire");
  assert.deepEqual(text.body.split("\n"), ["• Dépassé 2015 (Rouge), 2 bt : garde dépassée, fin 31/12/2020",
    "• Proche 2021 (Rouge), 2 bt : à boire, fin 31/12/2026"]);
  const many = notification(Array.from({ length: 12 }, (_, i) => wine(`V${i}`, 2026, "soon")));
  assert.match(many.body, /… et 4 autre\(s\)$/);
});
