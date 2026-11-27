import json
import tempfile
import threading
import unittest
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from pikrat import alerts
from pikrat.__main__ import alert_loop, webhook_url

from .helpers import TODAY, make, row


class Daily(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "alerts.json"
        self.state = alerts.AlertState(self.path)
        self.sent = []
        self.service, self.sheet = make(
            row(name="Proche", year=2021, garde=5),
            row(name="Dépassé", year=2018, garde=2),
            row(name="Plus tard", year=2022, garde=9),
            row(name="Vide", year=2018, garde=2, bottles=0),
            row(name="Sans année", year="NM", garde=2),
            row(name="Sans garde", garde=""),
            row(name="Cassé", year=2018, garde=2, bottles="?"),
        )

    def check(self, day, ok=True):
        def send(payload):
            self.sent.append(payload)
            return ok
        return alerts.run_daily_check(self.service, self.state, send, day)

    def test_one_grouped_message_with_only_the_relevant_wines(self):
        self.assertEqual(self.check(TODAY), 2)
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(self.sent[0]["title"], "Cave : 2 vin(s) à boire")
        self.assertEqual(self.sent[0]["message"].splitlines(), [
            "• Dépassé 2018 (Blanc), 3 bt : garde dépassée, fin 31/12/2020",
            "• Proche 2021 (Blanc), 3 bt : à boire, fin 31/12/2026",
        ])

    def test_each_wine_is_announced_once_even_after_restocking_or_restart(self):
        self.check(TODAY)
        self.sheet.data["Cave"][1][4] = 0
        self.check(date(2026, 11, 28))
        self.sheet.data["Cave"][1][4] = 12
        self.state = alerts.AlertState(self.path)  # redémarrage
        self.assertEqual(self.check(date(2026, 11, 29)), 0)
        self.assertEqual(self.check(date(2028, 1, 2)), 0)  # « dépassé » ne relance pas
        self.assertEqual(len(self.sent), 1)

    def test_a_changed_duration_announces_again(self):
        self.check(TODAY)
        self.sheet.data["Cave"][1][6] = 4
        self.assertEqual(self.check(date(2026, 11, 28)), 1)

    def test_starts_on_the_30th_of_june(self):
        self.service, _ = make(row(name="Pile", year=2022, garde=5), today=date(2027, 6, 29))
        self.assertEqual(self.check(date(2027, 6, 29)), 0)
        self.service.today = lambda: date(2027, 6, 30)
        self.assertEqual(self.check(date(2027, 6, 30)), 1)

    def test_only_one_check_per_day(self):
        self.check(TODAY)
        self.sheet.data["Cave"].append(row(name="Ajouté après", year=2018, garde=2))
        self.assertIsNone(self.check(TODAY))
        self.assertEqual(self.check(date(2026, 11, 28)), 1)

    def test_failed_delivery_marks_nothing_and_is_retried(self):
        self.assertIsNone(self.check(TODAY, ok=False))
        self.assertEqual(self.state.load(), {"sent": {}, "last_run": None})
        self.assertEqual(self.check(TODAY), 2)

    def test_corrupt_or_unwritable_state_sends_nothing(self):
        self.path.write_text("{pas du json")
        with self.assertRaises(ValueError):
            self.check(TODAY)
        self.state = alerts.AlertState(self.path.parent / "absent" / "alerts.json")
        with self.assertRaises(OSError):
            self.check(TODAY)
        self.assertEqual(self.sent, [])

    def test_loop_waits_for_the_configured_hour(self):
        stop = threading.Event()
        stop.set()  # un seul passage
        for hour, expected in ((8, False), (9, True)):
            alert_loop(stop, self.service, self.state, "http://127.0.0.1:1/x",
                       lambda: datetime(2026, 11, 27, hour), 9)
            self.assertEqual(self.path.exists(), expected)


class Webhook(unittest.TestCase):
    def test_posts_json_and_never_logs_the_secret_address(self):
        received = []

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                received.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
                self.send_response(200 if self.path.endswith("secret-ok") else 500)
                self.end_headers()

            def log_message(self, *args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_port}/api/webhook/"
        self.assertTrue(alerts.post_webhook(base + "secret-ok", {"message": "à boire"}))
        with self.assertLogs("pikrat.alerts") as logs:
            self.assertFalse(alerts.post_webhook(base + "secret-ko", {}))
            self.assertFalse(alerts.post_webhook("http://127.0.0.1:1/secret-down", {}))
        self.assertEqual(received[0], {"message": "à boire"})
        self.assertNotIn("secret", "\n".join(logs.output))

    def test_secret_file(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "url"
            path.write_text("\n")
            self.assertIsNone(webhook_url(str(path)))
            path.write_text("http://ha.local:8123/api/webhook/abc\n")
            self.assertEqual(webhook_url(str(path)), "http://ha.local:8123/api/webhook/abc")
            path.write_text("pas une adresse")
            with self.assertRaises(SystemExit):
                webhook_url(str(path))
        self.assertIsNone(webhook_url(None))


if __name__ == "__main__":
    unittest.main()
