// Faux Google (jeton + API Sheets v4) en mémoire, pour tester google.js sans réseau : il comprend
// exactement les requêtes que google.js envoie. Utilisable par node --test et par Playwright (route).
export function fakeGoogle({ tabs = { "Feuille 1": [] }, sheetId = "1".repeat(30), shared = true, apiEnabled = true } = {}) {
  const state = { tabs: structuredClone(tabs), ids: {}, calls: [], tokens: 0, down: false, shared, apiEnabled, sheetId };
  let next = 0;
  for (const title of Object.keys(state.tabs)) state.ids[title] = next++;
  const json = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const titleOf = (id) => Object.keys(state.ids).find((t) => state.ids[t] === id);
  const unquote = (rangeText) => {
    const [tab, cells] = decodeURIComponent(rangeText).split("!");
    return { tab: tab.slice(1, -1).replace(/''/g, "'"), cells };
  };
  const cellValue = (c) => (c && c.userEnteredValue ? (c.userEnteredValue.numberValue ?? c.userEnteredValue.stringValue) : "");
  const put = (tab, r, c, v) => {
    const rows = state.tabs[tab];
    while (rows.length <= r) rows.push([]);
    while (rows[r].length <= c) rows[r].push("");
    rows[r][c] = v;
  };
  const trim = (tab) => {
    const rows = state.tabs[tab];
    for (const row of rows) while (row.length && (row[row.length - 1] === "" || row[row.length - 1] === undefined)) row.pop();
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
  };
  async function handler(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const u = new URL(url);
    state.calls.push([method, u.pathname + u.search]);
    if (state.down) throw new TypeError("Failed to fetch");
    if (u.host === "oauth2.googleapis.com") {
      state.tokens++;
      return json(200, { access_token: `jeton-${state.tokens}`, expires_in: 3600 });
    }
    if (!state.apiEnabled) return json(403, { error: { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } });
    const prefix = `/v4/spreadsheets/${state.sheetId}`;
    if (!u.pathname.startsWith(prefix)) return json(404, { error: { status: "NOT_FOUND" } });
    if (!state.shared) return json(403, { error: { status: "PERMISSION_DENIED" } });
    const path = u.pathname.slice(prefix.length);
    const body = options.body ? JSON.parse(options.body) : null;
    if (method === "GET" && path === "") {
      return json(200, { sheets: Object.keys(state.tabs).map((title) => ({ properties: { title, sheetId: state.ids[title] } })) });
    }
    if (method === "GET" && path.startsWith("/values/")) {
      const { tab } = unquote(path.slice(8));
      if (!(tab in state.tabs)) return json(400, { error: { status: "INVALID_ARGUMENT" } });
      trim(tab);
      return json(200, state.tabs[tab].length ? { values: structuredClone(state.tabs[tab]) } : {});
    }
    if (method === "PUT" && path.startsWith("/values/")) {
      const { tab } = unquote(path.slice(8));
      body.values[0].forEach((v, c) => put(tab, 0, c, v));
      return json(200, {});
    }
    if (method === "POST" && path === "/values:batchUpdate") {
      for (const item of body.data) {
        const { tab, cells } = unquote(encodeURIComponent(item.range));
        const [, letters, row] = cells.match(/^([A-Z]+)(\d+)$/);
        const col = [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        put(tab, Number(row) - 1, col, item.values[0][0]);
      }
      return json(200, {});
    }
    if (method === "POST" && path === ":batchUpdate") {
      for (const request of body.requests) {
        if (request.addSheet) { const t = request.addSheet.properties.title; state.tabs[t] = []; state.ids[t] = next++; }
        if (request.appendCells) {
          const tab = titleOf(request.appendCells.sheetId); trim(tab);
          for (const row of request.appendCells.rows) state.tabs[tab].push(row.values.map(cellValue));
        }
        if (request.deleteDimension) { const r = request.deleteDimension.range; state.tabs[titleOf(r.sheetId)].splice(r.startIndex, 1); }
        if (request.updateCells && request.updateCells.start) {
          const s = request.updateCells.start;
          request.updateCells.rows.forEach((row, i) => row.values.forEach((v, j) => put(titleOf(s.sheetId), s.rowIndex + i, s.columnIndex + j, cellValue(v))));
        }
        if (request.updateCells && request.updateCells.range) {
          const r = request.updateCells.range; const tab = titleOf(r.sheetId);
          for (let i = r.startRowIndex; i < r.endRowIndex; i++) for (let j = r.startColumnIndex; j < r.endColumnIndex; j++) {
            const row = request.updateCells.rows[i - r.startRowIndex];
            put(tab, i, j, row ? cellValue(row.values[j - r.startColumnIndex]) : "");
          }
        }
      }
      return json(200, {});
    }
    return json(400, { error: { status: "UNSUPPORTED", message: `${method} ${path}` } });
  }
  return { state, fetch: handler };
}
