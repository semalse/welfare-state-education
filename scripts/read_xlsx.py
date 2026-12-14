"""Минимальное чтение листов .xlsx без сторонних библиотек.

Файл .xlsx — это zip-архив с XML внутри. Здесь читаются только значения
ячеек (без форматов и формул), чего достаточно для аудита.
"""

import re
import zipfile
import xml.etree.ElementTree as ET

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def _col_index(ref):
    letters = re.match(r"[A-Z]+", ref).group(0)
    n = 0
    for ch in letters:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def sheet_names(path):
    with zipfile.ZipFile(path) as z:
        wb = z.read("xl/workbook.xml").decode("utf-8")
    return re.findall(r'<sheet [^>]*name="([^"]+)"', wb)


def read_sheet(path, name, max_rows=None):
    """Возвращает список строк; каждая строка — список строковых значений."""
    with zipfile.ZipFile(path) as z:
        wb = z.read("xl/workbook.xml").decode("utf-8")
        rels = z.read("xl/_rels/workbook.xml.rels").decode("utf-8")
        rid = re.search(r'<sheet [^>]*name="%s"[^>]*r:id="([^"]+)"' % re.escape(name), wb).group(1)
        target = None
        for rel in re.findall(r"<Relationship [^>]*/>", rels):
            if f'Id="{rid}"' in rel:
                target = re.search(r'Target="([^"]+)"', rel).group(1)
        target = target.lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target

        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for _, el in ET.iterparse(z.open("xl/sharedStrings.xml")):
                if el.tag == NS + "si":
                    shared.append("".join(t.text or "" for t in el.iter(NS + "t")))
                    el.clear()

        rows = []
        for _, el in ET.iterparse(z.open(target)):
            if el.tag != NS + "row":
                continue
            cells = {}
            for c in el.findall(NS + "c"):
                kind = c.get("t")
                if kind == "inlineStr":
                    val = "".join(t.text or "" for t in c.iter(NS + "t"))
                else:
                    v = c.find(NS + "v")
                    val = v.text if v is not None else ""
                    if kind == "s" and val != "":
                        val = shared[int(val)]
                cells[_col_index(c.get("r"))] = val
            width = max(cells) + 1 if cells else 0
            rows.append([cells.get(i, "") for i in range(width)])
            el.clear()
            if max_rows and len(rows) >= max_rows:
                break
        return rows
