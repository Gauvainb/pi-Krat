"""Accès à la feuille. Deux implémentations de la même petite interface :

tabs() -> {titre: sheetId}      values(titre) -> [[cellules]]
add_tab(titre)                  write_header(titre, [textes])
write_cells(titre, [(ligne, colonne, valeur)])   append_row(titre, [valeurs])
import_rows(titre, cellules, [lignes])   replace_all(titre, [lignes])   (import, une seule requête)
"""
import copy
from urllib.parse import quote

API = "https://sheets.googleapis.com/v4/spreadsheets"
SCOPE = "https://www.googleapis.com/auth/spreadsheets"
TIMEOUT = 15


class SheetUnavailable(Exception):
    """Réseau, droits, API désactivée, quota : la feuille ne répond pas.

    `status` : code HTTP de Google (None hors réponse) ; `detail` : début du corps de la réponse.
    """

    def __init__(self, message, status=None, detail=""):
        super().__init__(message)
        self.status = status
        self.detail = detail


def column_letter(index):
    letters = ""
    index += 1
    while index:
        index, remainder = divmod(index - 1, 26)
        letters = chr(65 + remainder) + letters
    return letters


def a1(tab, cells=""):
    quoted = "'" + tab.replace("'", "''") + "'"
    return f"{quoted}!{cells}" if cells else quoted


class GoogleSheet:
    """API Google Sheets v4 avec un compte de service.

    Le texte est toujours écrit tel quel (RAW / stringValue) : jamais interprété comme formule.
    """

    def __init__(self, spreadsheet_id, session):
        self.base = f"{API}/{quote(spreadsheet_id, safe='')}"
        self.session = session

    @classmethod
    def from_key_file(cls, spreadsheet_id, key_file):
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account

        credentials = service_account.Credentials.from_service_account_file(key_file, scopes=[SCOPE])
        return cls(spreadsheet_id, AuthorizedSession(credentials))

    @classmethod
    def from_key_info(cls, spreadsheet_id, key):
        """Clé déjà lue (dict). ValueError si elle n'est pas une clé de compte de service valide."""
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account

        credentials = service_account.Credentials.from_service_account_info(key, scopes=[SCOPE])
        return cls(spreadsheet_id, AuthorizedSession(credentials))

    def _call(self, method, path, **kwargs):
        try:
            response = self.session.request(method, self.base + path, timeout=TIMEOUT, **kwargs)
            if response.status_code != 200:
                raise SheetUnavailable(f"réponse HTTP {response.status_code} de l'API Sheets",
                                       response.status_code, response.text[:2000])
            return response.json()
        except SheetUnavailable:
            raise
        except Exception as error:  # frontière réseau / authentification
            raise SheetUnavailable(f"{type(error).__name__} pendant l'appel à l'API Sheets") from error

    def tabs(self):
        data = self._call("GET", "", params={"fields": "sheets.properties(sheetId,title)"})
        return {s["properties"]["title"]: s["properties"]["sheetId"] for s in data.get("sheets", [])}

    def values(self, tab):
        # FORMULA : une formule saisie dans une cellule reste visible comme telle (ligne « à vérifier »).
        data = self._call("GET", f"/values/{quote(a1(tab), safe='')}",
                          params={"valueRenderOption": "FORMULA"})
        return data.get("values", [])

    def add_tab(self, tab):
        self._call("POST", ":batchUpdate",
                   json={"requests": [{"addSheet": {"properties": {"title": tab}}}]})

    def write_header(self, tab, titles):
        target = a1(tab, f"A1:{column_letter(len(titles) - 1)}1")
        self._call("PUT", f"/values/{quote(target, safe='')}",
                   params={"valueInputOption": "RAW"}, json={"values": [titles]})

    def write_cells(self, tab, cells):
        data = [{"range": a1(tab, f"{column_letter(c)}{r}"), "values": [[v]]} for r, c, v in cells]
        self._call("POST", "/values:batchUpdate", json={"valueInputOption": "RAW", "data": data})

    @staticmethod
    def _cell(value):
        if value is None or value == "":
            return {}
        kind = "numberValue" if isinstance(value, int) else "stringValue"
        return {"userEnteredValue": {kind: value}}

    def append_row(self, tab, values):
        # appendCells écrit après la dernière ligne remplie : n'écrase rien, ne dépend pas
        # de la détection de « tableau » de values.append.
        request = {"appendCells": {"sheetId": self.tabs()[tab], "fields": "userEnteredValue",
                                   "rows": [{"values": [self._cell(v) for v in values]}]}}
        self._call("POST", ":batchUpdate", json={"requests": [request]})

    def import_rows(self, tab, cells, rows):
        """Cellules modifiées et lignes ajoutées en UNE requête : Google l'applique en entier ou pas du tout."""
        sheet_id = self.tabs()[tab]
        requests = [{"updateCells": {"start": {"sheetId": sheet_id, "rowIndex": r - 1, "columnIndex": c},
                                     "fields": "userEnteredValue", "rows": [{"values": [self._cell(v)]}]}}
                    for r, c, v in cells]
        if rows:
            requests.append({"appendCells": {"sheetId": sheet_id, "fields": "userEnteredValue",
                                             "rows": [{"values": [self._cell(v) for v in line]} for line in rows]}})
        if requests:
            self._call("POST", ":batchUpdate", json={"requests": requests})

    def replace_all(self, tab, values, old_height, width):
        """Remplace tout l'onglet en UNE requête ; le reste de l'ancienne zone est vidé."""
        request = {"updateCells": {
            "range": {"sheetId": self.tabs()[tab], "startRowIndex": 0, "endRowIndex": max(old_height, len(values)),
                      "startColumnIndex": 0, "endColumnIndex": width},
            "fields": "userEnteredValue",
            "rows": [{"values": [self._cell(v) for v in line]} for line in values]}}
        self._call("POST", ":batchUpdate", json={"requests": [request]})

    def delete_row(self, tab, row):
        request = {"deleteDimension": {"range": {"sheetId": self.tabs()[tab], "dimension": "ROWS",
                                                 "startIndex": row - 1, "endIndex": row}}}
        self._call("POST", ":batchUpdate", json={"requests": [request]})


class FakeSheet:
    """Feuille en mémoire pour les tests et l'aperçu local."""

    def __init__(self, tabs=None):
        self.data = copy.deepcopy(tabs if tabs is not None else {"Feuille 1": []})
        self.down = False
        self.writes = 0

    def _check(self):
        if self.down:
            raise SheetUnavailable("panne simulée")

    def tabs(self):
        self._check()
        return {title: index for index, title in enumerate(self.data)}

    def values(self, tab):
        self._check()
        if tab not in self.data:
            raise SheetUnavailable("onglet inconnu")  # Google répond une erreur dans ce cas
        return copy.deepcopy(self.data[tab])

    def add_tab(self, tab):
        self._check()
        self.writes += 1
        self.data[tab] = []

    def write_header(self, tab, titles):
        self._check()
        self.writes += 1
        self.data[tab][:1] = [list(titles)]

    def write_cells(self, tab, cells):
        self._check()
        self.writes += 1
        for row, column, value in cells:
            line = self.data[tab][row - 1]
            line.extend([""] * (column + 1 - len(line)))
            line[column] = value

    def append_row(self, tab, values):
        self._check()
        self.writes += 1
        rows = self.data[tab]
        while rows and all(v in ("", None) for v in rows[-1]):
            rows.pop()
        rows.append(list(values))

    def delete_row(self, tab, row):
        self._check()
        self.writes += 1
        del self.data[tab][row - 1]

    def import_rows(self, tab, cells, rows):
        self._check()
        self.writes += 1
        for row, column, value in cells:
            line = self.data[tab][row - 1]
            line.extend([""] * (column + 1 - len(line)))
            line[column] = value
        self.data[tab].extend(list(line) for line in rows)

    def replace_all(self, tab, values, old_height, width):
        self._check()
        self.writes += 1
        self.data[tab] = [list(line) for line in values]
