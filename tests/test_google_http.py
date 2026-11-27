"""Bout en bout avec la vraie bibliothèque google-auth/requests contre une fausse API locale.

Vérifie que les requêtes réellement émises aboutissent aux bonnes cellules. La fausse API
reproduit la documentation, pas Google : aucun appel externe. Ignoré sans google-auth.
"""
import json
import re
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, unquote, urlsplit

from pikrat.service import CellarService
from pikrat.sheets import GoogleSheet

from .helpers import HEADER, TODAY, fields

try:
    from google.auth.credentials import AnonymousCredentials
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account  # noqa: F401  (import utilisé en production)
except ImportError:
    AuthorizedSession = None


class FakeApi(BaseHTTPRequestHandler):
    tabs = None  # {titre: lignes}

    def log_message(self, *args):
        pass

    def handle_any(self):
        url = urlsplit(self.path)
        path = unquote(url.path).removeprefix("/v4/spreadsheets/ID")
        query = parse_qs(url.query)
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length)) if length else None
        titles = list(self.tabs)

        def cell(reference):
            title, letters, number = re.fullmatch(r"'(.*)'!([A-Z]+)(\d+)(?::[A-Z]+\d+)?", reference).groups()
            column = 0
            for letter in letters:
                column = column * 26 + ord(letter) - 64
            return self.tabs[title], int(number) - 1, column - 1

        def put(reference, values):
            rows, r, c = cell(reference)
            while len(rows) <= r:
                rows.append([])
            rows[r].extend([""] * (c + len(values) - len(rows[r])))
            rows[r][c:c + len(values)] = values

        result = {}
        if self.command == "GET" and path == "":
            result = {"sheets": [{"properties": {"title": t, "sheetId": i}} for i, t in enumerate(titles)]}
        elif self.command == "GET":
            assert query == {"valueRenderOption": ["FORMULA"]}
            rows = self.tabs[path.removeprefix("/values/").strip("'")]
            result = {"values": rows} if rows else {}
        elif self.command == "PUT":
            assert query == {"valueInputOption": ["RAW"]}
            put(path.removeprefix("/values/"), body["values"][0])
        elif path == "/values:batchUpdate":
            assert body["valueInputOption"] == "RAW"
            for item in body["data"]:
                put(item["range"], item["values"][0])
        elif path == ":batchUpdate":
            for request in body["requests"]:
                if "addSheet" in request:
                    self.tabs[request["addSheet"]["properties"]["title"]] = []
                else:
                    append = request["appendCells"]
                    self.tabs[titles[append["sheetId"]]].append(
                        [next(iter(v["userEnteredValue"].values())) if v else "" for v in append["rows"][0]["values"]])
        payload = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = do_PUT = handle_any


@unittest.skipUnless(AuthorizedSession, "google-auth non installé")
class EndToEnd(unittest.TestCase):
    def test_empty_file_then_add_move_edit(self):
        FakeApi.tabs = {"Feuille 1": []}
        server = HTTPServer(("127.0.0.1", 0), FakeApi)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        session = AuthorizedSession(AnonymousCredentials())
        self.addCleanup(session.close)
        sheet = GoogleSheet("ID", session)
        sheet.base = f"http://127.0.0.1:{server.server_port}/v4/spreadsheets/ID"
        service = CellarService(sheet, lambda: TODAY)

        service.add(fields(bottles=2, grape="", garde=None))
        wine_id = service.load().rows[0].wine.id
        service.move(wine_id, 3)
        seen = fields(bottles=5, grape="", garde=None)
        service.edit(wine_id, seen, {**seen, "grape": "Chardonnay", "garde": 5})

        self.assertEqual(FakeApi.tabs["Cave"],
                         [HEADER, ["Chablis", "Blanc", "Bourgogne", 2022, 5, "Chardonnay", 5]])
        self.assertEqual(FakeApi.tabs["Feuille 1"], [])


if __name__ == "__main__":
    unittest.main()
