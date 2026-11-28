"""Génère pikrat/static/carte.js : contours simplifiés des régions viticoles françaises.

Source : contours des départements « version simplifiée » de github.com/gregoiredavid/france-geojson,
issus d'Admin Express (IGN), Licence ouverte Etalab. Une région viticole = un groupe de départements
(approximation volontaire : la carte sert à situer, pas à délimiter des appellations).

    python3 -I outils/carte-regions.py departements-version-simplifiee.geojson > pikrat/static/carte.js
"""
import json
import math
import sys

# Département -> région viticole. Les départements absents restent en fond de carte.
REGIONS = {
    "alsace": ["67", "68"],
    "champagne": ["51", "10"],
    "lorraine": ["54", "55", "57"],
    "bourgogne": ["21", "71", "89"],
    "beaujolais": ["69"],
    "jura": ["39"],
    "savoie": ["73", "74"],
    "bugey": ["01"],
    "rhone": ["26", "07", "84", "42"],
    "provence": ["83", "13", "04", "06"],
    "corse": ["2A", "2B"],
    "languedoc": ["34", "11", "30"],
    "roussillon": ["66"],
    "sud-ouest": ["24", "47", "32", "40", "64", "65", "31", "81", "82", "46", "12"],
    "bordeaux": ["33"],
    "loire": ["44", "49", "85", "37", "41", "36", "18", "45", "58"],
}
TOLERANCE = 2.5  # en unités de la carte (largeur ~ 1000) : environ 2 km


def project(lon, lat):
    # Équirectangulaire corrigée à la latitude moyenne de la France : fidèle à l'œil à cette échelle.
    return (lon + 5.3) * math.cos(math.radians(46.5)) * 100, (51.2 - lat) * 100


def simplify(points, tolerance):
    """Douglas-Peucker."""
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    length = math.hypot(x2 - x1, y2 - y1) or 1e-9
    far, index = 0.0, 0
    for i, (x, y) in enumerate(points[1:-1], start=1):
        distance = abs((y2 - y1) * x - (x2 - x1) * y + x2 * y1 - y2 * x1) / length
        if distance > far:
            far, index = distance, i
    if far <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[:index + 1], tolerance)[:-1] + simplify(points[index:], tolerance)


def path(geometry):
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    parts = []
    for polygon in polygons:
        points = [project(*point) for point in polygon[0]]
        middle = len(points) // 2  # anneau fermé : on simplifie ses deux moitiés (début = fin)
        ring = simplify(points[:middle + 1], TOLERANCE)[:-1] + simplify(points[middle:], TOLERANCE)
        if len(ring) >= 4:
            parts.append("M" + "L".join(f"{x:.0f} {y:.0f}" for x, y in ring) + "Z")
    return "".join(parts)


def main():
    features = json.load(open(sys.argv[1], encoding="utf-8"))["features"]
    by_code = {f["properties"]["code"]: path(f["geometry"]) for f in features}
    region_of = {code: key for key, codes in REGIONS.items() for code in codes}
    missing = [c for c in region_of if c not in by_code]
    assert not missing, f"départements introuvables : {missing}"
    regions = {key: "".join(by_code[c] for c in codes) for key, codes in REGIONS.items()}
    background = "".join(p for code, p in by_code.items() if code not in region_of)
    xs = [float(n) for d in by_code.values() for n in d.replace("M", " ").replace("L", " ").replace("Z", " ").split()[0::2]]
    ys = [float(n) for d in by_code.values() for n in d.replace("M", " ").replace("L", " ").replace("Z", " ").split()[1::2]]
    view = f"{min(xs) - 5:.0f} {min(ys) - 5:.0f} {max(xs) - min(xs) + 10:.0f} {max(ys) - min(ys) + 10:.0f}"
    print("// Généré par outils/carte-regions.py : ne pas modifier à la main.")
    print("// Contours : Admin Express (IGN) via github.com/gregoiredavid/france-geojson, Licence ouverte Etalab.")
    print(f"export const VIEWBOX = {json.dumps(view)};")
    print(f"export const BACKGROUND = {json.dumps(background)};")
    print("export const REGION_PATHS = {")
    for key, d in regions.items():
        print(f"  {json.dumps(key)}: {json.dumps(d)},")
    print("};")


if __name__ == "__main__":
    main()
