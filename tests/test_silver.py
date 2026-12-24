import json
from datetime import UTC, date, datetime

import pytest
from deltalake import DeltaTable
from test_bronze import snapshot

from quantlens import bronze, silver


def _capture(tmp_path, name, *, price=1, observed="2026-12-24T08:00:00+08:00",
             volume=10, changes=None):
    path = snapshot(tmp_path, name, price=price, observed=observed)
    envelope = json.loads(path.read_text())
    raw = json.loads(envelope["raw_response"])
    raw["data"][0]["Trading_Volume"] = volume
    raw["data"][0].update(changes or {})
    envelope["raw_response"] = json.dumps(raw)
    path.write_text(json.dumps(envelope))
    return path


def _rows(path):
    return DeltaTable(str(path)).to_pyarrow_table(engine="datafusion").to_pylist()


def test_silver_roundtrip_revision_and_stale_replay(tmp_path):
    bronze_path, silver_path = tmp_path / "bronze", tmp_path / "silver"
    a = _capture(tmp_path, "a", price=10)
    bronze.import_snapshots([a], bronze_path)
    assert silver.publish(bronze_path, silver_path)["inserted"] == 1
    original, = _rows(silver_path)
    assert original["stock_id"] == "0050"
    assert original["trade_date"] == date(2026, 12, 23)
    assert original["close"] == 10
    assert original["volume"] == 10
    assert original["adjusted_close"] is None
    assert original["ingested_at"] == datetime(2026, 12, 24, tzinfo=UTC)
    version = DeltaTable(str(silver_path)).version()
    assert silver.publish(bronze_path, silver_path)["unchanged"] == 1
    assert DeltaTable(str(silver_path)).version() == version
    b = _capture(tmp_path, "b", price=12, observed="2026-12-24T09:00:00+08:00")
    bronze.import_snapshots([b], bronze_path)
    assert silver.publish(bronze_path, silver_path)["updated"] == 1
    revised, = _rows(silver_path)
    assert revised["close"] == 12
    assert revised["capture_id"] != original["capture_id"]
    assert silver.publish(bronze_path, silver_path)["unchanged"] == 1
    assert len(_rows(silver_path)) == 1


def test_sentinel_and_invalid_batch_do_not_publish(tmp_path):
    bronze_path, silver_path = tmp_path / "bronze", tmp_path / "silver"
    zero = _capture(tmp_path, "zero", price=0, volume=0)
    bronze.import_snapshots([zero], bronze_path)
    result = silver.publish(bronze_path, silver_path)
    assert result["skipped"] == 1 and result["selected"] == 0
    assert not silver_path.exists()
    valid = _capture(tmp_path, "valid", price=10,
                     changes={"date": "2026-12-24"})
    bad = _capture(tmp_path, "bad", price=12,
                   changes={"date": "2026-12-23", "max": 11})
    bronze.import_snapshots([valid, bad], bronze_path)
    with pytest.raises(silver.InvalidCapture, match="Inconsistent OHLC"):
        silver.publish(bronze_path, silver_path)
    assert not silver_path.exists()


def test_equal_time_conflict_rejected_and_previous_version_kept(tmp_path):
    bronze_path, silver_path = tmp_path / "bronze", tmp_path / "silver"
    a = _capture(tmp_path, "a", price=10)
    bronze.import_snapshots([a], bronze_path)
    silver.publish(bronze_path, silver_path)
    version = DeltaTable(str(silver_path)).version()
    b = _capture(tmp_path, "b", price=12)
    bronze.import_snapshots([b], bronze_path)
    with pytest.raises(silver.InvalidCapture, match="Conflicting daily rows"):
        silver.publish(bronze_path, silver_path)
    assert DeltaTable(str(silver_path)).version() == version
    assert _rows(silver_path)[0]["close"] == 10


@pytest.mark.parametrize("changes", [
    {"open": -1}, {"close": None}, {"Trading_Volume": -1},
    {"Trading_Volume": 1.2}, {"open": True}, {"max": 9},
])
def test_invalid_daily_price_rejected(tmp_path, changes):
    bronze_path, silver_path = tmp_path / "bronze", tmp_path / "silver"
    path = _capture(tmp_path, "invalid", price=10, changes=changes)
    bronze.import_snapshots([path], bronze_path)
    with pytest.raises(silver.InvalidCapture):
        silver.publish(bronze_path, silver_path)
    assert not silver_path.exists()
