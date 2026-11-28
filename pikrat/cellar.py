"""Règles métier pures : lecture de la feuille, validation, identité d'un vin, garde.

Aucune entrée/sortie ici. Les lignes de la feuille sont des listes de cellules,
la ligne 1 portant les en-têtes.
"""
import hashlib
import unicodedata
from dataclasses import dataclass
from datetime import date

TAB = "Cave"
# champ interne -> en-tête de la feuille (ordre utilisé quand l'appli initialise un fichier vide)
COLUMNS = {
    "name": "Nom",
    "type": "Type",
    "region": "Région",
    "year": "Année",
    "bottles": "Bouteilles",
    "grape": "Cépage",
    "garde": "Garde (ans)",
}
TYPES = (
    "Blanc", "Rouge", "Rosé", "Champagne", "Champagne rosé", "Effervescent",
    "Effervescent rosé", "Moelleux / liquoreux", "Orange", "Fortifié", "Autre",
)
NM = "NM"
MIN_YEAR = 1900
MAX_BOTTLES = 9999
MAX_GARDE = 100
MAX_TEXT = 200


def fold(value):
    """Forme de comparaison : sans casse, sans accents, espaces réduits."""
    text = unicodedata.normalize("NFKD", str(value))
    text = "".join(c for c in text if not unicodedata.combining(c))
    return " ".join(text.casefold().split())


_TYPES_BY_FOLD = {fold(t): t for t in TYPES}


@dataclass(frozen=True)
class Wine:
    name: str
    type: str
    region: str
    year: object  # int, ou "NM"
    bottles: int
    grape: str = ""
    garde: object = None  # int ou None

    @property
    def id(self):
        return wine_id(self.name, self.type, self.region, self.year)


def wine_id(name, type_, region, year):
    """Identité = Nom + Type + Région + Année."""
    parts = (int(p) if isinstance(p, float) and p.is_integer() else p for p in (name, type_, region, year))
    key = "\x1f".join(fold(part) for part in parts)
    return hashlib.sha256(key.encode()).hexdigest()[:20]


def _integer(value):
    """Entier écrit comme nombre ou comme texte de chiffres ; None sinon."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value) if value.is_integer() else None
    text = str(value).strip()
    return int(text) if text.isascii() and text.isdigit() and len(text) <= 9 else None


def _blank(value):
    return value is None or str(value).strip() == ""


def parse_fields(raw, today):
    """Valide les 7 champs (feuille ou formulaire). Retourne (Wine | None, [raisons])."""
    errors = []

    def text(field, required):
        value = raw.get(field)
        if _blank(value):
            if required:
                errors.append(f"« {COLUMNS[field]} » est vide")
            return ""
        if isinstance(value, (dict, list, bool)):
            errors.append(f"« {COLUMNS[field]} » n'est pas un texte")
            return ""
        if isinstance(value, float) and value.is_integer():
            value = int(value)
        result = " ".join(str(value).split())
        if result.startswith("="):
            errors.append(f"« {COLUMNS[field]} » contient une formule")
        if len(result) > MAX_TEXT:
            errors.append(f"« {COLUMNS[field]} » dépasse {MAX_TEXT} caractères")
        return result

    name = text("name", True)
    region = text("region", True)
    grape = text("grape", False)

    type_ = _TYPES_BY_FOLD.get(fold(raw.get("type") or ""))
    if type_ is None:
        errors.append("« Type » vide ou hors de la liste")

    raw_year = raw.get("year")
    if not _blank(raw_year) and fold(raw_year) == fold(NM):
        year = NM
    else:
        year = None if _blank(raw_year) else _integer(raw_year)
        if year is None or not MIN_YEAR <= year <= today.year:
            errors.append(f"« Année » doit être un millésime de {MIN_YEAR} à {today.year}, ou NM")

    bottles = None if _blank(raw.get("bottles")) else _integer(raw.get("bottles"))
    if bottles is None or not 0 <= bottles <= MAX_BOTTLES:
        errors.append(f"« Bouteilles » doit être un entier de 0 à {MAX_BOTTLES}")

    garde = None
    if not _blank(raw.get("garde")):
        garde = _integer(raw.get("garde"))
        if garde is None or not 1 <= garde <= MAX_GARDE:
            errors.append(f"« Garde (ans) » doit être vide ou un entier de 1 à {MAX_GARDE}")

    if errors:
        return None, errors
    return Wine(name, type_, region, year, bottles, grape, garde), []


class HeaderError(Exception):
    """En-têtes manquants ou en double : aucune écriture possible."""

    def __init__(self, missing, duplicated):
        self.missing, self.duplicated = missing, duplicated
        parts = []
        if missing:
            parts.append("en-tête(s) manquant(s) : " + ", ".join(missing))
        if duplicated:
            parts.append("en-tête(s) en double : " + ", ".join(duplicated))
        super().__init__(" ; ".join(parts))


@dataclass(frozen=True)
class Row:
    number: int  # numéro de ligne dans la feuille (1 = en-têtes)
    wine: Wine


@dataclass(frozen=True)
class Problem:
    number: int
    reasons: tuple
    raw: tuple  # valeurs des colonnes connues, dans l'ordre de COLUMNS
    wine_id: str  # identité apparente, pour refuser un ajout qui créerait un doublon


@dataclass(frozen=True)
class Sheet:
    columns: dict  # champ -> index de colonne (0 = A)
    width: int
    rows: tuple
    problems: tuple


def header_columns(header):
    found = {}
    for index, cell in enumerate(header):
        found.setdefault(fold(cell), []).append(index)
    missing = [title for title in COLUMNS.values() if fold(title) not in found]
    duplicated = [title for title in COLUMNS.values() if len(found.get(fold(title), [])) > 1]
    if missing or duplicated:
        raise HeaderError(missing, duplicated)
    return {field: found[fold(title)][0] for field, title in COLUMNS.items()}


def parse_sheet(values, today):
    columns = header_columns(values[0] if values else [])
    parsed, problems = [], []
    for number, cells in enumerate(values[1:], start=2):
        raw = {f: (cells[i] if i < len(cells) else "") for f, i in columns.items()}
        if all(_blank(v) for v in raw.values()):
            continue
        wine, errors = parse_fields(raw, today)
        identity = wine_id(*(raw[f] for f in ("name", "type", "region", "year")))
        shown = tuple(str(raw[f]) for f in COLUMNS)
        if wine:
            parsed.append((Row(number, wine), shown))
        else:
            problems.append(Problem(number, tuple(errors), shown, identity))

    # Un doublon est ambigu : aucune des lignes concernées n'est modifiable par l'appli.
    # Les lignes invalides comptent aussi : une ligne valide ne doit pas cacher son double.
    numbers = {}
    for row, _ in parsed:
        numbers.setdefault(row.wine.id, []).append(row.number)
    for problem in problems:
        numbers.setdefault(problem.wine_id, []).append(problem.number)
    rows = []
    for row, shown in parsed:
        same = [n for n in numbers[row.wine.id] if n != row.number]
        if same:
            reason = "même vin (Nom, Type, Région, Année) que la ligne " + ", ".join(map(str, sorted(same)))
            problems.append(Problem(row.number, (reason,), shown, row.wine.id))
        else:
            rows.append(row)
    problems.sort(key=lambda p: p.number)
    return Sheet(columns, len(values[0]), tuple(rows), tuple(problems))


@dataclass(frozen=True)
class Garde:
    end_year: int
    status: str  # "ok" | "soon" | "expired"


def garde_of(wine, today):
    """Fin au 31/12 de (millésime + garde), alerte dès le 30/06 de cette année.

    None : vin épuisé, non millésimé ou sans durée de garde.
    """
    if wine.bottles == 0 or wine.year == NM or wine.garde is None:
        return None
    end = wine.year + wine.garde
    if today > date(end, 12, 31):
        status = "expired"
    elif today >= date(end, 6, 30):
        status = "soon"
    else:
        status = "ok"
    return Garde(end, status)


# Fichier d'échange (export / import), même format et mêmes règles que static/cellar.js.
EXPORT_FORMAT = "pikrat-cave"
EXPORT_VERSION = 1
MAX_IMPORT = 5000


class ImportError_(Exception):
    """Fichier illisible ou invalide : rien n'est importé."""


def read_import(data, today):
    """Valide un fichier importé en entier, avant toute écriture. Retourne la liste des Wine.

    Accepte l'export de Pi-Krat et la réponse de GET /api/wines (champs en plus ignorés).
    """
    if not isinstance(data, dict) or not isinstance(data.get("wines"), list):
        raise ImportError_("Ce fichier n'est pas une cave Pi-Krat.")
    if "format" in data and (data["format"] != EXPORT_FORMAT or data.get("version") != EXPORT_VERSION
                             or isinstance(data.get("version"), bool)):
        raise ImportError_("Ce fichier vient d'une version de Pi-Krat que cette appli ne sait pas lire.")
    if len(data["wines"]) > MAX_IMPORT:
        raise ImportError_(f"Plus de {MAX_IMPORT} vins : fichier refusé.")
    wines, problems, seen = [], [], {}
    for number, item in enumerate(data["wines"], start=1):
        name = item.get("name") if isinstance(item, dict) else None
        label = f"Vin n° {number}" + (f" (« {name} »)" if isinstance(name, str) else "")
        if not isinstance(item, dict):
            problems.append(f"{label} : illisible")
            continue
        wine, errors = parse_fields(item, today)
        if not wine:
            problems.append(f"{label} : {' ; '.join(errors)}")
            continue
        if wine.id in seen:
            problems.append(f"{label} : même vin (Nom, Type, Région, Année) que le vin n° {seen[wine.id]}")
            continue
        seen[wine.id] = number
        wines.append(wine)
    if problems:
        more = f" (et {len(problems) - 5} autre(s))" if len(problems) > 5 else ""
        raise ImportError_(f"Fichier refusé, rien n'a été importé. {'. '.join(problems[:5])}{more}.")
    return wines
