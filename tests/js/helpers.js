// Données de test communes, équivalent de tests/helpers.py.
import { COLUMNS } from "../../pikrat/static/cellar.js";

export const TODAY = "2026-11-27";
export const HEADER = Object.values(COLUMNS);

export const row = ({ name = "Chablis", type = "Blanc", region = "Bourgogne", year = 2022, bottles = 3,
  grape = "Chardonnay", garde = 5 } = {}) => [name, type, region, year, bottles, grape, garde];

export const fields = (changes = {}) => ({
  name: "Chablis", type: "Blanc", region: "Bourgogne", year: "2022", bottles: 3, grape: "Chardonnay", garde: 5,
  ...changes,
});
