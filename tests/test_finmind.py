import io
import json
from datetime import date
from urllib.error import HTTPError

import pytest

from quantlens import finmind

START = date(2016, 1, 1)
END = date(2016, 1, 5)

# Synthetic fixture, not market data.
RAW = b'{"status":200,"data":[{"date":"2016-01-04","stock_id":"2330","open":1,"max":1,"min":1,"close":1,"Trading_Volume":10}]}'


def test_retries_then_reruns_into_same_snapshot(tmp_path, monkeypatch):
    def limited():
        raise HTTPError(finmind.API, 429, "rate limited", {}, None)

    responses = iter((limited, lambda: io.BytesIO(RAW), lambda: io.BytesIO(RAW)))
    monkeypatch.setattr(finmind, "urlopen", lambda url, timeout: next(responses)())
    sleeps = []
    monkeypatch.setattr(finmind.time, "sleep", sleeps.append)
    assert finmind.ingest_prices(START, END, tmp_path) == 1
    assert finmind.ingest_prices(START, END, tmp_path) == 1
    assert sleeps == [2]
    path, = tmp_path.iterdir()
    snapshot = json.loads(path.read_text(encoding="utf-8"))
    assert snapshot["raw_response"] == RAW.decode()
    assert snapshot["request"]["start_date"] == START.isoformat()
    assert snapshot["schema_version"] == 1


@pytest.mark.parametrize("bad_raw", [b'{"status":200,"data":[]}', b'{"status":200,"data":[{}]}'])
def test_bad_response_preserves_existing_snapshot(tmp_path, monkeypatch, bad_raw):
    path = tmp_path / f"2330_{START}_{END}.json"
    path.write_bytes(b"previous snapshot")
    monkeypatch.setattr(finmind, "urlopen", lambda url, timeout: io.BytesIO(bad_raw))
    with pytest.raises(ValueError):
        finmind.ingest_prices(START, END, tmp_path)
    assert path.read_bytes() == b"previous snapshot"


def test_independent_symbols(tmp_path, monkeypatch):
    for code in ("2330", "3558"):
        raw = RAW.replace(b"2330", code.encode())
        monkeypatch.setattr(finmind, "urlopen", lambda url, timeout, raw=raw: io.BytesIO(raw))
        finmind.ingest_prices(START, END, tmp_path, code)
    assert len(list(tmp_path.glob("*.json"))) == 2
    with pytest.raises(ValueError):
        finmind.ingest_prices(START, END, tmp_path, "../x")


def test_index_alignment_and_no_trade():
    from quantlens.snapshot import align

    candle = json.loads(RAW)["data"][0]
    day = candle["date"]
    quotes = {"TAIEX": {day: candle}, "2330": {day: candle}}
    assert align(quotes)["2330"][0] == [day, 1, 10, 1, 1, 1]
    quotes["2330"][day] = dict.fromkeys(candle, 0)
    assert align(quotes)["2330"] == []
    quotes["2330"].clear()
    with pytest.raises(ValueError):
        align(quotes)
