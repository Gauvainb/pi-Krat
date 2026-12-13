"""Serveur HTTP : API JSON et fichiers statiques. Pas d'authentification : l'accès est limité
au réseau privé (voir README). Deux gardes au bord : liste des noms d'hôte acceptés (contre le
« DNS rebinding ») et écritures en application/json seulement (contre un site tiers)."""
import json
import logging
import re
import threading
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import cellar
from .service import MissingTab, Refused
from .sheets import SheetUnavailable

log = logging.getLogger("pikrat.server")
STATIC = Path(__file__).parent / "static"
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/boot.js": ("boot.js", "text/javascript; charset=utf-8"),
    "/cellar.js": ("cellar.js", "text/javascript; charset=utf-8"),
    "/service.js": ("service.js", "text/javascript; charset=utf-8"),
    "/store-local.js": ("store-local.js", "text/javascript; charset=utf-8"),
    "/store-server.js": ("store-server.js", "text/javascript; charset=utf-8"),
    "/regions.js": ("regions.js", "text/javascript; charset=utf-8"),
    "/carte.js": ("carte.js", "text/javascript; charset=utf-8"),
    "/native.js": ("native.js", "text/javascript; charset=utf-8"),
    "/accords.js": ("accords.js", "text/javascript; charset=utf-8"),
    "/accords-base.js": ("accords-base.js", "text/javascript; charset=utf-8"),
    "/alerts.js": ("alerts.js", "text/javascript; charset=utf-8"),
    "/google.js": ("google.js", "text/javascript; charset=utf-8"),
    "/share.js": ("share.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/cormorant.woff2": ("cormorant.woff2", "font/woff2"),
    "/inter.woff2": ("inter.woff2", "font/woff2"),
}
MAX_BODY = 16 * 1024
MAX_IMPORT_BODY = 4 * 1024 * 1024  # un fichier de cave : jusqu'à 5 000 vins
ROUTES = (
    ("POST", re.compile(r"/api/wines"), "add"),
    ("PATCH", re.compile(r"/api/wines/([0-9a-f]{20})/delta"), "move"),
    ("PUT", re.compile(r"/api/wines/([0-9a-f]{20})"), "edit"),
    ("DELETE", re.compile(r"/api/wines/([0-9a-f]{20})"), "delete"),
    ("POST", re.compile(r"/api/movements/([0-9a-f]{16})/undo"), "undo"),
    ("POST", re.compile(r"/api/setup"), "setup"),
    ("POST", re.compile(r"/api/import"), "import"),
)


def snapshot(service, sheet_name, sheet_url):
    sheet = service.load()
    today = service.today()
    wines = []
    for row in sheet.rows:
        wine = row.wine
        garde = cellar.garde_of(wine, today)
        wines.append({
            "id": wine.id, "row": row.number, "name": wine.name, "type": wine.type,
            "region": wine.region, "year": wine.year, "bottles": wine.bottles,
            "grape": wine.grape, "garde": wine.garde,
            "alert": None if garde is None else {"status": garde.status, "end_year": garde.end_year},
        })
    return {
        "sheet_name": sheet_name, "sheet_url": sheet_url, "today": today.isoformat(),
        "types": list(cellar.TYPES), "wines": wines,
        "problems": [{"row": p.number, "reasons": list(p.reasons), "raw": list(p.raw)}
                     for p in sheet.problems],
    }


def make_server(address, service, allowed_hosts, sheet_name, sheet_url=None, setup=None):
    """`service` None : mode installation, `setup(corps) -> (service, sheet_url)` le termine."""
    allowed = {h.strip().lower() for h in allowed_hosts if h.strip()}
    live = {"service": service, "sheet_url": sheet_url}
    setup_lock = threading.Lock()

    def finish_setup(body):
        with setup_lock:
            if live["service"] is not None or setup is None:
                raise Refused("Pi-Krat est déjà configuré.", 409)
            live["service"], live["sheet_url"] = setup(body)
        log.info("installation terminée")
        return {"ok": True}

    class Handler(BaseHTTPRequestHandler):
        server_version = "pikrat"
        sys_version = ""
        timeout = 30

        def log_message(self, fmt, *args):
            log.info("%s %s", self.address_string(), fmt % args)

        def _send(self, code, body, content_type):
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; "
                             "base-uri 'none'; form-action 'self'")
            try:
                self.end_headers()
                self.wfile.write(body)
            except ConnectionError:  # page fermée ou rechargée avant la fin : rien à signaler
                self.close_connection = True
                log.info("%s a fermé la connexion avant la réponse", self.address_string())

        def _json(self, code, payload):
            self._send(code, json.dumps(payload, ensure_ascii=False).encode(), "application/json; charset=utf-8")

        def _host_allowed(self):
            host = (self.headers.get("Host") or "").lower()
            host = host[1:host.find("]")] if host.startswith("[") else host.split(":")[0]
            if host in allowed:
                return True
            self._json(HTTPStatus.MISDIRECTED_REQUEST, {"error": "nom d'hôte non autorisé"})
            return False

        def _guard(self, action):
            """Traduit les erreurs métier en réponses ; rien d'interne ne fuit vers le client."""
            try:
                self._json(200, action())
            except Refused as error:
                self._json(error.code, {"state": "refused", "error": str(error)})
            except cellar.HeaderError as error:
                self._json(409, {"state": "bad_headers", "sheet_name": sheet_name, "error": str(error)})
            except MissingTab as error:
                self._json(409, {"state": "bad_headers", "sheet_name": sheet_name, "error": str(error)})
            except SheetUnavailable as error:
                log.warning("feuille inaccessible : %s", error)
                self._json(503, {"state": "unreachable", "sheet_name": sheet_name, "error": "feuille inaccessible"})
            except Exception:
                log.exception("erreur interne")
                self._json(500, {"state": "unreachable", "sheet_name": sheet_name, "error": "erreur interne"})

        def do_GET(self):
            path = self.path.split("?", 1)[0]
            if path == "/healthz":  # sans donnée ; la sonde du conteneur ne dépend pas d'ALLOWED_HOSTS
                return self._json(200, {"ok": True})
            if not self._host_allowed():
                return
            if path == "/api/wines":
                if live["service"] is None:
                    return self._json(409, {"state": "setup", "sheet_name": sheet_name, "error": "à configurer"})
                self._guard(lambda: snapshot(live["service"], sheet_name, live["sheet_url"]))
            elif path in FILES:
                name, content_type = FILES[path]
                self._send(200, (STATIC / name).read_bytes(), content_type)
            else:
                self._json(404, {"error": "introuvable"})

        def _write(self):
            length = self.headers.get("Content-Length", "")
            length = int(length) if length.isdigit() and len(length) < 9 else -1
            # Le corps est lu avant tout refus, sinon la fermeture coupe la réponse côté client.
            limit = MAX_IMPORT_BODY if self.path == "/api/import" else MAX_BODY
            raw = self.rfile.read(length) if 0 <= length <= limit else None
            if not self._host_allowed():
                return
            for method, pattern, name in ROUTES:
                match = pattern.fullmatch(self.path)
                if method == self.command and match:
                    break
            else:
                return self._json(404, {"error": "introuvable"})
            if self.headers.get_content_type() != "application/json":
                return self._json(415, {"error": "application/json attendu"})
            try:
                if raw is None:
                    raise ValueError
                body = json.loads(raw or b"{}")
                if not isinstance(body, dict):
                    raise ValueError
            except (ValueError, RecursionError):
                return self._json(400, {"state": "refused", "error": "requête illisible"})

            def part(key):
                value = body.get(key)
                if not isinstance(value, dict):
                    raise Refused("requête incomplète", 400)
                return value

            if name == "setup":
                return self._guard(lambda: finish_setup(body))
            service = live["service"]
            if service is None:
                return self._json(409, {"state": "setup", "error": "Pi-Krat n'est pas encore configuré"})
            actions = {
                "add": lambda: service.add(body),
                "move": lambda: service.move(match.group(1), body.get("delta")),
                "edit": lambda: service.edit(match.group(1), part("seen"), part("fields")),
                "undo": lambda: service.undo(match.group(1)),
                "delete": lambda: service.delete(match.group(1), part("seen")),
                "import": lambda: service.import_file(body.get("data"), body.get("mode")),
            }
            self._guard(lambda: {"result": actions[name]()})

        do_POST = do_PATCH = do_PUT = do_DELETE = _write

    server = ThreadingHTTPServer(address, Handler)
    server.daemon_threads = True
    return server
