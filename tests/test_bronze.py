import hashlib
import io
import json
from datetime import UTC, date, datetime

import pytest
from deltalake import DeltaTable

from quantlens import bronze, finmind


def snapshot(tmp_path, name="sample", *, price=1, observed="2026-12-24T08:00:00+08:00"):
    # Synthetic data only; no real market observations.
    raw = json.dumps({"status": 200, "data": [{
        "date": "2026-12-23", "stock_id": "0050", "open": price,
        "max": price, "min": price, "close": price, "Trading_Volume": 10,
    }]}, indent=2) + "\n"
    envelope = {
        "source": "FinMind", "endpoint": finmind.API, "schema_version": 1,
        "request": {"dataset": "TaiwanStockPrice", "data_id": "0050",
                    "start_date": "2026-12-23", "end_date": "2026-12-24"},
        "ingested_at": observed, "raw_response": raw,
    }
    path = tmp_path / f"{name}.json"
    path.write_text(json.dumps(envelope), encoding="utf-8")
    return path


def rows(table):
    return DeltaTable(str(table)).to_pyarrow_table(engine="datafusion").to_pylist()


def test_import_roundtrip_and_idempotency(tmp_path):
    path = snapshot(tmp_path)
    table = tmp_path / "lake"
    result = bronze.import_snapshots([path], table)
    assert result == {"input_files": 1, "inserted": 1, "updated": 0, "unchanged": 0}
    original, = rows(table)
    raw = json.loads(path.read_text())["raw_response"]
    assert original["raw_response"] == raw
    assert original["raw_sha256"] == hashlib.sha256(raw.encode()).hexdigest()
    assert original["stock_id"] == "0050"
    assert original["request_start"] == date(2026, 12, 23)
    assert original["ingested_at"] == datetime(2026, 12, 24, tzinfo=UTC)
    assert original["latest_observed_at"] == original["ingested_at"]
    assert original["row_count"] == 1
    version = DeltaTable(str(table)).version()
    assert bronze.import_snapshots([path, path], table)["unchanged"] == 1
    assert DeltaTable(str(table)).version() == version
    assert rows(table) == [original]


def test_revision_then_reversion_and_stale_replay(tmp_path):
    table = tmp_path / "lake"
    a = snapshot(tmp_path, "a")
    b = snapshot(tmp_path, "b", price=2, observed="2026-12-24T09:00:00+08:00")
    a2 = snapshot(tmp_path, "a2", observed="2026-12-24T10:00:00+08:00")
    bronze.import_snapshots([a], table)
    assert bronze.import_snapshots([b], table)["inserted"] == 1
    assert bronze.import_snapshots([a2], table)["updated"] == 1
    assert bronze.import_snapshots([a], table)["unchanged"] == 1
    captures = sorted(rows(table), key=lambda x: x["latest_observed_at"])
    assert len(captures) == 2
    assert captures[-1]["raw_response"] == json.loads(a.read_text())["raw_response"]
    assert captures[-1]["ingested_at"] == datetime(2026, 12, 24, tzinfo=UTC)
    assert captures[-1]["latest_observed_at"] == datetime(2026, 12, 24, 2, tzinfo=UTC)


def test_batch_collapses_duplicates(tmp_path):
    table = tmp_path / "lake"
    a = snapshot(tmp_path, "a")
    a2 = snapshot(tmp_path, "a2", observed="2026-12-24T10:00:00+08:00")
    assert bronze.import_snapshots([a2, a, a2], table)["inserted"] == 1
    capture, = rows(table)
    assert capture["ingested_at"] == datetime(2026, 12, 24, tzinfo=UTC)
    assert capture["latest_observed_at"] == datetime(2026, 12, 24, 2, tzinfo=UTC)


@pytest.mark.parametrize("change", [
    {"schema_version": 99}, {"row_count": 2}, {"ingested_at": "2026-12-24T08:00:00"},
    {"endpoint": finmind.API + "?token=synthetic"},
    {"raw_response": '{"status":400,"data":[]}'}, {"raw_response": "invalid"},
    {"raw_response": '{"status":200,"data":[]}'},
    {"request": {"dataset": "TaiwanStockPrice", "data_id": "0050",
                 "start_date": "2026-12-23", "end_date": "2026-12-24", "token": "synthetic"}},
])
def test_invalid_batch_is_not_written(tmp_path, change):
    table = tmp_path / "lake"
    valid = snapshot(tmp_path, "valid")
    invalid = snapshot(tmp_path, "invalid")
    envelope = json.loads(invalid.read_text())
    invalid.write_text(json.dumps(envelope | change))
    with pytest.raises(ValueError):
        bronze.import_snapshots([valid, invalid], table)
    assert not table.exists()
    bronze.import_snapshots([valid], table)
    version = DeltaTable(str(table)).version()
    with pytest.raises(ValueError):
        bronze.import_snapshots([invalid], table)
    assert DeltaTable(str(table)).version() == version


def test_existing_non_delta_directory_is_not_overwritten(tmp_path):
    table = tmp_path / "lake"
    table.mkdir()
    other = table / "unrelated.txt"
    other.write_text("keep")
    with pytest.raises(ValueError):
        bronze.import_snapshots([snapshot(tmp_path)], table)
    assert other.read_text() == "keep"


def test_cli(tmp_path, monkeypatch, capsys):
    path = snapshot(tmp_path)
    table = tmp_path / "lake"
    monkeypatch.setattr("sys.argv", ["bronze", str(path), "--table", str(table)])
    assert bronze.main() == 0
    assert json.loads(capsys.readouterr().out)["inserted"] == 1
    assert (table / "_delta_log").is_dir()

def test_existing_ingestion_envelope_is_compatible(tmp_path, monkeypatch):
    path = snapshot(tmp_path, price=0)
    raw = json.loads(path.read_text())["raw_response"]
    monkeypatch.setattr(finmind, "urlopen", lambda url, timeout: io.BytesIO(raw.encode()))
    output = tmp_path / "raw"
    assert finmind.ingest_prices(date(2026, 12, 23), date(2026, 12, 24), output, "0050") == 1
    table = tmp_path / "lake"
    bronze.import_snapshots(list(output.glob("*.json")), table)
    capture, = rows(table)
    assert capture["raw_response"] == raw
    assert capture["row_count"] == 1


def test_failed_cli_does_not_log_input_contents(tmp_path, monkeypatch, caplog):
    path = snapshot(tmp_path)
    envelope = json.loads(path.read_text())
    envelope["request"]["token"] = "sensitive-test-value"
    path.write_text(json.dumps(envelope))
    table = tmp_path / "lake"
    monkeypatch.setattr("sys.argv", ["bronze", str(path), "--table", str(table)])
    assert bronze.main() == 1
    assert "Unsupported request parameters" in caplog.text
    assert "sensitive-test-value" not in caplog.text
    assert not table.exists()
