// Source « installation locale » : la cave Google Sheets, lue et écrite par le serveur Pi-Krat.
// Mêmes fonctions et mêmes réponses que store-local.js.
import { exportCave } from "./cellar.js";

/** Appel JSON au serveur. Erreur : `status` HTTP et `payload` (corps JSON) si le serveur a répondu. */
export async function api(method, path, body) {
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

export function serverStore() {
  return {
    kind: "server",
    load: () => api("GET", "/api/wines"),
    add: (fields) => api("POST", "/api/wines", fields),
    move: (id, delta) => api("PATCH", `/api/wines/${id}/delta`, { delta }),
    edit: (id, seen, fields) => api("PUT", `/api/wines/${id}`, { seen, fields }),
    remove: (id, seen) => api("DELETE", `/api/wines/${id}`, { seen }),
    undo: (movement) => api("POST", `/api/movements/${movement}/undo`, {}),
    setup: (body) => api("POST", "/api/setup", body),
    exportCave: async () => exportCave(await api("GET", "/api/wines")),
    /** `data` : contenu JSON du fichier ; le serveur le valide en entier avant d'écrire dans la feuille. */
    importCave: (data, mode) => api("POST", "/api/import", { data, mode }),
  };
}
