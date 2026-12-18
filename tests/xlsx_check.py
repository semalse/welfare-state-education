"""Независимая проверка файла .xlsx: читает архив стандартной библиотекой Python и печатает JSON.

    python -X utf8 -I tests/xlsx_check.py файл.xlsx

Проверяется: архив целый (CRC всех частей), каждая часть — корректный XML, все листы объявлены
в [Content_Types].xml и в связях книги. Печатается {"names": [...], "sheets": {имя: {"rows": [[...]], "frozen": bool, "frozen_rows": число}}}:
число — число, строка — строка, пустая ячейка — null.
"""
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PR = "{http://schemas.openxmlformats.org/package/2006/relationships}"
CT = "{http://schemas.openxmlformats.org/package/2006/content-types}"


def column(ref):
    letters = re.match(r"[A-Z]+", ref).group(0)
    index = 0
    for ch in letters:
        index = index * 26 + ord(ch) - 64
    return index - 1


def main(path):
    archive = zipfile.ZipFile(path)
    assert archive.testzip() is None, "CRC mismatch"
    names = archive.namelist()
    assert len(names) == len(set(names)), "duplicate parts"
    for name in names:
        ET.fromstring(archive.read(name))  # well-formed XML
    declared = {o.get("PartName") for o in ET.fromstring(archive.read("[Content_Types].xml")).findall(f"{CT}Override")}
    root_rels = ET.fromstring(archive.read("_rels/.rels"))
    assert [r.get("Target") for r in root_rels] == ["xl/workbook.xml"]
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(archive.read("xl/_rels/workbook.xml.rels")).findall(f"{PR}Relationship")}
    for target in rels.values():
        assert f"xl/{target}" in names, f"missing part {target}"
    sheets = {}
    for sheet in ET.fromstring(archive.read("xl/workbook.xml")).find(f"{M}sheets"):
        part = "xl/" + rels[sheet.get(f"{R}id")]
        assert "/" + part in declared, f"{part} not in content types"
        tree = ET.fromstring(archive.read(part))
        grid = {}
        width = 0
        for row in tree.iter(f"{M}row"):
            r = int(row.get("r")) - 1
            for cell in row:
                c = column(cell.get("r"))
                width = max(width, c + 1)
                if cell.get("t") == "inlineStr":
                    value = "".join(t.text or "" for t in cell.iter(f"{M}t"))
                else:
                    value = float(cell.find(f"{M}v").text)
                grid[(r, c)] = value
        height = max([r for r, _ in grid] + [-1]) + 1
        sheets[sheet.get("name")] = {
            "rows": [[grid.get((r, c)) for c in range(width)] for r in range(height)],
            "frozen": tree.find(f".//{M}pane") is not None,
            "frozen_rows": int(float(tree.find(f".//{M}pane").get("ySplit", "0"))) if tree.find(f".//{M}pane") is not None else 0,
        }
    print(json.dumps({"names": names, "sheets": sheets}, ensure_ascii=False))


main(sys.argv[1])
