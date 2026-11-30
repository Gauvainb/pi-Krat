"""Télécharge les cahiers des charges des AOP de vin (INAO) dans outils/.aoc-cache/ (non versionné).

Étape 1 de la table AOC (GAU-17) ; l'étape 2, outils/aoc_generer.py, produit pikrat/static/aoc.json
sans réseau. À relancer seulement pour rafraîchir les données (environ 25 min, une requête par seconde).
Données INAO sous Licence Ouverte Etalab. Demande pypdf :

    docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/w -w /w python:3-slim \\
        sh -c "pip -q install --user pypdf && python -I outils/aoc-telecharger.py"
"""
import csv
import hashlib
import io
import json
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

import pypdf

CACHE = Path(__file__).parent / ".aoc-cache"
INAO_ORG = "https://www.data.gouv.fr/api/1/organizations/534fff80a3a7292c64a77e54/datasets/?page_size=50"
UA = {"User-Agent": "Mozilla/5.0 (pikrat-aoc)"}


def get(url, binary=False):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        body = r.read()
    return body if binary else body.decode("utf-8", "replace")


def slug(text, apos="-"):
    text = unicodedata.normalize("NFKD", re.sub(r"['’]", apos, text)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def referentiel():
    """Référentiel des produits SIQO de l'INAO (data.gouv.fr)."""
    for dataset in json.loads(get(INAO_ORG))["data"]:
        for res in dataset["resources"]:
            if "ref-produit" in res["title"]:
                (CACHE / "ref.csv").write_bytes(get(res["url"], binary=True))
                return
    raise SystemExit("référentiel INAO introuvable sur data.gouv.fr")


def page_produit(appellation, produits):
    # Les identifiants du CSV ne suivent pas toujours ceux du site : adresse directe, puis recherche par nom.
    for name, pid in produits[:3]:
        try:
            return get(f"https://www.inao.gouv.fr/produit/{slug(name, '')}-{pid}")
        except Exception:
            time.sleep(0.5)
    base = appellation.split(" ou ")[0]
    found = re.findall(r'href="(/produit/([^"]+)-\d+)"',
                       get("https://www.inao.gouv.fr/rechercher-un-produit?search_api_fulltext=" + urllib.parse.quote(base)))
    names = {slug(n, k) for n, _ in produits for k in ("-", "")}
    pick = [u for u, s in found if s in names] or [u for u, s in found if s.startswith(slug(base, ""))]
    return get("https://www.inao.gouv.fr" + pick[0]) if pick else None


def main():
    (CACHE / "textes").mkdir(parents=True, exist_ok=True)
    referentiel()
    apps = {}
    for r in csv.DictReader(open(CACHE / "ref.csv", encoding="utf-8-sig")):
        if (r["secteur"] == "VITICOLE" and r["signe_ue"].strip() == "AOP" and r["lib_etat"].startswith("Publi")
                and r["categorie"].startswith("Vin")):
            apps.setdefault(r["appellation"], []).append((r["produit"], r["idproduit"]))
    index, done = {}, set()
    for i, (appellation, produits) in enumerate(sorted(apps.items())):
        produits.sort(key=lambda p: (p[0] != appellation, int(p[1])))
        entry = index[appellation] = {"statut": "page introuvable", "cdc": None}
        try:
            page = page_produit(appellation, produits)
            if page:
                entry["statut"] = "pas de cahier lisible"
                # Le premier lien du Bulletin officiel est le cahier en vigueur ; les autres servent de secours.
                urls = re.findall(r'(https://info\.agriculture\.gouv\.fr/[^"\']+/telechargement)', page)
                urls += re.findall(r"(https://(?:www|extranet)\.inao\.gouv\.fr/fichier/[^'\"]+\.pdf)", page)
                for url in dict.fromkeys(urls):
                    path = CACHE / "textes" / (hashlib.sha1(url.encode()).hexdigest()[:12] + ".txt")
                    try:
                        if url not in done:
                            pdf = pypdf.PdfReader(io.BytesIO(get(url, binary=True)))
                            path.write_text("\n".join(p.extract_text() or "" for p in pdf.pages))
                            done.add(url)
                        entry.update(statut="ok", cdc=url)
                        break
                    except Exception:
                        continue
        except Exception as e:
            entry["statut"] = f"erreur {type(e).__name__}"
        print(i, appellation, entry["statut"], flush=True)
        time.sleep(1)
    (CACHE / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
