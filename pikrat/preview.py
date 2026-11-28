"""Aperçu local avec des données FICTIVES, sans Google ni Home Assistant.

    python3 -m pikrat.preview [--scenario demo|probleme|vide|entete|panne|installation] [--port 8765]
    python3 -m pikrat.preview --alerte      # affiche le message d'alerte, n'envoie rien
"""
import argparse
import json
import tempfile
from datetime import date

from . import alerts, cellar, setup
from .server import make_server
from .service import CellarService
from .sheets import FakeSheet

SCENARIOS = ("demo", "probleme", "vide", "entete", "panne", "installation")


def demo_rows(today):
    """Millésimes choisis par rapport à l'année en cours, pour que chaque état soit visible."""
    y = today.year
    # Avant le 30/06, « à boire » n'existe pas encore pour l'année en cours : on vise l'an passé.
    soon_end = y if today >= date(y, 6, 30) else y - 1
    return [
        list(cellar.COLUMNS.values()),
        ["Chablis 1er Cru Montée de Tonnerre", "Blanc", "Bourgogne", soon_end - 6, 4, "Chardonnay", 6],
        ["Riesling Le bouquet de Clémence", "Blanc", "Alsace", y - 5, 2, "Riesling", 9],
        ["Sancerre Blanc - Les Romains", "Blanc", "Vallée de la Loire", y - 4, 4, "Sauvignon Blanc", 2],
        ["Château Chasse-Spleen", "Rouge", "Bordeaux", y - 10, 6, "Cabernet Sauvignon, Merlot", 15],
        ["Crozes-Hermitage - Alain Graillot", "Rouge", "Vallée du Rhône", soon_end - 6, 5, "Syrah", 6],
        ["Morey-Saint-Denis - Domaine Dujac", "Rouge", "Bourgogne", y - 7, 3, "Pinot Noir", ""],
        ["Saint-Joseph - Vignes de l'Hospice", "Rouge", "Vallée du Rhône", y - 8, 0, "Syrah", 6],
        ["Ruinart Blanc de Blancs Brut", "Champagne", "Champagne", "NM", 4, "Chardonnay", ""],
        ["Billecart-Salmon Brut Rosé", "Champagne rosé", "Champagne", "NM", 1, "Chardonnay, Pinot Noir", ""],
        ["Bandol Rosé - Domaine Tempier", "Rosé", "Provence", y - 3, 3, "Mourvèdre, Grenache", 5],
    ]


def sheet_for(scenario, today):
    if scenario == "vide":
        return FakeSheet()
    rows = demo_rows(today)
    if scenario == "probleme":
        rows.append(["Chablis (essai)", "Blanc", "Bourgogne", "20XX?", 2, "Chardonnay", 5])
        rows.append(["riesling le bouquet de clémence", "blanc", "Alsace", today.year - 5, 1, "", ""])
    if scenario == "entete":
        rows[0] = [title for title in rows[0] if title != "Bouteilles"]
    sheet = FakeSheet({cellar.TAB: rows})
    sheet.down = scenario == "panne"
    return sheet


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scenario", choices=SCENARIOS, default="demo")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--alerte", action="store_true")
    parser.add_argument("--allowed-hosts", default="", help="noms d'hôte acceptés en plus, séparés par des virgules")
    args = parser.parse_args()
    service = CellarService(sheet_for(args.scenario, date.today()), date.today)
    finish = None
    if args.scenario == "installation":  # n'importe quelle clé au bon format ; feuille vide simulée
        service, scratch = None, tempfile.mkdtemp(prefix="pikrat-preview-")

        def finish(body):
            return setup.install(body, scratch, lambda *_: FakeSheet(), date.today)[0], None
    if args.alerte and service:
        due = alerts.due_wines(service.load(), date.today(), {})
        print(json.dumps(alerts.message(due), ensure_ascii=False, indent=2))
        return
    hosts = ["localhost", "127.0.0.1", args.host, *args.allowed_hosts.split(",")]
    server = make_server((args.host, args.port), service, hosts,
                         "Pi-Krat (aperçu, données fictives)", setup=finish)
    print(f"Aperçu « {args.scenario} » : http://{args.host}:{args.port}/  (Ctrl+C pour arrêter)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
