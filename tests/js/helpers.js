// Données de test communes, équivalent de tests/helpers.py.
import { COLUMNS } from "../../pikrat/static/cellar.js";
import { CellarService, SheetUnavailable } from "../../pikrat/static/service.js";

export const TODAY = "2026-11-27";
export const HEADER = Object.values(COLUMNS);

export const row = ({ name = "Chablis", type = "Blanc", region = "Bourgogne", year = 2022, bottles = 3,
  grape = "Chardonnay", garde = 5 } = {}) => [name, type, region, year, bottles, grape, garde];

export const fields = (changes = {}) => ({
  name: "Chablis", type: "Blanc", region: "Bourgogne", year: "2022", bottles: 3, grape: "Chardonnay", garde: 5,
  ...changes,
});

/** Feuille en mémoire pour les tests, équivalent de FakeSheet (pikrat/sheets.py). */
export class FakeSheet {
  constructor(tabs = { "Feuille 1": [] }) {
    this.data = structuredClone(tabs);
    this.down = false;
    this.writes = 0;
    this.slow = 0; // ms d'attente sur chaque lecture : élargit la fenêtre lecture -> écriture
  }

  check() {
    if (this.down) throw new SheetUnavailable("panne simulée");
  }

  async tabs() {
    this.check();
    return Object.keys(this.data);
  }

  async values(tab) {
    this.check();
    if (!(tab in this.data)) throw new SheetUnavailable("onglet inconnu");
    const result = structuredClone(this.data[tab]);
    if (this.slow) await new Promise((resolve) => setTimeout(resolve, this.slow));
    return result;
  }

  async addTab(tab) { this.check(); this.writes++; this.data[tab] = []; }
  async writeHeader(tab, titles) { this.check(); this.writes++; this.data[tab].splice(0, 1, [...titles]); }

  async writeCells(tab, cells) {
    this.check();
    this.writes++;
    for (const [row, column, value] of cells) {
      const line = this.data[tab][row - 1];
      while (line.length <= column) line.push("");
      line[column] = value;
    }
  }

  async appendRow(tab, values) { this.check(); this.writes++; this.data[tab].push([...values]); }
  async deleteRow(tab, row) { this.check(); this.writes++; this.data[tab].splice(row - 1, 1); }
  async importRows(tab, cells, rows) {
    this.check();
    this.writes++;
    for (const [row, column, value] of cells) {
      const line = this.data[tab][row - 1];
      while (line.length <= column) line.push("");
      line[column] = value;
    }
    this.data[tab].push(...structuredClone(rows));
  }

  async replaceAll(tab, values) { this.check(); this.writes++; this.data[tab] = structuredClone(values); }
}

export function make(rows = [], header = HEADER) {
  const sheet = new FakeSheet({ Cave: [[...header], ...rows.map((r) => [...r])] });
  return { service: new CellarService(sheet, () => TODAY), sheet };
}
