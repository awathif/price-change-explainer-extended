"""Parse the SAP text downloads and the company's Excel workbooks."""
import argparse
from collections import defaultdict
import csv
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
import io
import json
from pathlib import Path
import re
from zipfile import BadZipFile, ZipFile

from openpyxl import load_workbook
from openpyxl.utils.datetime import from_excel

MAX_FILE = 10 * 1024 * 1024
MAX_ROWS = 20000


def check_file(path):
    if not path.is_file() or path.is_symlink() or path.stat().st_size > MAX_FILE:
        raise ValueError(f"{path.name}: expected a regular file under 10 MB.")


def text(value):
    return str(value).strip() if value is not None else ""


def identifier(value):
    raw = text(value)
    if not re.fullmatch(r"\d{1,18}(?:\.0)?", raw):
        raise ValueError("Invalid SAP identifier.")
    return str(int(raw.split(".")[0]))


def number(value, sap=False):
    raw = re.sub(r"\s", "", text(value))
    raw = re.sub(r"^[A-Z]{3}|[A-Z]{3}$", "", raw)
    if raw.endswith("-"):
        raw = "-" + raw[:-1]
    if sap:
        raw = raw.replace(".", "").replace(",", ".")
    elif "," in raw:
        raw = raw.replace(",", "") if "." in raw else raw.replace(",", ".")
    result = Decimal(raw)
    if not result.is_finite() or abs(result) >= Decimal("1e12"):
        raise ValueError("Invalid amount.")
    return result


def positive(value, sap=False):
    amount = number(value, sap)
    if amount <= 0:
        raise ValueError("Expected a positive amount.")
    return amount


def day(value, epoch=None):
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    raw = text(value)
    if epoch and re.fullmatch(r"\d{5}(?:\.0)?", raw):
        return from_excel(float(raw), epoch).date().isoformat()
    for pattern in ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y", "%d-%b-%y", "%d-%b-%Y", "%Y%m%d", "%d/%m/%y"):
        try:
            return datetime.strptime(raw, pattern).date().isoformat()
        except ValueError:
            pass
    raise ValueError("Unrecognised date.")


def origin(path, row, sheet=None):
    return {"file": path.name, "row": row, **({"sheet": sheet} if sheet else {})}


def read_sap(path, first_column, delimiter):
    check_file(path)
    raw = path.read_bytes()
    try:
        content = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        content = raw.decode("cp1252", errors="replace")
    reader = csv.reader(io.StringIO(content, newline=""), delimiter=delimiter)
    header, rows, metadata = None, [], {}
    for cells in reader:
        if reader.line_num > MAX_ROWS:
            raise ValueError(f"{path.name}: report has too many rows.")
        cells = [cell.strip() for cell in cells]
        if not cells:
            continue
        detail = re.search(r"Costing date:\s*(\d{2}\.\d{2}\.\d{4})", " ".join(cells))
        if detail:
            metadata["date"] = day(detail[1])
        if cells[0] == first_column:
            header = cells
        elif header and (cells[0].isdigit() or first_column == "KURST" and cells[0] == "M"):
            rows.append((dict(zip(header, cells)), origin(path, reader.line_num)))
        elif cells[0] == "*" and len(cells) >= 9 and cells[8]:
            subtotal = re.search(r"Material cost (\d+)", " ".join(cells))
            if subtotal:
                metadata.setdefault("totals", {})[identifier(subtotal[1])] = str(number(cells[8], sap=True))
    if not rows:
        raise ValueError(f"{path.name}: no data rows found.")
    return rows, metadata


def workbook(path):
    check_file(path)
    with ZipFile(path) as archive:
        if len(archive.infolist()) > 250 or sum(part.file_size for part in archive.infolist()) > 30 * MAX_FILE:
            raise ValueError("Workbook archive exceeds size limits.")
        if any(part.filename.lower().startswith(("xl/external", "xl/vbaproject")) for part in archive.infolist()):
            raise ValueError("External links or macros are unsupported.")
    return load_workbook(path, read_only=True, data_only=True, keep_links=False)


def sheet_rows(sheet):
    if (sheet.max_row or 0) > MAX_ROWS or (sheet.max_column or 0) > 80:
        raise ValueError("Worksheet exceeds size limits.")
    return enumerate(sheet.iter_rows(max_row=sheet.max_row or MAX_ROWS, max_col=sheet.max_column or 80,
                                     values_only=True), 1)


def normalized_name(value):
    name = " ".join(re.findall(r"[a-z0-9]+", text(value).casefold()))
    return re.sub(r" (sdn bhd|gmbh|co ltd|jsc|pte ltd|ltd)$", "", name)


def supplier_id(value, vendors, allowed):
    name = normalized_name(value)
    exact = [key for key, label in vendors.items() if normalized_name(label) == name]
    if len(exact) == 1:
        return exact[0]
    if len(name.split()) < 2:
        return None
    prefixes = [key for key in allowed if normalized_name(vendors.get(key, "")).startswith(name + " ")]
    return prefixes[0] if len(prefixes) == 1 else None


COLUMNS = {
    "date": ("date", "eff. date", "effective", "effective date", "valid from"),
    "supplier": ("supplier", "supplier name", "vendor"),
    "currency": ("cur", "ccy", "curr", "currency"),
    "price": ("new price", "unit price", "price", "after"),
    "per": ("per", "uom qty", "price unit"),
    "reason": ("why", "remarks", "reason (supplier)", "supplier remarks", "reason"),
}


def price_rows(path, item, vendors, allowed, warnings):
    book = workbook(path)
    found = False
    try:
        for sheet in book:
            columns, supplier = {}, ""
            for index, row in sheet_rows(sheet):
                labels = {text(value).casefold(): pos for pos, value in enumerate(row) if value is not None}
                matches = {name: labels[alias] for name, aliases in COLUMNS.items() for alias in aliases if alias in labels}
                if {"date", "supplier", "currency", "price", "reason"} <= matches.keys():
                    columns, found, supplier = matches, True, ""
                    continue
                if not columns:
                    continue
                values = {name: row[pos] for name, pos in columns.items()}
                if not text(values["date"]) or re.fullmatch(r"-+\s*\d{4}\s*-+", text(values["date"])):
                    continue
                source = origin(path, index, sheet.title)
                try:
                    effective = day(values["date"], book.epoch)
                    supplier = text(values["supplier"]) or supplier
                    if not supplier:
                        raise ValueError("Missing supplier.")
                    key = supplier_id(supplier, vendors, allowed)
                    if not key or key not in allowed:
                        warnings.append({"message": f"Unmatched supplier {supplier} for item {item}.", "source": source})
                    unit = text(values.get("per")).casefold()
                    currency, price = text(values["currency"]).upper(), values["price"]
                    if not re.fullmatch(r"[A-Z]{3}", currency):
                        raise ValueError("Missing or invalid currency.")
                    stated = re.findall(r"\b[A-Z]{3}\b", price) if isinstance(price, str) else []
                    if stated and stated[0] != currency:
                        raise ValueError("Price and currency disagree.")
                    yield {"item": item, "supplier": key, "supplierName": supplier, "date": effective,
                           "currency": currency, "per": 1 if unit in {"pc", "ea", "each"} else
                           (int(positive(unit)) if unit else None),
                           "price": format(positive(price), ".8f") if text(price) else None,
                           "reason": text(values["reason"])[:1000], "source": source}
                except (ValueError, InvalidOperation, OverflowError):
                    warnings.append({"message": f"Invalid price-list row for item {item}.", "source": source})
    finally:
        book.close()
    if not found:
        raise ValueError("Supplier price columns not found.")


def old_rows(path, vendors, allowed, warnings):
    book = workbook(path)
    lines = []
    try:
        for sheet in book:
            header, line = {}, None
            for index, row in sheet_rows(sheet):
                labels = {text(value).casefold(): pos for pos, value in enumerate(row) if value is not None}
                if {"part no", "qty", "ext. cost", "supplier", "myr / unit"} <= labels.keys():
                    header = labels
                    continue
                if not header:
                    continue
                source = origin(path, index, sheet.title)
                def take(name):
                    return row[header[name]]
                try:
                    if text(take("part no")).isdigit():
                        item = identifier(take("part no"))
                        line = {"item": item, "position": text(row[0]), "qty": str(positive(take("qty"))),
                                "value": str(number(take("ext. cost"))), "source": source, "offers": []}
                        if "unit cost (avg)" in header and text(take("unit cost (avg)")):
                            line["unit"] = format(number(take("unit cost (avg)")), ".5f")
                        lines.append(line)
                    elif not take("supplier"):
                        line = None
                    if line and take("supplier"):
                        name = text(take("supplier"))
                        key = supplier_id(name, vendors, allowed.get(line["item"], set()))
                        if not key:
                            warnings.append({"message": f"Unmatched old BOM supplier {name}.", "source": source})
                        line["offers"].append({"supplier": key, "supplierName": name, "currency": text(take("cur")),
                                               "price": format(positive(take("price")), ".8f"), "per": int(positive(take("per"))),
                                               "myr": str(number(take("myr / unit"))), "source": source})
                except (ValueError, InvalidOperation, KeyError):
                    warnings.append({"message": "Invalid old BOM row.", "source": source})
    finally:
        book.close()
    if not lines:
        raise ValueError("Old BOM component columns not found.")
    return {"lines": lines, "total": str(sum((number(line["value"]) for line in lines), Decimal(0)))}


def import_snapshot(exports, company):
    exports, company = Path(exports), Path(company)
    warnings = []
    def sap(name, first, sep="\t"):
        return read_sap(exports / name, first, sep)
    items = {identifier(row["MATNR"]): row["MAKTX"] for row, _ in sap("SE16_MARA.txt", "MATNR")[0]}
    vendors = {identifier(row["LIFNR"]): row["NAME1"] for row, _ in sap("SE16_LFA1.txt", "LIFNR")[0]}
    fx = defaultdict(list)
    for row, source in sap("SE16_TCURR.txt", "KURST")[0]:
        if row["KURST"] != "M" or row["TCURR"] != "MYR":
            continue
        value = row["GDATU"]
        effective = day(str(99999999 - int(value))) if value.startswith("7") else day(value)
        fx[row["FCURR"]].append({"date": effective, "rate": str(positive(row["UKURS"])), "source": source})
    fx["MYR"].append({"date": "1900-01-01", "rate": "1"})
    for rates in fx.values():
        rates.sort(key=lambda rate: rate["date"])
    conditions, allowed = defaultdict(list), defaultdict(set)
    for row, source in sap("SAP_EXPORT_PRICE_CONDITIONS.csv", "Vendor", ";")[0]:
        try:
            item, supplier = identifier(row["Material"]), identifier(row["Vendor"])
            if item not in items or supplier not in vendors:
                warnings.append({"message": f"Unknown SAP item {item} or supplier {supplier}.", "source": source})
                continue
            conditions[item].append({"supplier": supplier, "price": str(number(row["Net price"], sap=True)),
                                     "currency": row["Crcy"], "per": int(positive(row["Per"], sap=True)),
                                     "date": day(row["Valid from"]), "until": day(row["Valid to"]), "source": source})
            allowed[item].add(supplier)
        except (ValueError, InvalidOperation, KeyError):
            warnings.append({"message": "Invalid SAP price row.", "source": source})
    rows, metadata = sap("SAP_EXPORT_COSTED_BOM.csv", "Product", ";")
    if "date" not in metadata:
        raise ValueError("Costing date missing from the SAP costed BOM.")
    structure = {(identifier(row["Product"]), row["Item"], identifier(row["Component"])): row
                 for row, _ in sap("SAP_EXPORT_BOM.csv", "Product", ";")[0]}
    products = {}
    for row, source in rows:
        product, item = identifier(row["Product"]), identifier(row["Component"])
        line = {"item": item, "position": row["Item"], "qty": str(positive(row["Qty"], sap=True)),
                "unit": str(number(row["Unit cost"], sap=True)), "value": str(number(row["Value"], sap=True)),
                "source": source}
        entry = products.setdefault(product, {"name": row["Product description"], "lines": []})
        entry["lines"].append(line)
        bare = structure.pop((product, line["position"], item), None)
        if (not bare or positive(bare["Qty"], sap=True) != number(line["qty"]) or
                bare["UoM"] != row["UoM"] or item not in items or row["Crcy"] != "MYR"):
            entry["blocked"] = True
            warnings.append({"message": f"BOM exports disagree for product {product}, item {item}.", "source": source})
    for product, _, item in structure:
        if product in products:
            products[product]["blocked"] = True
        warnings.append({"message": f"Uncosted BOM item {item} has no cost line for product {product}."})
    for product, entry in products.items():
        line_total = sum((number(line["value"]) for line in entry["lines"]), Decimal(0))
        entry["total"] = metadata.get("totals", {}).get(product, str(line_total))
        if number(entry["total"]) != line_total:
            entry["blocked"] = True
            warnings.append({"message": f"Product {product}: SAP subtotal differs from component values."})
    old, duplicates, remarks = {}, set(), defaultdict(list)
    paths = sorted(path for path in company.rglob("*.xlsx") if not path.name.startswith("~$"))
    if not paths or len(paths) > 400:
        raise ValueError("Company folder must contain between 1 and 400 Excel workbooks.")
    for path in paths:
        previous = re.match(r"OldBOM_FY(\d{4})_(\d+)_", path.name, re.I)
        pricing = re.match(r"PriceList_(\d+)_", path.name, re.I)
        try:
            if previous:
                year, product = previous.groups()
                if int(year) == int(metadata["date"][:4]) - 1:
                    if product in old or product in duplicates:
                        old.pop(product, None)
                        duplicates.add(product)
                        warnings.append({"message": f"Duplicate old BOM for product {product}."})
                    else:
                        old[product] = old_rows(path, vendors, allowed, warnings)
            elif pricing:
                item = identifier(pricing[1])
                if item not in items:
                    warnings.append({"message": f"{path.name}: item {item} is unknown to SAP."})
                else:
                    remarks[item].extend(price_rows(path, item, vendors, allowed[item], warnings))
        except (OSError, ValueError, InvalidOperation, KeyError, SyntaxError, BadZipFile) as error:
            warnings.append({"message": f"{path.name}: workbook could not be fully imported ({type(error).__name__})."})
    return {"date": metadata["date"], "items": items, "vendors": vendors, "conditions": conditions,
            "fx": fx, "products": products, "old": old, "remarks": remarks, "warnings": warnings}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exports", type=Path)
    parser.add_argument("company", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(import_snapshot(args.exports, args.company), ensure_ascii=True))
    except (OSError, ValueError, KeyError, InvalidOperation) as error:
        parser.exit(1, f"{error}\n")
