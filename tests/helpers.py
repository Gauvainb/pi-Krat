from datetime import date

from pikrat import cellar
from pikrat.service import CellarService
from pikrat.sheets import FakeSheet

TODAY = date(2026, 11, 27)
HEADER = list(cellar.COLUMNS.values())


def row(name="Chablis", type_="Blanc", region="Bourgogne", year=2022, bottles=3, grape="Chardonnay", garde=5):
    return [name, type_, region, year, bottles, grape, garde]


def make(*rows, header=HEADER, today=TODAY):
    sheet = FakeSheet({"Cave": [list(header), *[list(r) for r in rows]]})
    return CellarService(sheet, lambda: today), sheet


def fields(**changes):
    base = {"name": "Chablis", "type": "Blanc", "region": "Bourgogne", "year": "2022",
            "bottles": 3, "grape": "Chardonnay", "garde": 5}
    return {**base, **changes}
