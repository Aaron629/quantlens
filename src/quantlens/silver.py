"""Publish validated FinMind Bronze captures as local stock daily prices."""

import argparse
import json
import logging
import math
from pathlib import Path

import pyarrow as pa
from deltalake import DeltaTable, write_deltalake
from deltalake.exceptions import DeltaError

from quantlens.bronze import InvalidCapture, _date, _parse_json

DEFAULT_BRONZE = Path("data/lake/bronze/raw_stock_prices")
DEFAULT_SILVER = Path("data/lake/silver/stock_daily_prices")
SCHEMA = pa.schema([
    ("stock_id", pa.string()), ("trade_date", pa.date32()),
    ("open", pa.float64()), ("high", pa.float64()),
    ("low", pa.float64()), ("close", pa.float64()),
    ("volume", pa.int64()), ("adjusted_close", pa.float64()),
    ("source", pa.string()), ("ingested_at", pa.timestamp("us", tz="UTC")),
    ("capture_id", pa.string()),
])
logger = logging.getLogger(__name__)


def _price(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidCapture("Invalid price type")
    result = float(value)
    if not math.isfinite(result) or result <= 0:
        raise InvalidCapture("Invalid price")
    return result


def _daily(row, capture):
    if not isinstance(row, dict) or row.get("stock_id") != capture["stock_id"]:
        raise InvalidCapture("Invalid daily stock identifier")
    day = _date(row.get("date"))
    if not capture["request_start"] <= day <= capture["request_end"]:
        raise InvalidCapture("Daily date outside request")
    names = ("open", "max", "min", "close")
    values = [row.get(name) for name in names]
    volume = row.get("Trading_Volume")
    if all(type(value) in (int, float) and value == 0 for value in values) and volume == 0:
        return None
    opening, high, low, close = map(_price, values)
    if not (low <= opening <= high and low <= close <= high):
        raise InvalidCapture("Inconsistent OHLC")
    if type(volume) is not int or volume < 0 or volume > 2**63 - 1:
        raise InvalidCapture("Invalid volume")
    return {
        "stock_id": capture["stock_id"], "trade_date": day,
        "open": opening, "high": high, "low": low, "close": close,
        "volume": volume, "adjusted_close": None, "source": capture["source"],
        "ingested_at": capture["latest_observed_at"], "capture_id": capture["capture_id"],
    }


def _same_values(left, right):
    return all(left[key] == right[key] for key in (
        "open", "high", "low", "close", "volume", "adjusted_close", "source"
    ))


def publish(bronze: Path = DEFAULT_BRONZE, silver: Path = DEFAULT_SILVER) -> dict[str, int]:
    """Validate all captures before a single Silver transaction; use one writer."""
    if not DeltaTable.is_deltatable(str(bronze)):
        raise InvalidCapture("Bronze table is missing")
    captures = DeltaTable(str(bronze)).to_pyarrow_table(engine="datafusion").to_pylist()
    selected = {}
    skipped = 0
    for capture in captures:
        if capture["source"] != "FinMind" or capture["dataset"] != "TaiwanStockPrice":
            raise InvalidCapture("Unsupported Bronze source")
        if capture["stock_id"] == "TAIEX":
            skipped += 1
            continue  # The market index has its own planned Silver table.
        payload = _parse_json(capture["raw_response"])
        rows = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(rows, list) or len(rows) != capture["row_count"]:
            raise InvalidCapture("Bronze row count mismatch")
        for row in rows:
            daily = _daily(row, capture)
            if daily is None:
                skipped += 1
                continue
            key = daily["stock_id"], daily["trade_date"]
            old = selected.get(key)
            if old is None or daily["ingested_at"] > old["ingested_at"]:
                selected[key] = daily
            elif daily["ingested_at"] == old["ingested_at"]:
                if not _same_values(old, daily):
                    raise InvalidCapture("Conflicting daily rows at equal observation time")
                # Stable tie resolution across reruns.
                if daily["capture_id"] < old["capture_id"]:
                    selected[key] = daily

    silver = silver.resolve()
    delta = None
    existing = {}
    if DeltaTable.is_deltatable(str(silver)):
        delta = DeltaTable(str(silver))
        if not pa.schema(delta.schema().to_arrow()).equals(SCHEMA, check_metadata=False):
            raise InvalidCapture("Unexpected Silver table schema")
        for row in delta.to_pyarrow_table(engine="datafusion").to_pylist():
            key = row["stock_id"], row["trade_date"]
            if key in existing or None in key:
                raise InvalidCapture("Duplicate or null Silver key")
            existing[key] = row
    elif silver.exists() and (not silver.is_dir() or any(silver.iterdir())):
        raise InvalidCapture("Destination is not an empty directory or a Delta table")

    changed = []
    inserted = updated = 0
    for key, daily in selected.items():
        old = existing.get(key)
        if old is None:
            inserted += 1
            changed.append(daily)
        elif daily["ingested_at"] > old["ingested_at"]:
            updated += 1
            changed.append(daily)
        elif daily["ingested_at"] == old["ingested_at"] and not _same_values(daily, old):
            raise InvalidCapture("Silver conflicts with Bronze at equal observation time")
    if changed:
        batch = pa.Table.from_pylist(changed, schema=SCHEMA)
        if delta is None:
            write_deltalake(str(silver), batch, mode="error")
        else:
            (delta.merge(batch,
                         predicate="target.stock_id = source.stock_id AND target.trade_date = source.trade_date",
                         source_alias="source", target_alias="target")
             .when_matched_update_all(predicate="source.ingested_at > target.ingested_at")
             .when_not_matched_insert_all().execute())
    return {"captures": len(captures), "selected": len(selected), "skipped": skipped,
            "inserted": inserted, "updated": updated,
            "unchanged": len(selected) - inserted - updated}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bronze", type=Path, default=DEFAULT_BRONZE)
    parser.add_argument("--silver", type=Path, default=DEFAULT_SILVER)
    args = parser.parse_args()
    try:
        print(json.dumps(publish(args.bronze, args.silver), sort_keys=True))
    except InvalidCapture as error:
        logger.error("Silver publish failed: %s", error)
        return 1
    except (OSError, ValueError, TypeError, OverflowError, DeltaError, pa.ArrowException) as error:
        logger.error("Silver publish failed (%s)", type(error).__name__)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
