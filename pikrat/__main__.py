"""Point d'entrée de production. Configuration par variables d'environnement (voir README)."""
import logging
import os
import signal
import threading
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from . import alerts, setup
from .server import make_server
from .service import CellarService
from .sheets import GoogleSheet

log = logging.getLogger("pikrat")
CHECK_EVERY = 15 * 60


def webhook_url(path):
    """Contenu du fichier secret ; None (alertes coupées) si non configuré ou vide."""
    if not path or not Path(path).is_file():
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
    zone = ZoneInfo(env.get("TZ", "Europe/Paris"))
    data_dir = env.get("DATA_DIR", "/data")

    def now():
        return datetime.now(zone)

    def today():
        return now().date()

    def sheet_url(spreadsheet_id):
        return f"https://docs.google.com/spreadsheets/d/{spreadsheet_id}/edit"

    # Réglages : .env + secrets d'abord, sinon ceux enregistrés par l'assistant, sinon installation.
    spreadsheet_id, key_file = env.get("SPREADSHEET_ID"), env.get("GOOGLE_KEY_FILE")
    if not (spreadsheet_id and key_file and Path(key_file).is_file()):
        if spreadsheet_id:
            log.warning("SPREADSHEET_ID renseigné mais clé introuvable (%s) : réglages ignorés", key_file)
        spreadsheet_id, key_file = setup.saved(data_dir) or (None, None)
    service = None
    if spreadsheet_id:
        service = CellarService(GoogleSheet.from_key_file(spreadsheet_id, key_file), today)
    else:
        log.info("aucun réglage : mode installation, ouvrir l'appli dans un navigateur")

    def finish_setup(body):
        new, new_id = setup.install(body, data_dir, GoogleSheet.from_key_info, today)
        return new, sheet_url(new_id)

    server = make_server(
        (env.get("BIND", "0.0.0.0"), int(env.get("PORT", "8080"))),
        service,
        env.get("ALLOWED_HOSTS", "localhost,127.0.0.1").split(","),
        env.get("SHEET_NAME", "Pi-Krat"),
        sheet_url(spreadsheet_id) if spreadsheet_id else None,
        finish_setup,
    )
    stop = threading.Event()
    url = webhook_url(env.get("HA_WEBHOOK_URL_FILE"))
    if url and service is None:
        log.info("alertes de garde actives au prochain redémarrage, une fois l'installation faite")
    elif url:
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
