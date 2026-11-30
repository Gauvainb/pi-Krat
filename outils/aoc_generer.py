"""Génère pikrat/static/aoc.json : appellation AOP de vin -> région de la carte, types, cépages (GAU-17).

Lit outils/.aoc-cache/ rempli par outils/aoc-telecharger.py ; aucun réseau. Source : INAO (Licence
Ouverte Etalab), section « Encépagement » des cahiers des charges. Seuls les cépages principaux et
complémentaires sont gardés (pas les accessoires ni les variétés d'adaptation au climat).

    python3 -I outils/aoc_generer.py
"""
import csv
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "outils" / ".aoc-cache"
OUT = ROOT / "pikrat" / "static" / "aoc.json"

# --- Lecture de la section « Encépagement » -------------------------------------------------------

CEP = re.compile(r"\b([A-Za-zà-ÿÀ-Ý][A-Za-zà-ÿÀ-Ý'’\- ]{1,40}?)\s+(B|N|G|Gr|Rs|Rg)\b(?=[\s,;.)]|$)")
TITLE = r"cahier\s+des\s+charges\s+de\s+l.appellation\s+d.origine\s+contr[ôo]l[ée]e"
HEAD = r"\n[\s\dIVX°\.\-‐-―)]*Enc[ée]pagement\s*:?\s*\n"
END = r"\n\s*VI\s*[\.\-‐-―]|\d\s*°\s*[\-‐-―]?\s*R[èe]gles? de proportion"
KEEP = r"principa|complémentaire|sont issus|issus (?:du|des|exclusivement)|\bvins? (?:blancs?|rouges?|rosés?|gris|mousseux|tranquilles)\b|mention"
SKIP = (r"accessoire|adaptation|sous réserve|(?<!cépages et )(?<!cépages et des )variétés?\b|plantées avant|transitoire"
        r"|clones?|matériel végétal|mélange de plants")
TOOL_WORDS = (r"\b(?:cépages?|suivants?|principal|principaux|complémentaires?|accessoires?|seuls?|issus|proportions?|avec|pour"
              r"|dit|variétés?|chacun|plantées en|des|du|de|le|la|les|et|ou|en|exclusivement|vins)\b\s*")
CANON = {
    "côt": "cot", "malbec": "cot", "semillon": "sémillon", "sauvignon blanc": "sauvignon", "rolle": "vermentino",
    "merlot noir": "merlot", "pinot": "pinot noir", "clairette rose": "clairette", "piquepoul": "piquepoul blanc",
    "muscat à petits grains blancs": "muscat à petits grains", "muscat à petits grains roses": "muscat à petits grains",
    "muscat à petits grains rouges": "muscat à petits grains", "muscat petits grains": "muscat à petits grains",
    "mondeuse blanche": "mondeuse", "fer": "fer-servadou", "fer servadou": "fer-servadou", "cinsault": "cinsaut",
    "cabernet sauvignon": "cabernet-sauvignon", "cabernet- sauvignon": "cabernet-sauvignon",
    "lledonner pelut": "lledoner pelut", "roussane": "roussanne", "maccabeu": "macabeu", "maccabéo": "macabeu",
    "aléatico": "aleatico", "genovèse": "genovese", "floreal": "floréal",
}


def section(text, appellation):
    """Texte de la section Encépagement de CETTE appellation, None si absente, "GROUPE" si non localisée."""
    words = [re.escape(w) for w in re.split(r"[\s\-’']+", appellation.split(" ou ")[0]) if w]
    title = re.search(r"contr[ôo]l[ée]e\s*«\s*" + r"[\s\-’']*".join(words) + r"\s*»", text, re.I)
    m = re.search(HEAD, text[title.end():], re.I) if title else None
    if m:
        text = text[title.end():]
    elif len(re.findall(TITLE, text, re.I)) > 1:
        return "GROUPE"  # PDF regroupant plusieurs cahiers sans celui-ci : ne pas prendre celui d'une autre appellation
    else:
        m = re.search(HEAD, text, re.I)
    if not m:
        return None
    body = text[m.end():]
    end = re.search(END, body, re.I)
    return body[: end.start() if end else 4000]


def nom(raw):
    name = re.split(TOOL_WORDS, " ".join(raw.split()).lower())[-1].strip(" :,-’'")
    name = re.sub(r"^(?:(?:rouges?|blancs?|rosés?|gris|noirs?|type aromatique|mousseux)\s+)+(?=\S)", "", name)
    return CANON.get(name, name)


def principaux(sec):
    """Cépages principaux et complémentaires, « nom COULEUR », dans l'ordre du texte."""
    flat = " ".join(sec.split())
    events = sorted([(m.start(), "k", None) for m in re.finditer(KEEP, flat, re.I)]
                    + [(m.start(), "s", None) for m in re.finditer(SKIP, flat, re.I)]
                    + [(m.end(), "c", m) for m in CEP.finditer(flat)], key=lambda e: e[0])
    mode, out = "k", []
    for _, kind, m in events:
        if kind != "c":
            mode = kind
        elif mode == "k":
            key = f"{nom(m.group(1))} {m.group(2)}"
            if 2 < len(key) - len(m.group(2)) - 1 < 30 and key not in out:
                out.append(key)
    return out


# --- Corrections après relecture (30/11/2026) -----------------------------------------------------

PN, CH = "pinot noir N", "chardonnay B"
BDX_R = ["cabernet-sauvignon N", "merlot N", "cabernet franc N", "carmenère N", "cot N", "petit verdot N"]
# L'extraction se trompait (tableau commun à plusieurs appellations) : liste refaite d'après le texte INAO.
CORRIGE = {
    "Anjou": ["chenin B", "cabernet franc N", "cabernet-sauvignon N"],
    "Cabernet d'Anjou": ["cabernet franc N", "cabernet-sauvignon N"],
    "Rosé d'Anjou": ["grolleau N", "cabernet franc N", "cabernet-sauvignon N", "gamay N", "cot N", "pineau d’aunis N"],
    "Pouilly-Fumé ou Blanc Fumé de Pouilly": ["sauvignon B"],
    "Bugey": [CH, "jacquère B", "altesse B", "molette B", "gamay N", PN, "mondeuse N"],
    "Haut-Poitou": ["sauvignon B", "sauvignon gris G", "cabernet franc N", "gamay N", PN],
}
# Pas de texte INAO exploitable (PDF absent, cahier groupé sans l'appellation, mauvais cahier lié) :
# rempli de mémoire, marqué "memoire" dans le fichier, à vérifier.
MEMOIRE = {
    "Alsace ou Vin d'Alsace": ["auxerrois B", "chasselas B", "gewurztraminer Rs", "muscat à petits grains B", "muscat ottonel B",
                               "pinot blanc B", "pinot gris G", PN, "riesling B", "sylvaner B"],
    "Gaillac": ["len de l’el B", "mauzac B", "muscadelle B", "ondenc B", "sauvignon B", "fer-servadou N", "duras N", "syrah N",
                "prunelard N"],
    "Gaillac premières côtes": ["len de l’el B", "mauzac B", "muscadelle B", "ondenc B"],
    "Touraine": ["sauvignon B", "cabernet franc N", "cot N", "gamay N"],
    "Vin de Savoie ou Savoie": ["jacquère B", "altesse B", CH, "chasselas B", "gringet B", "roussanne B", "mondeuse N", "gamay N",
                                PN, "persan N"],
    **{a: [CH, PN] for a in ["Auxey-Duresses", "Beaune", "Chassagne-Montrachet", "Chorey-lès-Beaune", "Maranges", "Meursault",
                              "Monthélie", "Pernand-Vergelesses", "Rully", "Saint-Aubin", "Santenay", "Savigny-lès-Beaune", "Musigny"]},
    **{a: [PN] for a in ["Chambolle-Musigny", "Grands-Echezeaux", "Richebourg", "Romanée-Conti", "La Grande Rue", "Clos de Tart",
                          "Ruchottes-Chambertin", "Irancy"]},
    **{a: [CH] for a in ["Montrachet", "Bâtard-Montrachet", "Bienvenues-Bâtard-Montrachet", "Montagny", "Pouilly-Loché",
                          "Pouilly-Vinzelles"]},
    "Bourgogne Passe-tout-grains": ["gamay N", PN],
    "Moulin-à-Vent": ["gamay N"],
    "Côte roannaise": ["gamay N"],
    "Lalande-de-Pomerol": ["merlot N", "cabernet franc N", "cabernet-sauvignon N", "cot N"],
    "Moulis ou Moulis-en-Médoc": BDX_R,
    "Saint-Julien": BDX_R,
    "Premières Côtes de Bordeaux": ["sémillon B", "sauvignon B", "sauvignon gris G", "muscadelle B"],
    "Châteauneuf-du-Pape": ["grenache N", "syrah N", "mourvèdre N", "cinsaut N", "counoise N", "clairette B", "bourboulenc B",
                            "roussanne B", "grenache blanc B"],
    "Banyuls grand cru": ["grenache N"],
    "Collioure": ["grenache N", "mourvèdre N", "syrah N", "grenache blanc B", "grenache gris G"],
    "Grand Roussillon": ["grenache N", "grenache blanc B", "grenache gris G", "macabeu B", "tourbat B"],
    "Maury": ["grenache N", "grenache blanc B", "grenache gris G"],
    "Muscat de Saint-Jean-de-Minervois": ["muscat à petits grains B"],
    "Muscat du Cap Corse": ["muscat à petits grains B"],
    "Languedoc": ["grenache N", "syrah N", "mourvèdre N", "carignan N", "cinsaut N", "grenache blanc B", "bourboulenc B",
                  "clairette B", "marsanne B", "roussanne B", "vermentino B"],
    "Limoux": [CH, "chenin B", "mauzac B", "merlot N", "cot N", "syrah N", "grenache N"],
    "Bellet ou Vin de Bellet": ["vermentino B", "braquet N", "folle noire N"],
    "Pierrevert": ["grenache N", "syrah N", "grenache blanc B", "vermentino B", "roussanne B"],
    "Floc de Gascogne": ["colombard B", "gros manseng B", "ugni blanc B", "cabernet franc N", "cabernet-sauvignon N", "merlot N",
                         "tannat N"],
    "Saint-Sardos": ["syrah N", "tannat N", "cabernet franc N", "merlot N"],
    "Coteaux de Saumur": ["chenin B"],
    "Saumur": ["chenin B", "cabernet franc N", "cabernet-sauvignon N"],
    "Touraine Noble Joué": ["meunier N", "pinot gris G", PN],
    "Pouilly-sur-Loire": ["chasselas B"],
}

# --- Région de la carte (clés de pikrat/static/regions.js) ----------------------------------------

# Comité régional de l'INAO -> région ; les exceptions ci-dessous priment (Bordeaux est au comité Sud-Ouest…).
COMITE = {"BOURGOGNE": "bourgogne", "ALSACE ET EST": "alsace", "VAL DE LOIRE": "loire", "VALLEE DU RHÔNE": "rhone",
          "LANGUEDOC-ROUSSILLON": "languedoc", "SUD-OUEST": "bordeaux", "TOULOUSE-PYRENEES": "sud-ouest",
          "PROVENCE-CORSE": "provence", "VIN DOUX NATURELS": "roussillon", "CHAMPAGNE": "champagne", "ARMAGNAC": "sud-ouest",
          "": "sud-ouest", "COGNAC": "autre"}
EXCEPTIONS = {
    "corse": ["Ajaccio", "Muscat du Cap Corse", "Patrimonio", "Vin de Corse ou Corse"],
    "beaujolais": ["Beaujolais", "Brouilly", "Chiroubles", "Chénas", "Côte de Brouilly", "Fleurie", "Juliénas", "Morgon",
                   "Moulin-à-Vent", "Régnié", "Saint-Amour", "Coteaux du Lyonnais"],
    "jura": ["Arbois", "Château-Chalon", "Crémant du Jura", "Côtes du Jura", "L'Etoile", "Macvin du Jura"],
    "savoie": ["Roussette de Savoie", "Seyssel", "Vin de Savoie ou Savoie"],
    "bugey": ["Bugey", "Roussette du Bugey"],
    "lorraine": ["Côtes de Toul", "Moselle"],
    "loire": ["Côte roannaise", "Côtes du Forez"],
    "roussillon": ["Collioure", "Côtes du Roussillon", "Côtes du Roussillon Villages"],
    "languedoc": ["Muscat de Frontignan ou Frontignan ou Vin de Frontignan", "Muscat de Lunel", "Muscat de Mireval",
                  "Muscat de Saint-Jean-de-Minervois"],
    "rhone": ["Muscat de Beaumes-de-Venise", "Rasteau"],
    "sud-ouest": ["Bergerac", "Buzet", "Côtes de Bergerac", "Côtes de Duras", "Côtes de Montravel", "Côtes du Marmandais",
                  "Haut-Montravel", "Monbazillac", "Montravel", "Pécharmant", "Rosette", "Saussignac"],
}
REGION_OF = {a: k for k, names in EXCEPTIONS.items() for a in names}

# --- Types (vocabulaire TYPES de pikrat/static/cellar.js) -----------------------------------------


def types(appellation, produits, cepages):
    """Types possibles d'après les produits INAO (catégorie + couleur dans le nom), sinon d'après les cépages."""
    found = set()
    for produit, categorie in produits:
        p, c = produit.lower(), categorie.lower()
        rose = "rosé" in p or "rosé" in appellation.lower() or appellation == "Tavel"
        if "mousseux" in c or "crémant" in c or "pétillant" in c or appellation == "Champagne":
            found.add(("Champagne" if appellation == "Champagne" else "Effervescent") + (" rosé" if rose else ""))
        elif "doux naturel" in c or "liqueur" in c:
            found.add("Fortifié")
        elif "vendanges tardives" in c or "grains nobles" in c or "triées" in c or "triees" in c:
            found.add("Moelleux / liquoreux")
        else:
            p = re.sub(r"\b(pinot|grenache|sauvignon) gris\b", "", p)  # nom de cépage blanc, pas un vin gris
            found |= {t for t, ws in (("Blanc", ("blanc",)), ("Rouge", ("rouge",)), ("Rosé", ("rosé", "gris", "clairet")))
                      if any(re.search(rf"\b{w}\b", p) for w in ws)}
            if rose:
                found.add("Rosé")
            elif not re.search(r"\b(blanc|rouge|rosé|gris|clairet|claret)\b", p):
                colors = {c.rsplit(" ", 1)[1] for c in cepages}
                found |= ({"Rouge"} if colors <= {"N"} else {"Blanc"} if not colors & {"N"} else {"Blanc", "Rouge"})
    order = ["Blanc", "Rouge", "Rosé", "Champagne", "Champagne rosé", "Effervescent", "Effervescent rosé",
             "Moelleux / liquoreux", "Fortifié"]
    return [t for t in order if t in found]


def main():
    index = json.loads((CACHE / "index.json").read_text())
    produits, comite = {}, {}
    for r in csv.DictReader(open(CACHE / "ref.csv", encoding="utf-8-sig")):
        a = r["appellation"]
        if a in index and r["secteur"] == "VITICOLE" and r["signe_ue"].strip() == "AOP" and r["categorie"].startswith("Vin"):
            produits.setdefault(a, []).append((r["produit"], r["categorie"]))
            comite[a] = r["comite_regional"]
    out, missing = [], []
    for a in sorted(index):
        cdc, cep, source = index[a].get("cdc"), None, "inao"
        if a in CORRIGE:
            cep, source = CORRIGE[a], "inao-corrige"
        elif a in MEMOIRE:
            cep, source = MEMOIRE[a], "memoire"
        elif cdc:
            text = (CACHE / "textes" / (hashlib.sha1(cdc.encode()).hexdigest()[:12] + ".txt")).read_text()
            sec = section(text, a)
            cep = principaux(sec) if sec not in (None, "GROUPE") else None
        if not cep:
            missing.append(a)
            continue
        seen = set()  # « muscat à petits grains » B et Rs : une seule fois
        names = [c.rsplit(" ", 1)[0] for c in cep if not (c.rsplit(" ", 1)[0] in seen or seen.add(c.rsplit(" ", 1)[0]))]
        out.append({"appellation": a, "region": REGION_OF.get(a, COMITE[comite[a]]), "types": types(a, produits[a], cep),
                    "cepages": names, "source": source, "cahier": cdc if source == "inao" else None})
    if missing:
        raise SystemExit(f"sans cépages, à ajouter dans MEMOIRE : {missing}")
    # Une appellation par ligne : fichier compact pour l'APK, diff lisible.
    OUT.write_text("[\n" + ",\n".join(json.dumps(o, ensure_ascii=False) for o in out) + "\n]\n")
    print(f"{len(out)} appellations -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
