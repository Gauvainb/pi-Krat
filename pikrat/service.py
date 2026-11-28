"""Opérations sur la cave. Chaque écriture relit la feuille juste avant, sous un verrou unique.

Le verrou sérialise les deux téléphones. Il ne protège pas d'une écriture de Gemini ou d'une
saisie manuelle tombant entre la relecture et l'écriture : l'API Sheets n'offre pas ici
d'écriture conditionnelle.
"""
import secrets
import threading
from collections import OrderedDict

from . import cellar
from .sheets import SheetUnavailable

MAX_MOVEMENTS = 500


class Refused(Exception):
    """Demande refusée sans rien écrire. `code` est le statut HTTP correspondant."""

    def __init__(self, message, code=409):
        super().__init__(message)
        self.code = code


class MissingTab(Exception):
    """Le fichier contient des données mais pas d'onglet « Cave » : on n'y touche pas."""


class CellarService:
    def __init__(self, sheet, today):
        self.sheet = sheet
        self.today = today  # fonction sans argument -> date du jour (Europe/Paris en production)
        self.lock = threading.RLock()
        self.movements = OrderedDict()  # id -> (wine_id, delta) ; en mémoire, perdu au redémarrage
        self.tab_seen = False

    def _read(self):
        # Quota Google : 60 lectures par minute pour le compte de service. Une fois l'onglet
        # trouvé, une lecture de la cave ne coûte plus qu'un seul appel.
        if self.tab_seen:
            try:
                values = self.sheet.values(cellar.TAB)
            except SheetUnavailable:
                self.tab_seen = False  # onglet supprimé ou renommé ? revérifié au prochain appel
                raise
            if values:
                return cellar.parse_sheet(values, self.today())
        tabs = self.sheet.tabs()
        values = self.sheet.values(cellar.TAB) if cellar.TAB in tabs else []
        if not values and all(not self.sheet.values(title) for title in tabs):
            # Seul cas d'initialisation : aucun onglet du fichier ne contient quoi que ce soit.
            if cellar.TAB not in tabs:
                self.sheet.add_tab(cellar.TAB)
            self.sheet.write_header(cellar.TAB, list(cellar.COLUMNS.values()))
            values = self.sheet.values(cellar.TAB)
        elif cellar.TAB not in tabs:
            raise MissingTab(f"onglet « {cellar.TAB} » absent")
        self.tab_seen = True
        return cellar.parse_sheet(values, self.today())

    def load(self):
        with self.lock:
            return self._read()

    @staticmethod
    def _find(sheet, wine_id):
        for row in sheet.rows:
            if row.wine.id == wine_id:
                return row
        if any(p.wine_id == wine_id for p in sheet.problems):
            raise Refused("Ce vin est sur une ligne à vérifier dans Sheets : rien n'a été modifié.")
        raise Refused("Ce vin n'est plus dans la feuille (modifié ailleurs ?). Liste actualisée.", 404)

    def _remember(self, wine_id, delta):
        movement = secrets.token_hex(8)
        self.movements[movement] = (wine_id, delta)
        while len(self.movements) > MAX_MOVEMENTS:
            self.movements.popitem(last=False)
        return movement

    def _shift(self, sheet, wine_id, delta):
        row = self._find(sheet, wine_id)
        total = row.wine.bottles + delta
        if total < 0:
            raise Refused(f"Stock insuffisant : il reste {row.wine.bottles} bouteille(s).")
        if total > cellar.MAX_BOTTLES:
            raise Refused(f"Maximum {cellar.MAX_BOTTLES} bouteilles par ligne.")
        self.sheet.write_cells(cellar.TAB, [(row.number, sheet.columns["bottles"], total)])
        return row.wine, total

    def move(self, wine_id, delta):
        """Ajoute ou retire des bouteilles par rapport au stock lu à l'instant."""
        if type(delta) is not int or delta == 0 or abs(delta) > cellar.MAX_BOTTLES:
            raise Refused("Mouvement invalide.", 400)
        with self.lock:
            wine, total = self._shift(self._read(), wine_id, delta)
            return {"id": self._remember(wine_id, delta), "delta": delta, "name": wine.name, "total": total}

    def undo(self, movement_id):
        """Applique l'inverse d'un mouvement fait par l'appli ; les autres changements restent."""
        with self.lock:
            if movement_id not in self.movements:
                raise Refused("Mouvement déjà annulé ou expiré.", 404)
            wine_id, delta = self.movements[movement_id]
            wine, total = self._shift(self._read(), wine_id, -delta)
            del self.movements[movement_id]
            return {"delta": -delta, "name": wine.name, "total": total}

    def _validated(self, fields):
        wine, errors = cellar.parse_fields(fields, self.today())
        if errors:
            raise Refused(" ; ".join(errors), 400)
        return wine

    def add(self, fields):
        """Nouveau vin, ou ajout de bouteilles à la ligne qui a la même identité."""
        wine = self._validated(fields)
        with self.lock:
            sheet = self._read()
            if any(p.wine_id == wine.id for p in sheet.problems):
                raise Refused("Ce vin figure sur une ligne à vérifier dans Sheets : corrigez-la d'abord.")
            existing = next((r for r in sheet.rows if r.wine.id == wine.id), None)
            if existing:
                total = existing.wine.bottles
                if wine.bottles:
                    _, total = self._shift(sheet, wine.id, wine.bottles)
                created = False
            else:
                line = [""] * sheet.width
                for field, column in sheet.columns.items():
                    value = getattr(wine, field)
                    line[column] = "" if value is None else value
                self.sheet.append_row(cellar.TAB, line)
                total, created = wine.bottles, True
            movement = self._remember(wine.id, wine.bottles) if wine.bottles else None
            return {"id": movement, "delta": wine.bottles, "name": wine.name, "total": total, "created": created}

    def edit(self, wine_id, seen, fields):
        """Modifie une fiche. `seen` = valeurs affichées à l'ouverture du formulaire.

        Seules les cellules réellement changées sont écrites ; refus si la ligne a changé depuis.
        """
        wine = self._validated(fields)
        before = self._validated(seen)
        with self.lock:
            sheet = self._read()
            row = self._find(sheet, wine_id)
            if row.wine != before:
                raise Refused("Cette fiche a changé entre-temps : rouvrez-la.")
            if wine.id != wine_id and (
                any(r.wine.id == wine.id for r in sheet.rows)
                or any(p.wine_id == wine.id for p in sheet.problems)
            ):
                raise Refused("Un autre vin a déjà ce Nom, ce Type, cette Région et cette Année.")
            cells = []
            for field, column in sheet.columns.items():
                new = getattr(wine, field)
                if new != getattr(row.wine, field):
                    cells.append((row.number, column, "" if new is None else new))
            if cells:
                self.sheet.write_cells(cellar.TAB, cells)
            return {"name": wine.name, "changed": len(cells)}

    def import_file(self, data, mode):
        """Importe un fichier (export Pi-Krat ou réponse de GET /api/wines), validé en entier d'abord.

        « merge » : ajoute les bouteilles aux vins de même identité, crée les autres ; les autres
        lignes (dont les lignes à vérifier) ne sont pas touchées. « replace » : l'onglet ne contient
        plus que ces vins. Dans les deux cas, une seule écriture.
        """
        if mode not in ("merge", "replace"):
            raise Refused("Mode d'import inconnu.", 400)
        try:
            wines = cellar.read_import(data, self.today())
        except cellar.ImportError_ as error:
            raise Refused(str(error), 400) from None
        with self.lock:
            sheet = self._read()
            values = self.sheet.values(cellar.TAB)

            def line_of(wine):
                line = [""] * sheet.width
                for field, column in sheet.columns.items():
                    value = getattr(wine, field)
                    line[column] = "" if value is None else value
                return line

            if mode == "replace":
                width = max([sheet.width, *(len(v) for v in values)])
                self.sheet.replace_all(cellar.TAB, [values[0], *map(line_of, wines)], len(values), width)
                added, updated = len(wines), 0
            else:
                blocked = next((w for w in wines if any(p.wine_id == w.id for p in sheet.problems)), None)
                if blocked:
                    raise Refused(f"« {blocked.name} » figure sur une ligne à vérifier : corrigez-la d'abord.")
                rows = {r.wine.id: r for r in sheet.rows}
                cells, new = [], []
                for wine in wines:
                    row = rows.get(wine.id)
                    if row:
                        total = row.wine.bottles + wine.bottles
                        if total > cellar.MAX_BOTTLES:
                            raise Refused(f"« {wine.name} » dépasserait {cellar.MAX_BOTTLES} bouteilles.")
                        cells.append((row.number, sheet.columns["bottles"], total))
                    else:
                        new.append(line_of(wine))
                self.sheet.import_rows(cellar.TAB, cells, new)
                added, updated = len(new), len(cells)
            self.movements.clear()  # les « Annuler » en attente ne correspondent plus à rien
            return {"added": added, "updated": updated, "bottles": sum(w.bottles for w in wines)}

    def delete(self, wine_id, seen):
        """Supprime la ligne entière, quel que soit le stock. Refus si la fiche a changé depuis."""
        before = self._validated(seen)
        with self.lock:
            sheet = self._read()
            row = self._find(sheet, wine_id)
            if row.wine != before:
                raise Refused("Cette fiche a changé entre-temps : rouvrez-la.")
            self.sheet.delete_row(cellar.TAB, row.number)
            return {"name": row.wine.name}
