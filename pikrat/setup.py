"""Mode installation : sans réglages, l'utilisateur fournit depuis le navigateur la clé du compte
de service et l'adresse de la feuille. Pi-Krat vérifie l'accès (et prépare une feuille vide)
avant d'enregistrer quoi que ce soit dans le dossier de données."""
import json
import os
import re
from pathlib import Path

from . import cellar
from .service import CellarService, MissingTab, Refused
from .sheets import SheetUnavailable

KEY_FILE = "service-account.json"
CONFIG_FILE = "config.json"
SHEET_ID = re.compile(r"[A-Za-z0-9_-]{20,100}")
SHEET_URL = re.compile(r"/spreadsheets/d/([A-Za-z0-9_-]{20,100})")


def saved(data_dir):
    """(identifiant de feuille, chemin de la clé) enregistrés par l'assistant, ou None."""
    config, key = Path(data_dir) / CONFIG_FILE, Path(data_dir) / KEY_FILE
    if not (config.is_file() and key.is_file()):
        return None
    spreadsheet_id = json.loads(config.read_text(encoding="utf-8")).get("spreadsheet_id", "")
    return (spreadsheet_id, str(key)) if SHEET_ID.fullmatch(spreadsheet_id) else None


def sheet_id(text):
    """Identifiant depuis l'adresse copiée dans le navigateur (ou l'identifiant seul)."""
    text = text.strip() if isinstance(text, str) else ""
    match = SHEET_URL.search(text)
    if match:
        return match.group(1)
    if SHEET_ID.fullmatch(text):
        return text
    raise Refused("Adresse de feuille non reconnue : copiez l'adresse complète de la feuille "
                  "(elle contient /spreadsheets/d/…).", 400)


def check_key(key):
    if not (isinstance(key, dict) and key.get("type") == "service_account"
            and isinstance(key.get("client_email"), str) and isinstance(key.get("private_key"), str)
            and "PRIVATE KEY" in key["private_key"]):
        raise Refused("Ce fichier n'est pas une clé JSON de compte de service Google.", 400)


def explain(error):
    """Message à montrer pour une feuille injoignable pendant l'installation."""
    if error.status == 403 and ("SERVICE_DISABLED" in error.detail or "has not been used" in error.detail):
        return "L'API Google Sheets n'est pas activée dans le projet de cette clé (étape 1)."
    if error.status == 403:
        return "La feuille n'est pas partagée en Éditeur avec l'adresse du compte de service (étape 3)."
    if error.status == 404:
        return "Feuille introuvable : vérifiez son adresse (étape 4)."
    if error.status is None and "RefreshError" in str(error):
        return "Google refuse cette clé (supprimée ou désactivée ?) : créez-en une nouvelle (étape 1)."
    return "Google ne répond pas pour l'instant : réessayez dans un moment."


def write_private(path, text):
    """Écriture atomique, lisible par le seul utilisateur de l'appli."""
    temp = path.with_name(path.name + ".tmp")
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())
    os.replace(temp, path)


def install(body, data_dir, make_sheet, today):
    """Vérifie clé + feuille, puis enregistre. Renvoie (service, identifiant). Rien n'est écrit
    sur le disque si une vérification échoue."""
    key = body.get("key")
    check_key(key)
    spreadsheet_id = sheet_id(body.get("sheet"))
    try:
        sheet = make_sheet(spreadsheet_id, key)
    except ValueError:
        raise Refused("Clé de compte de service illisible : téléchargez-la à nouveau (étape 1).", 400)
    service = CellarService(sheet, today)
    try:
        service.load()  # crée l'onglet « Cave » et ses en-têtes si le fichier est vide
    except SheetUnavailable as error:
        raise Refused(explain(error), 400)
    except (MissingTab, cellar.HeaderError):
        raise Refused("Cette feuille contient déjà autre chose qu'une cave Pi-Krat : "
                      "utilisez une feuille vide (étape 3).", 400)
    directory = Path(data_dir)
    write_private(directory / KEY_FILE, json.dumps(key))
    write_private(directory / CONFIG_FILE, json.dumps({"spreadsheet_id": spreadsheet_id}))
    return service, spreadsheet_id
