import json
import os
import stat
import tempfile
import threading
import unittest
from pathlib import Path

from pikrat import cellar, setup
from pikrat.server import make_server
from pikrat.service import Refused
from pikrat.sheets import FakeSheet, SheetUnavailable

from .helpers import TODAY, fields
from .test_server import Api

ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-"
KEY = {"type": "service_account", "client_email": "pikrat@projet.iam.gserviceaccount.com",
       "private_key": "-----BEGIN PRIVATE KEY-----\nxx\n-----END PRIVATE KEY-----\n"}
URL = f"https://docs.google.com/spreadsheets/d/{ID}/edit#gid=0"


class Parsing(unittest.TestCase):
    def test_sheet_id(self):
        self.assertEqual(setup.sheet_id(URL), ID)
        self.assertEqual(setup.sheet_id(f"  {ID} "), ID)
        for bad in ("", "https://example.com", None, "abc"):
            with self.assertRaises(Refused):
                setup.sheet_id(bad)

    def test_check_key(self):
        setup.check_key(KEY)
        for bad in (None, [], {**KEY, "type": "authorized_user"}, {**KEY, "private_key": "x"}):
            with self.assertRaises(Refused):
                setup.check_key(bad)

    def test_explain(self):
        disabled = SheetUnavailable("x", 403, '{"reason": "SERVICE_DISABLED"}')
        self.assertIn("API", setup.explain(disabled))
        self.assertIn("partagée", setup.explain(SheetUnavailable("x", 403, "PERMISSION_DENIED")))
        self.assertIn("introuvable", setup.explain(SheetUnavailable("x", 404)))
        self.assertIn("clé", setup.explain(SheetUnavailable("RefreshError pendant l'appel")))


class Install(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.sheet = FakeSheet()

    def install(self, **body):
        return setup.install({"key": KEY, "sheet": URL, **body}, self.dir,
                             lambda *_: self.sheet, lambda: TODAY)

    def test_empty_sheet_is_prepared_and_saved(self):
        service, spreadsheet_id = self.install()
        self.assertEqual(spreadsheet_id, ID)
        self.assertEqual(self.sheet.data[cellar.TAB], [list(cellar.COLUMNS.values())])
        self.assertEqual(setup.saved(self.dir), (ID, str(self.dir / setup.KEY_FILE)))
        self.assertEqual(json.loads((self.dir / setup.KEY_FILE).read_text()), KEY)
        for name in (setup.KEY_FILE, setup.CONFIG_FILE):
            self.assertEqual(stat.S_IMODE(os.stat(self.dir / name).st_mode), 0o600)
        self.assertEqual(service.load().rows, ())

    def test_nothing_saved_on_failure(self):
        self.sheet.down = True
        with self.assertRaises(Refused):
            self.install()
        self.sheet = FakeSheet({"Notes": [["courses"]]})  # feuille déjà utilisée
        with self.assertRaises(Refused):
            self.install()
        with self.assertRaises(Refused):
            self.install(key={"type": "service_account"})
        self.assertEqual(list(self.dir.iterdir()), [])
        self.assertIsNone(setup.saved(self.dir))


class SetupApi(unittest.TestCase):
    """Serveur démarré sans réglages : seule l'installation est possible, puis la cave normale."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.sheet = FakeSheet()

        def finish(body):
            return setup.install(body, self.dir, lambda *_: self.sheet, lambda: TODAY)[0], "url"

        self.server = make_server(("127.0.0.1", 0), None, ["127.0.0.1"], "Pi-Krat", setup=finish)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    call = Api.call

    def test_setup_flow(self):
        self.assertEqual(self.call("GET", "/api/wines")[1]["state"], "setup")
        self.assertEqual(self.call("POST", "/api/wines", fields())[1]["state"], "setup")
        status, data, _ = self.call("POST", "/api/setup", {"key": KEY, "sheet": "pas une adresse"})
        self.assertEqual((status, data["state"]), (400, "refused"))
        self.assertEqual(self.call("POST", "/api/setup", {"key": KEY, "sheet": URL})[0], 200)
        status, data, _ = self.call("GET", "/api/wines")
        self.assertEqual((status, data["wines"], data["sheet_url"]), (200, [], "url"))
        self.assertEqual(self.call("POST", "/api/wines", fields())[0], 200)
        self.assertEqual(self.call("POST", "/api/setup", {"key": KEY, "sheet": URL})[0], 409)
        self.assertNotIn(b"PRIVATE", json.dumps(self.call("GET", "/api/wines")[1]).encode())
