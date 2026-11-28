import json
import threading
import time
import unittest

from pikrat import cellar
from pikrat.service import CellarService, MissingTab, Refused
from pikrat.sheets import FakeSheet, SheetUnavailable

from .helpers import HEADER, TODAY, fields, make, row


class Initialisation(unittest.TestCase):
    def test_an_empty_file_gets_the_tab_and_headers_once(self):
        sheet = FakeSheet({"Feuille 1": []})
        service = CellarService(sheet, lambda: TODAY)
        self.assertEqual(service.load().rows, ())
        service.load()
        self.assertEqual(sheet.data, {"Feuille 1": [], "Cave": [HEADER]})
        self.assertEqual(sheet.writes, 2)

    def test_an_existing_empty_tab_gets_headers(self):
        sheet = FakeSheet({"Cave": []})
        CellarService(sheet, lambda: TODAY).load()
        self.assertEqual(sheet.data, {"Cave": [HEADER]})

    def test_a_file_with_any_content_is_never_initialised(self):
        for tabs, error in [({"Notes": [["à garder"]]}, MissingTab),
                            ({"Cave": [], "Notes": [["à garder"]]}, cellar.HeaderError),
                            ({"Cave": [["Chablis", "Blanc"]]}, cellar.HeaderError)]:
            with self.subTest(tabs=tabs):
                sheet = FakeSheet(tabs)
                with self.assertRaises(error):
                    CellarService(sheet, lambda: TODAY).load()
                self.assertEqual((sheet.data, sheet.writes), (tabs, 0))


class Quota(unittest.TestCase):
    def test_one_read_per_load_once_the_tab_is_known_and_recovery_if_it_disappears(self):
        service, sheet = make(row())
        calls = []
        for name in ("tabs", "values"):
            original = getattr(sheet, name)
            setattr(sheet, name, lambda *a, f=original, n=name: calls.append(n) or f(*a))
        service.load()
        calls.clear()
        service.move(service.load().rows[0].wine.id, 1)
        self.assertEqual(calls, ["values", "values"])
        sheet.data["Ancienne"] = sheet.data.pop("Cave")
        with self.assertRaises(SheetUnavailable):
            service.load()
        with self.assertRaises(MissingTab):
            service.load()


class Movements(unittest.TestCase):
    def test_delta_applies_to_the_stock_read_just_before_writing(self):
        service, sheet = make(row(bottles=3))
        wine_id = service.load().rows[0].wine.id
        sheet.data["Cave"][1][4] = 10  # Gemini modifie la feuille
        self.assertEqual(service.move(wine_id, -1)["total"], 9)
        self.assertEqual(sheet.data["Cave"][1], row(bottles=9))

    def test_the_row_is_found_again_after_it_moved(self):
        service, sheet = make(row())
        wine_id = service.load().rows[0].wine.id
        sheet.data["Cave"].insert(1, row(name="Autre vin", bottles=7))
        service.move(wine_id, 1)
        self.assertEqual([r[4] for r in sheet.data["Cave"][1:]], [7, 4])

    def test_never_below_zero_and_the_empty_row_stays(self):
        service, sheet = make(row(bottles=1))
        wine_id = service.load().rows[0].wine.id
        service.move(wine_id, -1)
        with self.assertRaises(Refused):
            service.move(wine_id, -1)
        self.assertEqual(sheet.data["Cave"], [HEADER, row(bottles=0)])

    def test_invalid_deltas_are_refused(self):
        service, sheet = make(row())
        wine_id = service.load().rows[0].wine.id
        for delta in (0, None, "1", 1.0, True, 100000):
            with self.subTest(delta=delta), self.assertRaises(Refused):
                service.move(wine_id, delta)
        self.assertEqual(sheet.writes, 0)

    def test_two_phones_at_once_lose_nothing(self):
        class Slow(FakeSheet):
            def values(self, tab):
                result = super().values(tab)
                time.sleep(0.002)  # élargit la fenêtre lecture -> écriture
                return result

        sheet = Slow({"Cave": [HEADER, row(bottles=0)]})
        service = CellarService(sheet, lambda: TODAY)
        wine_id = service.load().rows[0].wine.id
        threads = [threading.Thread(target=service.move, args=(wine_id, 1)) for _ in range(20)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sheet.data["Cave"][1][4], 20)

    def test_undo_reverses_only_its_own_movement_and_only_once(self):
        service, sheet = make(row(bottles=4))
        wine_id = service.load().rows[0].wine.id
        mine = service.move(wine_id, -1)
        service.move(wine_id, 2)            # l'autre téléphone
        sheet.data["Cave"][1][4] += 3       # Gemini
        self.assertEqual(service.undo(mine["id"])["total"], 9)
        with self.assertRaises(Refused):
            service.undo(mine["id"])
        self.assertEqual(sheet.data["Cave"][1][4], 9)

    def test_undo_that_would_go_negative_is_refused_and_writes_nothing(self):
        service, sheet = make(row(bottles=0))
        wine_id = service.load().rows[0].wine.id
        added = service.move(wine_id, 2)
        sheet.data["Cave"][1][4] = 1  # une bouteille bue ailleurs
        with self.assertRaises(Refused):
            service.undo(added["id"])
        self.assertEqual(sheet.data["Cave"][1][4], 1)


class Adding(unittest.TestCase):
    def test_new_wine_is_appended_following_the_sheet_column_order(self):
        header = ["Perso", "Bouteilles", "Nom", "Type", "Région", "Année", "Cépage", "Garde (ans)"]
        service, sheet = make(header=header)
        result = service.add(fields(garde=None, grape=""))
        self.assertTrue(result["created"])
        self.assertEqual(sheet.data["Cave"][1], ["", 3, "Chablis", "Blanc", "Bourgogne", 2022, "", ""])

    def test_same_identity_increments_the_line_and_changes_nothing_else(self):
        service, sheet = make(row(bottles=2, grape="", garde=""))
        result = service.add(fields(name=" CHABLIS ", bottles=3, garde=8))
        self.assertEqual((result["created"], result["total"]), (False, 5))
        self.assertEqual(sheet.data["Cave"], [HEADER, row(bottles=5, grape="", garde="")])

    def test_another_year_is_another_wine(self):
        service, sheet = make(row())
        service.add(fields(year="NM"))
        self.assertEqual(len(sheet.data["Cave"]), 3)

    def test_undo_of_a_new_wine_leaves_the_line_at_zero(self):
        service, sheet = make()
        service.undo(service.add(fields())["id"])
        self.assertEqual(sheet.data["Cave"][1][4], 0)

    def test_invalid_input_is_refused_before_any_write(self):
        service, sheet = make()
        for changes in ({"name": ""}, {"name": "=1+1"}, {"type": "Bière"}, {"year": "20"},
                        {"bottles": -1}, {"garde": 0}, {"region": {"a": 1}}):
            with self.subTest(changes=changes), self.assertRaises(Refused) as caught:
                service.add(fields(**changes))
            self.assertEqual(caught.exception.code, 400)
        self.assertEqual(sheet.writes, 0)


class ProtectedLines(unittest.TestCase):
    def test_problem_and_duplicate_lines_are_never_written(self):
        rows = [row(bottles="?"), row(name="Double"), row(name="Double", bottles=1)]
        service, sheet = make(*rows)
        broken = cellar.wine_id("Chablis", "Blanc", "Bourgogne", 2022)
        double = cellar.wine_id("Double", "Blanc", "Bourgogne", 2022)
        for wine_id, name in ((broken, "Chablis"), (double, "Double")):
            with self.assertRaises(Refused):
                service.move(wine_id, 1)
            with self.assertRaises(Refused):
                service.add(fields(name=name))
            with self.assertRaises(Refused):
                service.edit(wine_id, fields(name=name), fields(name=name, bottles=1))
        self.assertEqual((sheet.data["Cave"], sheet.writes), ([HEADER, *rows], 0))

    def test_missing_header_blocks_every_write(self):
        header = [t for t in HEADER if t != "Cépage"]
        service, sheet = make(["Chablis", "Blanc", "Bourgogne", 2022, 3, 5], header=header)
        wine_id = cellar.wine_id("Chablis", "Blanc", "Bourgogne", 2022)
        for action in (lambda: service.move(wine_id, 1), lambda: service.add(fields()),
                       lambda: service.edit(wine_id, fields(), fields(bottles=1))):
            with self.assertRaises(cellar.HeaderError):
                action()
        self.assertEqual(sheet.writes, 0)

    def test_outage_is_reported_and_undo_stays_possible_afterwards(self):
        service, sheet = make(row(bottles=1))
        mine = service.move(service.load().rows[0].wine.id, 1)
        sheet.down = True
        with self.assertRaises(SheetUnavailable):
            service.undo(mine["id"])
        sheet.down = False
        self.assertEqual(service.undo(mine["id"])["total"], 1)


class Editing(unittest.TestCase):
    def setUp(self):
        self.service, self.sheet = make(row() + ["note perso"], row(name="Autre"), header=HEADER + ["Note"])
        self.wine_id = self.service.load().rows[0].wine.id

    def test_only_changed_cells_are_written(self):
        self.sheet.data["Cave"][1][1] = "blanc"  # casse saisie à la main : conservée
        result = self.service.edit(self.wine_id, fields(), fields(name="Chablis 1er Cru", garde=None))
        self.assertEqual(result["changed"], 2)
        self.assertEqual(self.sheet.data["Cave"][1],
                         ["Chablis 1er Cru", "blanc", "Bourgogne", 2022, 3, "Chardonnay", "", "note perso"])

    def test_refused_when_the_line_changed_since_the_form_opened(self):
        self.sheet.data["Cave"][1][4] = 1
        with self.assertRaises(Refused):
            self.service.edit(self.wine_id, fields(), fields(bottles=6))
        self.assertEqual(self.sheet.writes, 0)

    def test_refused_when_it_would_create_a_duplicate(self):
        with self.assertRaises(Refused):
            self.service.edit(self.wine_id, fields(), fields(name="autre"))
        self.assertEqual(self.sheet.writes, 0)


if __name__ == "__main__":
    unittest.main()


class Deletion(unittest.TestCase):
    def test_deletes_the_whole_row_even_at_zero_stock(self):
        service, sheet = make(row(bottles=0), row(name="Morgon", type_="Rouge"))
        wine = service.load().rows[0].wine
        self.assertEqual(service.delete(wine.id, fields(bottles=0))["name"], "Chablis")
        self.assertEqual(sheet.data["Cave"], [HEADER, row(name="Morgon", type_="Rouge")])

    def test_refused_if_the_row_changed_since_it_was_shown(self):
        service, sheet = make(row())
        wine_id = service.load().rows[0].wine.id
        sheet.data["Cave"][1][4] = 7  # l'autre téléphone ou Gemini
        with self.assertRaises(Refused):
            service.delete(wine_id, fields())
        self.assertEqual(len(sheet.data["Cave"]), 2)


class Importing(unittest.TestCase):
    """PK-1.6 : import d'une cave (export de l'APK ou réponse du serveur) dans la feuille."""

    @staticmethod
    def file(*wines):
        return {"format": "pikrat-cave", "version": 1, "wines": [fields(**w) for w in wines]}

    def test_merge_adds_bottles_creates_others_in_one_write_and_keeps_problem_lines(self):
        service, sheet = make(row(bottles=2), row(name="Cassé", bottles="?"))
        result = service.import_file(self.file({"bottles": 4}, {"name": "Arbois"}), "merge")
        self.assertEqual(result, {"added": 1, "updated": 1, "bottles": 7})
        self.assertEqual(sheet.data["Cave"], [HEADER, row(bottles=6), row(name="Cassé", bottles="?"),
                                              ["Arbois", "Blanc", "Bourgogne", 2022, 3, "Chardonnay", 5]])
        self.assertEqual(sheet.writes, 1)

    def test_replace_keeps_only_the_file_and_the_header(self):
        service, sheet = make(row(), row(name="Cassé", bottles="?"))
        service.import_file(self.file({"name": "Arbois", "garde": None}), "replace")
        self.assertEqual(sheet.data["Cave"], [HEADER, ["Arbois", "Blanc", "Bourgogne", 2022, 3, "Chardonnay", ""]])

    def test_invalid_files_and_blocked_wines_write_nothing(self):
        service, sheet = make(row(bottles="?"), row(name="Plein", bottles=9998))
        bad = [None, [], {}, {"wines": "x"}, {"format": "pikrat-cave", "version": 2, "wines": []},
               {"format": "pikrat-cave", "version": True, "wines": []},
               self.file({}, {"bottles": -1}), self.file({"name": "Arbois"}, {"name": " ARBOIS "})]
        for data in bad:
            with self.subTest(data=data), self.assertRaises(Refused) as caught:
                service.import_file(data, "merge")
            self.assertEqual(caught.exception.code, 400)
        for data in (self.file({}), self.file({"name": "Plein", "bottles": 2})):
            with self.assertRaises(Refused):
                service.import_file(data, "merge")
        with self.assertRaises(Refused):
            service.import_file(self.file({}), "autre")
        self.assertEqual(sheet.writes, 0)

    def test_the_server_response_imports_as_is_and_pending_undo_is_cleared(self):
        source, _ = make(row(), row(name="Morgon", type_="Rouge", bottles=1))
        from pikrat.server import snapshot
        exported = snapshot(source, "Pi-Krat", None)
        service, sheet = make()
        mine = service.add(fields(name="Autre"))
        service.import_file(json.loads(json.dumps(exported)), "replace")
        self.assertEqual([r[0] for r in sheet.data["Cave"][1:]], ["Chablis", "Morgon"])
        with self.assertRaises(Refused):
            service.undo(mine["id"])
