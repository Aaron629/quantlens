"""Import existing FinMind raw snapshots into a local, single-writer Delta table."""
import argparse
import hashlib
import json
import logging
from datetime import UTC, date, datetime
from pathlib import Path

import pyarrow as pa
from deltalake import DeltaTable, write_deltalake
from deltalake.exceptions import DeltaError

from quantlens.finmind import API, REQUIRED_FIELDS

DEFAULT_TABLE = Path("data/lake/bronze/raw_stock_prices")
REQUEST_FIELDS = {"dataset", "data_id", "start_date", "end_date"}
ENVELOPE_FIELDS = {"source", "endpoint", "request", "ingested_at", "schema_version", "raw_response"}
SCHEMA = pa.schema([
    ("capture_id", pa.string()),
    ("source", pa.string()),
    ("dataset", pa.string()),
    ("stock_id", pa.string()),
    ("endpoint", pa.string()),
    ("request_start", pa.date32()),
    ("request_end", pa.date32()),
    ("request_json", pa.string()),
    ("raw_response", pa.string()),
    ("raw_sha256", pa.string()),
    ("ingested_at", pa.timestamp("us", tz="UTC")),
    ("latest_observed_at", pa.timestamp("us", tz="UTC")),
    ("schema_version", pa.int32()),
    ("source_schema_version", pa.int32()),
    ("row_count", pa.int64()),
])
logger = logging.getLogger(__name__)


class InvalidCapture(ValueError):
    """A validation error whose fixed message is safe for CLI output."""


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise InvalidCapture("Duplicate JSON field")
        result[key] = value
    return result


def _reject_constant(value):
    raise InvalidCapture("Non-standard JSON constant")


def _parse_json(text):
    return json.loads(text, object_pairs_hook=_unique_object, parse_constant=_reject_constant)


def _date(value):
    if not isinstance(value, str):
        raise TypeError("Expected ISO date")
    day = date.fromisoformat(value)
    if day.isoformat() != value:
        raise InvalidCapture("Expected canonical ISO date")
    return day


def _canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def _sha256(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def parse_capture(path: Path) -> dict:
    """Validate the v1 envelope without changing its raw response text."""
    envelope = _parse_json(path.read_text(encoding="utf-8"))
    if not isinstance(envelope, dict) or not (
        ENVELOPE_FIELDS <= envelope.keys() <= ENVELOPE_FIELDS | {"row_count"}
    ):
        raise InvalidCapture("Unsupported snapshot envelope")
    if (envelope["source"] != "FinMind" or envelope["endpoint"] != API
            or type(envelope["schema_version"]) is not int or envelope["schema_version"] != 1):
        raise InvalidCapture("Unsupported snapshot source, endpoint or version")
    request = envelope["request"]
    if not isinstance(request, dict) or request.keys() != REQUEST_FIELDS:
        raise InvalidCapture("Unsupported request parameters")
    code = request["data_id"]
    if request["dataset"] != "TaiwanStockPrice" or not isinstance(code, str) or (
        code != "TAIEX" and not (len(code) == 4 and code.isascii() and code.isdigit())
    ):
        raise InvalidCapture("Unsupported dataset or stock identifier")
    start, end = _date(request["start_date"]), _date(request["end_date"])
    if start > end:
        raise InvalidCapture("Invalid request date interval")
    timestamp = envelope["ingested_at"]
    if not isinstance(timestamp, str):
        raise TypeError("Missing capture timestamp")
    observed = datetime.fromisoformat(timestamp)
    if observed.tzinfo is None or observed.utcoffset() is None:
        raise InvalidCapture("Capture timestamp must include a timezone")
    observed = observed.astimezone(UTC)
    raw = envelope["raw_response"]
    if not isinstance(raw, str):
        raise TypeError("Expected raw response text")
    payload = _parse_json(raw)
    if not isinstance(payload, dict) or payload.get("status") != 200:
        raise InvalidCapture("Unsuccessful FinMind response")
    rows = payload.get("data")
    if not isinstance(rows, list) or not rows:
        raise InvalidCapture("Empty or invalid daily price response")
    if "row_count" in envelope and (
        type(envelope["row_count"]) is not int or envelope["row_count"] != len(rows)
    ):
        raise InvalidCapture("Invalid envelope row count")
    dates = set()
    for row in rows:
        if not isinstance(row, dict) or not REQUIRED_FIELDS <= row.keys() or row["stock_id"] != code:
            raise InvalidCapture("Unexpected row schema or identifier")
        day = _date(row["date"])
        if not start <= day <= end or day in dates:
            raise InvalidCapture("Duplicate or out-of-range trading date")
        dates.add(day)
    # OHLC quality rules belong to Silver; preserve even all-zero sentinel rows.
    raw_hash = _sha256(raw)
    capture_id = _sha256(_canonical(["FinMind", request["dataset"], request, raw_hash]))
    return {
        "capture_id": capture_id,
        "source": "FinMind",
        "dataset": request["dataset"],
        "stock_id": code,
        "endpoint": API,
        "request_start": start,
        "request_end": end,
        "request_json": _canonical(request),
        "raw_response": raw,
        "raw_sha256": raw_hash,
        "ingested_at": observed,
        "latest_observed_at": observed,
        "schema_version": 1,
        "source_schema_version": 1,
        "row_count": len(rows),
    }


def import_snapshots(paths: list[Path], table: Path = DEFAULT_TABLE) -> dict[str, int]:
    """Validate the batch before any write; do not run concurrent writers."""
    table = table.resolve()
    captures = {}
    for path in paths:
        capture = parse_capture(path)
        key = capture["capture_id"]
        if key not in captures:
            captures[key] = capture
        else:
            previous = captures[key]
            previous["ingested_at"] = min(previous["ingested_at"], capture["ingested_at"])
            previous["latest_observed_at"] = max(
                previous["latest_observed_at"], capture["latest_observed_at"]
            )
    if not captures:
        raise InvalidCapture("No snapshots supplied")

    existing = {}
    delta = None
    if DeltaTable.is_deltatable(str(table)):
        delta = DeltaTable(str(table))
        if not pa.schema(delta.schema().to_arrow()).equals(SCHEMA, check_metadata=False):
            raise InvalidCapture("Unexpected Bronze table schema")
        for row in delta.to_pyarrow_table(
            columns=["capture_id", "latest_observed_at"], engine="datafusion"
        ).to_pylist():
            key = row["capture_id"]
            if key is None or row["latest_observed_at"] is None or key in existing:
                raise InvalidCapture("Invalid or duplicate key in Bronze table")
            existing[key] = row["latest_observed_at"]
    elif table.exists() and (not table.is_dir() or any(table.iterdir())):
        raise InvalidCapture("Destination is not an empty directory or a Delta table")

    inserts = [c for k, c in captures.items() if k not in existing]
    updates = [c for k, c in captures.items()
               if k in existing and c["latest_observed_at"] > existing[k]]
    changes = inserts + updates
    if changes:
        batch = pa.Table.from_pylist(changes, schema=SCHEMA)
        if delta is None:
            write_deltalake(str(table), batch, mode="error")
        else:
            (delta.merge(
                source=batch, predicate="target.capture_id = source.capture_id",
                source_alias="source", target_alias="target",
            ).when_matched_update(
                updates={"latest_observed_at": "source.latest_observed_at"},
                predicate="source.latest_observed_at > target.latest_observed_at",
            ).when_not_matched_insert_all().execute())
    return {
        "input_files": len(paths),
        "inserted": len(inserts),
        "updated": len(updates),
        "unchanged": len(captures) - len(changes),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshots", nargs="+", type=Path, help="FinMind JSON envelope files")
    parser.add_argument("--table", type=Path, default=DEFAULT_TABLE, help="Local Delta table directory")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    try:
        result = import_snapshots(args.snapshots, args.table)
    except InvalidCapture as error:
        logger.error("Bronze import failed: %s", error)
        return 1
    except (OSError, ValueError, TypeError, OverflowError, DeltaError, pa.ArrowException) as error:
        # Do not log raw response, parameters, or exception messages that could contain them.
        logger.error("Bronze import failed (%s)", type(error).__name__)
        return 1
    print(json.dumps(result, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
