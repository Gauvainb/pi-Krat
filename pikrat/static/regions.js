// Régions viticoles françaises de la carte (carte.js) et noms usuels qui y mènent.
// Tout le reste (hors France, ou nom non reconnu) compte dans « Autre ».
import { fold } from "./cellar.js";

export const OTHER = { key: "autre", label: "Autre" };

// [clé de carte.js, nom affiché, autres noms courants (appellations phares comprises)]
export const WINE_REGIONS = [
  ["alsace", "Alsace", []],
  ["champagne", "Champagne", []],
  ["lorraine", "Lorraine", ["Moselle", "Côtes de Toul"]],
  ["bourgogne", "Bourgogne", ["Burgundy", "Chablis", "Chablisien", "Mâconnais", "Côte de Beaune", "Côte de Nuits", "Côte chalonnaise"]],
  ["beaujolais", "Beaujolais", []],
  ["jura", "Jura", []],
  ["savoie", "Savoie", ["Savoie-Bugey"]],
  ["bugey", "Bugey", []],
  ["rhone", "Vallée du Rhône", ["Rhône", "Côtes du Rhône", "Côte du Rhône", "Rhône nord", "Rhône sud", "Rhône septentrional", "Rhône méridional"]],
  ["provence", "Provence", ["Côtes de Provence", "Bandol"]],
  ["corse", "Corse", ["Corsica"]],
  ["languedoc", "Languedoc", ["Languedoc-Roussillon"]],
  ["roussillon", "Roussillon", []],
  ["sud-ouest", "Sud-Ouest", ["South West", "Cahors", "Gaillac", "Madiran", "Jurançon", "Bergerac", "Gascogne", "Côtes de Gascogne"]],
  ["bordeaux", "Bordeaux", ["Bordelais", "Médoc", "Saint-Émilion", "Graves", "Sauternes", "Pessac-Léognan"]],
  ["loire", "Vallée de la Loire", ["Loire", "Val de Loire", "Centre-Loire", "Anjou", "Saumur", "Touraine", "Muscadet", "Nantais", "Sancerre"]],
].map(([key, label, aliases]) => ({ key, label, aliases }));

// Tirets, apostrophes et « Saint »/« St » comptent comme des espaces : « Sud Ouest » = « Sud-Ouest ».
const norm = (text) => fold(String(text).replace(/[-–'’]/g, " ").replace(/\bst\b/gi, "saint"));
const BY_NAME = new Map(WINE_REGIONS.flatMap((r) => [r.label, ...r.aliases].map((name) => [norm(name), r])));

/** Région de la carte pour un texte saisi, ou OTHER. */
export const regionOf = (text) => BY_NAME.get(norm(text)) ?? OTHER;
