"""Prepare, cost, and score manually reviewed capstone evidence. Uses the Python standard library."""
import argparse
from collections import defaultdict
import csv
from decimal import Decimal, InvalidOperation
import json
from pathlib import Path
import re

HEADERS = {
    "calls.csv": "case,model,log,start,end",
    "rates.csv": "model,input_usd_per_million,output_usd_per_million,pricing_date,monthly_questions",
    "gold.csv": "case,product,question,holdout,expected_ids,source_notes",
    "observations.csv": "case,model,shown_ids,source_check,total_check,mode,notes",
}
TOKEN_FIELDS = ("inputTokens", "outputTokens")
NUMBER_FIELDS = (*TOKEN_FIELDS, "attempt", "inputRows", "rows", "inputCharacters", "elapsedMs", "reservedMicroUsd")
PROMPTS = {"reason-themes-v1", "procurement-summary-v1"}


def csv_rows(path, required):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not set(required).issubset(reader.fieldnames or []):
            raise ValueError(f"{path.name}: columns required: {', '.join(required)}")
        for row in reader:
            if any((value or "").strip() for key, value in row.items() if key is not None):
                yield {key: (row.get(key) or "").strip() for key in required}


def table(folder, name):
    return csv_rows(folder / name, HEADERS[name].split(","))


def safe_id(value, label):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,79}", value) or value.lower().startswith(("sk-", "sess-")):
        raise ValueError(f"Use a short, non-secret {label} identifier.")
    return value


def indexed(rows, key):
    results = {}
    for row in rows:
        index = key(row)
        if index in results:
            raise ValueError(f"Duplicate entry: {index}")
        results[index] = row
    return results


def exact(value):
    if not value:
        raise ValueError("Every rate and monthly question count is required.")
    parsed = Decimal(value)
    if not parsed.is_finite() or parsed < 0:
        raise ValueError("Rates and monthly questions must be finite and nonnegative.")
    return parsed


def logged_call(record, model, case):
    if not isinstance(record, dict) or record.get("prompt") not in PROMPTS or record.get("status") not in {"validated", "fallback"}:
        raise ValueError(f"{case}: select AI call rows only.")
    if record.get("model", model) != model:
        raise ValueError(f"{case}: logged model does not match the manifest.")
    result = {"case": case, "model": model, "prompt": record["prompt"], "status": record["status"]}
    timestamp = record.get("time", "")
    if isinstance(timestamp, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z", timestamp):
        result["time"] = timestamp
    for field in NUMBER_FIELDS:
        value = record.get(field)
        if type(value) is int and value >= 0:
            result[field] = value
    return result


def cost(folder, clean):
    rates = indexed(table(folder, "rates.csv"), lambda row: safe_id(row["model"], "model"))
    records = indexed(table(folder, "calls.csv"), lambda row: (
        safe_id(row["model"], "model"), safe_id(row["case"], "case")))
    if not records:
        raise ValueError("Add rows to calls.csv before calculating cost.")
    used, grouped, sanitized, source_logs = set(), defaultdict(list), [], {}
    for (model, case), row in records.items():
        if model not in rates:
            raise ValueError(f"{model}: add a measured rate to rates.csv.")
        attempts = []
        if row["log"]:
            path = (folder / row["log"]).resolve()
            if path not in source_logs:
                source_logs[path] = path.read_text(encoding="utf-8-sig").splitlines()
            lines = source_logs[path]
            start, end = int(row["start"]), int(row["end"])
            if start < 1 or end < start or end > len(lines):
                raise ValueError(f"{case}: log line range is out of bounds.")
            for line in range(start, end + 1):
                if (path, line) in used:
                    raise ValueError(f"{case}: a log line was counted twice.")
                used.add((path, line))
                attempts.append(logged_call(json.loads(lines[line - 1]), model, case))
        elif row["start"] or row["end"]:
            raise ValueError(f"{case}: clear both line numbers when no request was made.")
        sanitized.extend(attempts)
        grouped[model].append((case, attempts))
    for model, cases in grouped.items():
        rate = rates[model]
        in_rate, out_rate, monthly = map(exact, (rate["input_usd_per_million"], rate["output_usd_per_million"],
                                                rate["monthly_questions"]))
        if monthly != monthly.to_integral_value():
            raise ValueError("Monthly questions must be a whole number.")
        print(f"\n{model} | {len(cases)} questions | pricing read {rate['pricing_date'] or 'date missing'}")
        complete_costs = []
        for case, attempts in cases:
            totals = [sum(attempt.get(field, 0) for attempt in attempts) for field in TOKEN_FIELDS]
            complete = all(all(field in attempt for field in TOKEN_FIELDS) for attempt in attempts)
            amount = (totals[0] * in_rate + totals[1] * out_rate) / 1_000_000
            if complete:
                complete_costs.append(amount)
            label = "no call" if not attempts else "complete" if complete else "partial usage"
            times = sorted({attempt["time"][:10] for attempt in attempts if "time" in attempt})
            print(f"  {case}: {len(attempts)} call(s), {totals[0]} input / {totals[1]} output, "
                  f"USD {amount:.8f} ({label}) {', '.join(times)}")
        if complete_costs:
            average = sum(complete_costs) / len(complete_costs)
            print(f"  Average USD {average:.8f} per question ({len(complete_costs)}/{len(cases)} with complete usage)")
            print(f"  Estimated monthly USD {average * monthly:.4f} at {monthly:.0f} questions")
        else:
            print("  Average and monthly figures unavailable because every question has incomplete usage.")
    if clean:
        if clean.resolve() in source_logs:
            raise ValueError("Sanitized output must use a different path from every input log.")
        clean.parent.mkdir(parents=True, exist_ok=True)
        clean.write_text("".join(json.dumps(record) + "\n" for record in sanitized), encoding="utf-8")


def ids(value):
    parts = [safe_id(part.strip(), "reason") for part in value.split("|") if part.strip()]
    if len(set(parts)) != len(parts):
        raise ValueError("A reason ID occurs twice in the same list.")
    return set(parts)


def evaluate(folder):
    gold = indexed(table(folder, "gold.csv"), lambda row: safe_id(row["case"], "case"))
    runs = indexed(table(folder, "observations.csv"), lambda row: (
        safe_id(row["model"], "model"), safe_id(row["case"], "case")))
    if len(gold) < 5 or not any(row["holdout"].lower() == "yes" for row in gold.values()):
        raise ValueError("Record at least five cases and mark at least one unseen case holdout=yes.")
    if any(not row["question"] or not row["source_notes"] or row["holdout"].lower() not in {"yes", "no"}
           for row in gold.values()):
        raise ValueError("Each gold case needs a question, verified source notes, and holdout=yes or no.")
    models = sorted({model for model, _ in runs})
    if len(models) < 2 or set(runs) != {(model, case) for model in models for case in gold}:
        raise ValueError("Use the same complete case set for at least two model configurations.")
    for model in models:
        found = missed = unsupported = fallback = bad_sources = bad_totals = 0
        print(f"\n{model}")
        for case, truth in gold.items():
            row = runs[model, case]
            if row["mode"] not in {"ai", "fallback"} or any(row[key] not in {"pass", "fail", "na"}
                    for key in ("source_check", "total_check")):
                raise ValueError(f"{case}: use mode ai/fallback and checks pass/fail/na.")
            expected, shown = ids(truth["expected_ids"]), ids(row["shown_ids"])
            missing, extra = expected - shown, shown - expected
            found += len(expected & shown)
            missed += len(missing)
            unsupported += len(extra)
            fallback += row["mode"] == "fallback"
            bad_sources += row["source_check"] == "fail"
            bad_totals += row["total_check"] == "fail"
            print(f"  {case}: found {len(expected & shown)}, missed {', '.join(sorted(missing)) or '-'}, "
                  f"unsupported {', '.join(sorted(extra)) or '-'}, citations {row['source_check']}, "
                  f"totals {row['total_check']}, {row['mode']}")
        print(f"  Found {found} | missed {missed} | unsupported {unsupported} | "
              f"citation failures {bad_sources} | total failures {bad_totals} | fallback answers {fallback}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("init", "cost", "evaluate"):
        command = sub.add_parser(name)
        command.add_argument("folder", type=Path)
        if name == "cost":
            command.add_argument("--sanitized-log", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "init":
            args.folder.mkdir(parents=True, exist_ok=True)
            for name, header in HEADERS.items():
                path = args.folder / name
                if not path.exists():
                    path.write_text(header + "\n", encoding="utf-8")
        elif args.command == "cost":
            cost(args.folder, args.sanitized_log)
        else:
            evaluate(args.folder)
    except (OSError, InvalidOperation, ValueError, TypeError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
