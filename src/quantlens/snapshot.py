"""Build a private, date-aligned browser snapshot from FinMind daily candles."""
import argparse
import json
import math
import time
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from .finmind import ingest_prices


def align(series):
    days = sorted(series["TAIEX"])
    if not days:
        raise ValueError("Empty TAIEX calendar")
    result = {}
    for code, quotes in series.items():
        if set(quotes) != set(days):
            raise ValueError(f"{code}: trading calendar mismatch")
        result[code] = []
        for day in days:
            row = quotes[day]
            c, v, h, low, op = (row[k] for k in ("close", "Trading_Volume", "max", "min", "open"))
            if code != "TAIEX" and c == v == h == low == op == 0:
                print(f"{code} {day}: no trade, omitted")
                continue
            if (not all(math.isfinite(x) for x in (c, v, h, low, op))
                    or not 0 < low <= c <= h or not low <= op <= h or v < 0):
                raise ValueError(f"{code}: invalid candle on {day}")
            result[code].append([day, c, v, h, low, series["TAIEX"][day]["close"]])
    del result["TAIEX"]
    return result


def build(end, cache, reuse=False):
    start = date(end.year, 1, 1)
    groups = json.loads(Path("web/universe.js").read_text(encoding="utf8").split("=", 1)[1].split("\nconst names")[0])
    series, failures = {}, {}
    for code in ["TAIEX", *(code for group in groups.values() for code in group)]:
        path = cache / f"{code}_{start}_{end}.json"
        try:
            if not reuse or not path.exists():
                ingest_prices(start, end, cache, code)
                time.sleep(0.5)
            raw = json.loads(path.read_text(encoding="utf8"))["raw_response"]
            rows = json.loads(raw)["data"]
            quotes = {r["date"]: r for r in rows}
            if len(rows) != len(quotes) or any(
                r["stock_id"] != code or not start <= date.fromisoformat(r["date"]) <= end
                for r in rows
            ):
                raise ValueError("Invalid snapshot keys")
            series[code] = quotes
        except (OSError, ValueError, KeyError, TypeError) as error:
            failures[code] = str(error)
    if failures:
        raise ValueError(f"Failed downloads: {failures}")
    return align(series)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--end", type=date.fromisoformat,
                        default=datetime.now(ZoneInfo("Asia/Taipei")).date())
    parser.add_argument("--reuse", action="store_true")
    args = parser.parse_args()
    data = build(args.end, Path("data/bronze/finmind"), args.reuse)
    target = Path(f"data/quantlens-{data['2330'][-1][0]}.json")
    temp = target.with_suffix(".tmp")
    temp.write_text(json.dumps(data, separators=(",", ":")), encoding="utf8")
    temp.replace(target)
    print(target, len(data), len(data["2330"]))
