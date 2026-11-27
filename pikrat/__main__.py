"""Point d'entrée de production. Configuration par variables d'environnement (voir README)."""
import logging
import os
import signal
import sys
import threading
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from . import alerts
from .server import make_server
from .service import CellarService
from .sheets import GoogleSheet

log = logging.getLogger("pikrat")
CHECK_EVERY = 15 * 60


def webhook_url(path):
    """Contenu du fichier secret ; None (alertes coupées) si non configuré ou vide."""
    if not path:
        return None
    url = Path(path).read_text(encoding="utf-8").strip()
    if not url:
        return None
    if not url.startswith(("http://", "https://")):
        raise SystemExit("Le fichier du webhook doit contenir une adresse http(s).")
    return url


def alert_loop(stop, service, state, url, now, hour):
    while True:
        moment = now()
        if moment.hour >= hour:
            try:
                count = alerts.run_daily_check(service, state, lambda p: alerts.post_webhook(url, p), moment.date())
                if count is not None:
                    log.info("contrôle de garde fait : %d vin(s) signalé(s)", count)
            except Exception as error:  # le serveur web doit survivre à un contrôle raté
                log.warning("contrôle de garde impossible (%s)", type(error).__name__)
        if stop.wait(CHECK_EVERY):
            return


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    env = os.environ
    try:
        spreadsheet_id = env["SPREADSHEET_ID"]
        key_file = env["GOOGLE_KEY_FILE"]
    except KeyError as missing:
        sys.exit(f"Variable d'environnement obligatoire absente : {missing.args[0]}")
    zone = ZoneInfo(env.get("TZ", "Europe/Paris"))

    def now():
        return datetime.now(zone)

    service = CellarService(GoogleSheet.from_key_file(spreadsheet_id, key_file), lambda: now().date())
    server = make_server(
        (env.get("BIND", "0.0.0.0"), int(env.get("PORT", "8080"))),
        service,
        env.get("ALLOWED_HOSTS", "localhost,127.0.0.1").split(","),
        env.get("SHEET_NAME", "Pi-Krat"),
        f"https://docs.google.com/spreadsheets/d/{spreadsheet_id}/edit",
    )
    stop = threading.Event()
    url = webhook_url(env.get("HA_WEBHOOK_URL_FILE"))
    if url:
        state = alerts.AlertState(env.get("STATE_FILE", "/data/alerts.json"))
        threading.Thread(target=alert_loop, daemon=True,
                         args=(stop, service, state, url, now, int(env.get("ALERT_HOUR", "9")))).start()
    else:
        log.info("webhook Home Assistant non configuré : alertes désactivées")

    def shutdown(*_):
        stop.set()
        threading.Thread(target=server.shutdown).start()

    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)
    log.info("Pi-Krat écoute sur le port %s", server.server_address[1])
    server.serve_forever()
    server.server_close()


if __name__ == "__main__":
    main()
