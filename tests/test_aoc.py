"""GAU-17 : lecture de la section « Encépagement » des cahiers des charges INAO (outils/aoc_generer.py)."""
import importlib.util
import unittest
from pathlib import Path

_spec = importlib.util.spec_from_file_location("aoc_generer", Path(__file__).parent.parent / "outils" / "aoc_generer.py")
aoc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(aoc)

AJACCIO = """
V. - Encépagement
a) - Les vins blancs sont issus des cépages suivants :
- cépage principal : vermentino B (malvoisie de Corse) ;
- cépages accessoires : biancu gentile B, codivarta B, genovese B, ugni blanc B (rossola).
b) - Les vins rouges et rosés sont issus des cépages suivants :
- cépages principaux : barbaroux Rs (barbarossa), nielluccio N, sciaccarello N ;
- cépages accessoires : aleatico N, carcajolo N, carignan N.
2°- Règles de proportion à l'exploitation
La proportion du cépage vermentino B est supérieure ou égale à 80 %.
"""


class Section(unittest.TestCase):
    def test_principaux_sans_accessoires_ni_regles(self):
        sec = aoc.section(AJACCIO, "Ajaccio")
        self.assertEqual(aoc.principaux(sec), ["vermentino B", "barbaroux Rs", "nielluccio N", "sciaccarello N"])

    def test_varietes_d_adaptation_ecartees(self):
        text = ("\n1°- Encépagement\nLes vins sont exclusivement issus des cépages suivants : - les cépages principaux : "
                "Chardonnay B, Meunier N, Pinot noir N. - et la variété « d'intérêt à fin d'adaptation » : Voltis B, sous réserve.\n")
        self.assertEqual(aoc.principaux(aoc.section(text, "Champagne")), ["chardonnay B", "meunier N", "pinot noir N"])

    def test_seul_cepage_et_synonymes(self):
        text = "\nV. ― Encépagement\nLes vins sont issus du seul cépage côt N.\nVI. ― Conduite\n"
        self.assertEqual(aoc.principaux(aoc.section(text, "Cahors")), ["cot N"])

    def test_cahier_groupe_sans_l_appellation_refuse(self):
        # Ne jamais prendre les cépages d'une autre appellation du même PDF.
        text = ("Cahier des charges de l'appellation d'origine contrôlée « Cassis »\n1°- Encépagement\n"
                "Les vins sont issus du cépage clairette B.\n"
                "Cahier des charges de l'appellation d'origine contrôlée « Bandol »\n1°- Encépagement\n"
                "Les vins sont issus du cépage mourvèdre N.\n")
        self.assertEqual(aoc.section(text, "Montrachet"), "GROUPE")
        self.assertEqual(aoc.principaux(aoc.section(text, "Bandol")), ["mourvèdre N"])


class Types(unittest.TestCase):
    def test_couleur_du_nom_et_cepage_gris(self):
        self.assertEqual(aoc.types("Alsace", [("Alsace pinot gris", "Vin tranquille"), ("Alsace rouge", "Vin tranquille")],
                                   ["pinot gris G"]), ["Blanc", "Rouge"])

    def test_sans_couleur_dans_le_nom_d_apres_les_cepages(self):
        self.assertEqual(aoc.types("Pauillac", [("Pauillac", "Vin tranquille")], ["merlot N"]), ["Rouge"])
        self.assertEqual(aoc.types("Tavel", [("Tavel", "Vin tranquille")], ["grenache N", "clairette B"]), ["Rosé"])

    def test_effervescents_et_fortifies(self):
        self.assertEqual(aoc.types("Champagne", [("Champagne rosé", "Vin mousseux")], []), ["Champagne rosé"])
        self.assertEqual(aoc.types("Banyuls", [("Banyuls", "Vin doux naturel")], []), ["Fortifié"])


if __name__ == "__main__":
    unittest.main()
