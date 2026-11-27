import unittest
from datetime import date

from pikrat import cellar

from .helpers import HEADER, TODAY, row


def parse(*rows, header=HEADER):
    return cellar.parse_sheet([header, *rows], TODAY)


class Reading(unittest.TestCase):
    def test_columns_are_found_by_title_in_any_order_and_extras_ignored(self):
        header = ["Note", "Bouteilles", "annee", "NOM", "Type", "Région", "Garde (ans)", "Cépage"]
        sheet = parse(["x", "2", "nm", "Brut", "champagne", "Champagne", "", ""], header=header)
        wine = sheet.rows[0].wine
        self.assertEqual((wine.name, wine.type, wine.year, wine.bottles, wine.garde),
                         ("Brut", "Champagne", "NM", 2, None))
        self.assertEqual(sheet.columns["bottles"], 1)

    def test_all_eleven_types_are_accepted(self):
        sheet = parse(*[row(name=f"v{i}", type_=t) for i, t in enumerate(cellar.TYPES)])
        self.assertEqual([r.wine.type for r in sheet.rows], list(cellar.TYPES))
        self.assertEqual(len(cellar.TYPES), 11)

    def test_missing_or_duplicated_header_blocks_everything(self):
        with self.assertRaises(cellar.HeaderError) as caught:
            parse(header=[t for t in HEADER if t != "Bouteilles"])
        self.assertEqual(caught.exception.missing, ["Bouteilles"])
        with self.assertRaises(cellar.HeaderError) as caught:
            parse(header=HEADER + ["nom"])
        self.assertEqual(caught.exception.duplicated, ["Nom"])
        with self.assertRaises(cellar.HeaderError):
            cellar.parse_sheet([], TODAY)

    def test_invalid_rows_are_reported_with_their_line_number(self):
        bad = [row(name=""), row(type_="Jaune"), row(region=""), row(year="20XX?"), row(year=1899),
               row(year=2027), row(bottles=""), row(bottles=-1), row(bottles=1.5), row(bottles="deux"),
               row(bottles="=2+1"), row(garde="5 ans"), row(garde=0), row(garde=101),
               row(name="=HYPERLINK(1)"), row(bottles=True)]
        for values in bad:
            with self.subTest(values=values):
                sheet = parse(values)
                self.assertEqual(len(sheet.rows), 0)
                self.assertEqual(sheet.problems[0].number, 2)

    def test_blank_lines_are_ignored_and_short_rows_accepted(self):
        sheet = parse([], ["", "", "", "", "", "", ""], ["Vin", "Rouge", "Jura", "2020", 1])
        self.assertEqual([(r.number, r.wine.name) for r in sheet.rows], [(4, "Vin")])
        self.assertEqual(sheet.problems, ())

    def test_duplicates_are_both_flagged_even_with_other_case_accents_and_spaces(self):
        sheet = parse(row(), row(name="  chablis ", region="BOURGOGNE", bottles=9), row(year=2021))
        self.assertEqual([r.number for r in sheet.rows], [4])
        self.assertEqual([p.number for p in sheet.problems], [2, 3])
        self.assertIn("ligne 3", sheet.problems[0].reasons[0])

    def test_an_invalid_twin_makes_the_valid_row_untouchable(self):
        sheet = parse(row(), row(bottles="?", year=2022.0))
        self.assertEqual(len(sheet.rows), 0)
        self.assertEqual([p.number for p in sheet.problems], [2, 3])


class Guard(unittest.TestCase):
    def status(self, today, **changes):
        values = {"name": "v", "type": "Blanc", "region": "r", "year": 2022, "bottles": 1, "garde": 5, **changes}
        garde = cellar.garde_of(cellar.Wine(**values), today)
        return garde and (garde.status, garde.end_year)

    def test_boundaries(self):
        for today, expected in [(date(2027, 6, 29), "ok"), (date(2027, 6, 30), "soon"),
                                (date(2027, 12, 31), "soon"), (date(2028, 1, 1), "expired")]:
            with self.subTest(today=today):
                self.assertEqual(self.status(today), (expected, 2027))

    def test_no_alert_without_stock_vintage_or_duration(self):
        later = date(2040, 1, 1)
        self.assertIsNone(self.status(later, bottles=0))
        self.assertIsNone(self.status(later, year="NM"))
        self.assertIsNone(self.status(later, garde=None))


if __name__ == "__main__":
    unittest.main()
