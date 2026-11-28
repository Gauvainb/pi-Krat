import http.client
import json
import threading
import unittest

from pikrat.server import make_server

from .helpers import HEADER, fields, make, row


class Api(unittest.TestCase):
    def setUp(self):
        self.service, self.sheet = make(row(bottles=2), row(name="Cassé", bottles="?"))
        self.server = make_server(("127.0.0.1", 0), self.service,
                                  ["127.0.0.1", "cave.example.ts.net"], "Pi-Krat")
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def call(self, method, path, body=None, headers=None, raw=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        self.addCleanup(connection.close)
        headers = dict(headers or {})
        if body is not None:
            raw = json.dumps(body).encode()
            headers.setdefault("Content-Type", "application/json")
        connection.request(method, path, body=raw, headers=headers)
        response = connection.getresponse()
        data = response.read()
        if response.getheader("Content-Type", "").startswith("application/json"):
            data = json.loads(data)
        return response.status, data, response

    def wine(self):
        return self.call("GET", "/api/wines")[1]["wines"][0]

    def test_snapshot(self):
        status, data, _ = self.call("GET", "/api/wines")
        self.assertEqual(status, 200)
        self.assertEqual(data["wines"][0]["alert"], {"status": "ok", "end_year": 2027})
        self.assertEqual((data["problems"][0]["row"], data["sheet_name"], len(data["types"])), (3, "Pi-Krat", 11))

    def test_add_move_edit_undo(self):
        wine_id = self.wine()["id"]
        status, data, _ = self.call("PATCH", f"/api/wines/{wine_id}/delta", {"delta": -1})
        self.assertEqual((status, data["result"]["total"]), (200, 1))
        status, undone, _ = self.call("POST", f"/api/movements/{data['result']['id']}/undo", {})
        self.assertEqual((status, undone["result"]["total"]), (200, 2))
        status, added, _ = self.call("POST", "/api/wines", fields(name="Nouveau"))
        self.assertEqual((status, added["result"]["created"]), (200, True))
        seen = {k: self.wine()[k] for k in fields()}
        status, _, _ = self.call("PUT", f"/api/wines/{wine_id}", {"seen": seen, "fields": {**seen, "bottles": 8}})
        self.assertEqual((status, self.sheet.data["Cave"][1][4]), (200, 8))

    def test_errors(self):
        wine_id = self.wine()["id"]
        delta = f"/api/wines/{wine_id}/delta"
        self.assertEqual(self.call("PATCH", delta, {"delta": -5})[0], 409)
        self.assertEqual(self.call("POST", "/api/wines", fields(year="x"))[0], 400)
        self.assertEqual(self.call("PUT", f"/api/wines/{wine_id}", {"fields": 1})[0], 400)
        self.assertEqual(self.call("PATCH", f"/api/wines/{'0' * 20}/delta", {"delta": 1})[0], 404)
        for raw in (b"{", b"[1]", b"x" * 20000):
            try:
                status = self.call("PATCH", delta, raw=raw, headers={"Content-Type": "application/json"})[0]
            except ConnectionError:  # corps trop gros : coupure acceptée
                continue
            self.assertEqual(status, 400)
        self.sheet.down = True
        status, data, _ = self.call("GET", "/api/wines")
        self.assertEqual((status, data["state"]), (503, "unreachable"))
        self.assertNotIn("simulée", json.dumps(data, ensure_ascii=False))
        self.assertEqual(self.call("PATCH", delta, {"delta": 1})[0], 503)
        self.assertEqual(self.sheet.writes, 0)

    def test_import_accepts_a_large_file_and_refuses_an_invalid_one(self):
        wines = [fields(name=f"Vin {i}", bottles=1) for i in range(400)]  # bien plus de 16 Ko
        data = {"format": "pikrat-cave", "version": 1, "wines": wines}
        status, result, _ = self.call("POST", "/api/import", {"data": data, "mode": "merge"})
        self.assertEqual((status, result["result"]["added"]), (200, 400))
        status, result, _ = self.call("POST", "/api/import", {"data": {"wines": [{}]}, "mode": "merge"})
        self.assertEqual((status, result["state"]), (400, "refused"))
        self.assertEqual(self.call("POST", "/api/wines", {"x": "y" * 20000})[0], 400)  # limite inchangée ailleurs

    def test_bad_headers(self):
        self.sheet.data["Cave"][0] = HEADER[1:]
        status, data, _ = self.call("GET", "/api/wines")
        self.assertEqual((status, data["state"]), (409, "bad_headers"))
        self.assertIn("Nom", data["error"])

    def test_only_known_hosts(self):
        for host, expected in (("evil.example", 421), ("cave.example.ts.net", 200), ("127.0.0.1:99", 200)):
            self.assertEqual(self.call("GET", "/api/wines", headers={"Host": host})[0], expected, host)
        wine_id = self.wine()["id"]
        self.assertEqual(self.call("PATCH", f"/api/wines/{wine_id}/delta", {"delta": 1},
                                   headers={"Host": "evil.example"})[0], 421)
        self.assertEqual(self.sheet.writes, 0)

    def test_writes_need_json_so_other_sites_cannot_forge_them(self):
        wine_id = self.wine()["id"]
        status = self.call("POST", "/api/wines", raw=json.dumps(fields()).encode(),
                           headers={"Content-Type": "text/plain"})[0]
        self.assertEqual(status, 415)
        self.assertEqual(self.call("GET", f"/api/wines/{wine_id}/delta")[0], 404)
        self.assertEqual(self.sheet.writes, 0)

    def test_static_files_only(self):
        for path, expected in (("/", 200), ("/app.js", 200), ("/style.css", 200), ("/inter.woff2", 200), ("/healthz", 200),
                               ("/../server.py", 404), ("/static/app.js", 404), ("/%2e%2e/__main__.py", 404)):
            status, _, response = self.call("GET", path)
            self.assertEqual(status, expected, path)
        self.assertIn("default-src 'self'", self.call("GET", "/")[2].getheader("Content-Security-Policy"))

    def test_a_client_leaving_early_is_not_an_internal_error(self):
        class Gone:
            def write(self, data):
                raise BrokenPipeError

        handler = self.server.RequestHandlerClass.__new__(self.server.RequestHandlerClass)
        handler.wfile, handler.client_address = Gone(), ("127.0.0.1", 0)
        handler.request_version, handler.requestline, handler.command = "HTTP/1.1", "GET /api/wines HTTP/1.1", "GET"
        with self.assertLogs("pikrat.server", "INFO") as logs:
            handler._guard(lambda: {"ok": True})
        self.assertTrue(handler.close_connection)
        self.assertFalse([line for line in logs.output if line.startswith("ERROR")], logs.output)


if __name__ == "__main__":
    unittest.main()


class StaticModules(unittest.TestCase):
    def test_every_module_imported_by_the_interface_is_served(self):
        import re
        from pikrat.server import FILES, STATIC
        served = {path.lstrip("/") for path in FILES}
        imported = {name for f in STATIC.glob("*.js") for name in re.findall(r'from "\./([\w.-]+\.js)"', f.read_text())}
        self.assertEqual(imported - served, set())
