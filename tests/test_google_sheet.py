"""L'accès Google est testé avec une session HTTP factice : aucun appel réel."""
import unittest
from urllib.parse import unquote

from pikrat.sheets import GoogleSheet, SheetUnavailable, column_letter


class Response:
    def __init__(self, status, payload):
        self.status_code, self.payload, self.text = status, payload, ""

    def json(self):
        return self.payload


class Session:
    def __init__(self, status=200, error=None):
        self.calls, self.status, self.error = [], status, error

    def request(self, method, url, **kwargs):
        if self.error:
            raise self.error
        self.calls.append((method, unquote(url.split("/spreadsheets/ID", 1)[1]), kwargs))
        if url.endswith("/spreadsheets/ID"):
            return Response(self.status, {"sheets": [{"properties": {"title": "Cave", "sheetId": 7}}]})
        return Response(self.status, {"values": [["Nom"]]})


class Requests(unittest.TestCase):
    def setUp(self):
        self.session = Session()
        self.sheet = GoogleSheet("ID", self.session)

    def test_reads(self):
        self.assertEqual(self.sheet.tabs(), {"Cave": 7})
        self.assertEqual(self.sheet.values("Cave"), [["Nom"]])
        method, path, kwargs = self.session.calls[1]
        self.assertEqual((method, path, kwargs["params"]),
                         ("GET", "/values/'Cave'", {"valueRenderOption": "FORMULA"}))
        self.assertEqual(kwargs["timeout"], 15)

    def test_cells_and_header_are_written_raw(self):
        self.sheet.write_cells("Cave", [(14, 4, 2), (14, 27, "=x")])
        self.sheet.write_header("Cave", list("abcdefg"))
        _, path, kwargs = self.session.calls[0]
        self.assertEqual(path, "/values:batchUpdate")
        self.assertEqual(kwargs["json"], {"valueInputOption": "RAW", "data": [
            {"range": "'Cave'!E14", "values": [[2]]}, {"range": "'Cave'!AB14", "values": [["=x"]]}]})
        method, path, kwargs = self.session.calls[1]
        self.assertEqual((method, path, kwargs["params"]),
                         ("PUT", "/values/'Cave'!A1:G1", {"valueInputOption": "RAW"}))

    def test_append_uses_append_cells_with_literal_values(self):
        self.sheet.append_row("Cave", ["=1+1", 0, "", None])
        request = self.session.calls[-1][2]["json"]["requests"][0]["appendCells"]
        self.assertEqual((request["sheetId"], request["fields"]), (7, "userEnteredValue"))
        self.assertEqual(request["rows"][0]["values"], [
            {"userEnteredValue": {"stringValue": "=1+1"}}, {"userEnteredValue": {"numberValue": 0}}, {}, {}])

    def test_delete_removes_exactly_the_sheet_row(self):
        self.sheet.delete_row("Cave", 14)
        request = self.session.calls[-1][2]["json"]["requests"][0]["deleteDimension"]
        self.assertEqual(request["range"], {"sheetId": 7, "dimension": "ROWS", "startIndex": 13, "endIndex": 14})

    def test_every_failure_becomes_unavailable(self):
        for session in (Session(status=403), Session(error=OSError("réseau"))):
            with self.assertRaises(SheetUnavailable):
                GoogleSheet("ID", session).tabs()

    def test_column_letters(self):
        self.assertEqual([column_letter(i) for i in (0, 25, 26, 701, 702)], ["A", "Z", "AA", "ZZ", "AAA"])


if __name__ == "__main__":
    unittest.main()
