"""Make a small sample from read-only course exports and company workbooks."""
import argparse
import csv
from pathlib import Path
import re
import shutil
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / ("src/importer" if (root / "src/importer").is_dir() else "src")))
from legacy import identifier, import_snapshot


def copy_report(source, target, delimiter, keep):
    with source.open(encoding="cp1252", newline="") as incoming, target.open("w", encoding="cp1252", newline="") as outgoing:
        writer = csv.writer(outgoing, delimiter=delimiter)
        for row in csv.reader(incoming, delimiter=delimiter):
            if keep(row):
                writer.writerow(row)


def main(exports, company, output, products):
    data = import_snapshot(exports, company)
    ids = {identifier(key) for key in products}
    if not 1 <= len(ids) <= 3 or not ids <= data["products"].keys():
        raise ValueError("Select one to three valid course products.")
    items = {line["item"] for key in ids for part in (data["products"], data["old"])
             for line in part.get(key, {}).get("lines", [])}
    vendors = {record["supplier"] for item in items for record in data["conditions"].get(item, [])}
    currencies = {record["currency"] for item in items for record in data["conditions"].get(item, [])}
    out_sap, out_company = output / "exports", output / "company_files"
    out_sap.mkdir(parents=True, exist_ok=True)
    (out_company / "Old Product Bom").mkdir(parents=True, exist_ok=True)
    (out_company / "price_lists").mkdir(parents=True, exist_ok=True)

    def bom(row):
        if row and row[0].strip().isdigit():
            return identifier(row[0]) in ids
        if row and row[0] == "*":
            subtotal = re.search(r"Material cost (\d+)", " ".join(row))
            return bool(subtotal and identifier(subtotal[1]) in ids)
        return not row or row[0] != "**"

    def conditions(row):
        if row and row[0].strip().isdigit():
            return identifier(row[2]) in items
        return not row or row[0] not in {"*", "**"}

    def select(row, keys):
        return not row or not row[0].strip().isdigit() or identifier(row[0]) in keys

    for name, sep, filter_row in [
        ("SAP_EXPORT_BOM.csv", ";", bom),
        ("SAP_EXPORT_COSTED_BOM.csv", ";", bom),
        ("SAP_EXPORT_PRICE_CONDITIONS.csv", ";", conditions),
        ("SE16_MARA.txt", "\t", lambda row: select(row, items | ids)),
        ("SE16_LFA1.txt", "\t", lambda row: select(row, vendors)),
        ("SE16_TCURR.txt", "\t", lambda row: not row or row[0] != "M" or row[1] in currencies),
    ]:
        copy_report(exports / name, out_sap / name, sep, filter_row)
    for path in company.rglob("*.xlsx"):
        old = re.match(r"OldBOM_FY\d{4}_(\d+)_", path.name, re.I)
        price = re.match(r"PriceList_(\d+)_", path.name, re.I)
        if old and identifier(old[1]) in ids:
            shutil.copyfile(path, out_company / "Old Product Bom" / path.name)
        if price and identifier(price[1]) in items:
            shutil.copyfile(path, out_company / "price_lists" / path.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exports", type=Path)
    parser.add_argument("company", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("products", nargs="+")
    main(**vars(parser.parse_args()))
