"""Alerte de garde vers un webhook Home Assistant : une fois par vin, un message groupé.

L'adresse du webhook est un secret : elle n'apparaît ni dans les journaux ni dans les erreurs.
"""
import json
import logging
import os
import urllib.request

from . import cellar

log = logging.getLogger("pikrat.alerts")


def due_wines(sheet, today, sent):
    """Vins à signaler : en stock, millésimés, garde renseignée, échéance proche ou passée."""
    due = []
    for row in sheet.rows:
        garde = cellar.garde_of(row.wine, today)
        if garde and garde.status != "ok":
            key = f"{row.wine.id}:{garde.end_year}"
            if key not in sent:
                due.append((key, row.wine, garde))
    return sorted(due, key=lambda item: (item[2].end_year, cellar.fold(item[1].name)))


def message(due):
    lines = []
    for _, wine, garde in due:
        state = "garde dépassée" if garde.status == "expired" else "à boire"
        lines.append(f"• {wine.name} {wine.year} ({wine.type}), {wine.bottles} bt : "
                     f"{state}, fin 31/12/{garde.end_year}")
    return {"title": f"Cave : {len(due)} vin(s) à boire", "message": "\n".join(lines), "count": len(due)}


def post_webhook(url, payload):
    """True si Home Assistant a répondu 2xx (ne prouve pas la réception sur le téléphone)."""
    request = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return 200 <= response.status < 300
    except Exception as error:  # le message d'erreur peut contenir l'URL : on ne garde que le type
        log.warning("webhook Home Assistant injoignable (%s)", type(error).__name__)
        return False


class AlertState:
    """Petit fichier JSON : alertes déjà envoyées et jour du dernier contrôle réussi."""

    def __init__(self, path):
        self.path = path

    def load(self):
        try:
            with open(self.path, encoding="utf-8") as handle:
                data = json.load(handle)
        except FileNotFoundError:
            return {"sent": {}, "last_run": None}
        # Un fichier illisible lève une erreur : mieux vaut ne rien envoyer que tout renvoyer.
        if not isinstance(data.get("sent"), dict):
            raise ValueError("fichier d'état des alertes invalide")
        return data

    def save(self, data):
        temporary = f"{self.path}.tmp"
        with open(temporary, "w", encoding="utf-8") as handle:
            json.dump(data, handle, ensure_ascii=False, indent=1)
        os.replace(temporary, self.path)


def run_daily_check(service, state, send, today):
    """Un contrôle réussi par jour. Retourne le nombre de vins signalés, None si déjà fait ou échec."""
    data = state.load()
    if data.get("last_run") == today.isoformat():
        return None
    state.save(data)  # vérifie que l'état est inscriptible avant tout envoi
    due = due_wines(service.load(), today, data["sent"])
    if due:
        if not send(message(due)):
            return None  # nouvel essai au prochain passage, rien n'est marqué
        data["sent"].update({key: today.isoformat() for key, _, _ in due})
    data["last_run"] = today.isoformat()
    state.save(data)
    return len(due)
