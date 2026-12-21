import argparse
import json
import logging
import os
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen
from zoneinfo import ZoneInfo

API = "https://api.finmindtrade.com/api/v4/data"
REQUIRED_FIELDS = {"date", "stock_id", "open", "max", "min", "close", "Trading_Volume"}
logger = logging.getLogger(__name__)


def ingest_prices(start: date, end: date, output: Path, code: str = "2330") -> int:
    if code != "TAIEX" and (len(code) != 4 or not code.isascii() or not code.isdigit()):
        raise ValueError("Expected four digits or TAIEX")
    if start > end:
        raise ValueError("start date must be on or before end date")

    params = {
        "dataset": "TaiwanStockPrice",
        "data_id": code,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
    }
    url = f"{API}?{urlencode(params)}"
    for attempt in range(1, 4):
        try:
            with urlopen(url, timeout=20) as response:
                raw = response.read().decode("utf-8")
            break
        except (URLError, TimeoutError) as error:
            if isinstance(error, HTTPError):
                retryable = error.code == 429 or 500 <= error.code < 600
                error.close()
                if not retryable:
                    raise
            if attempt == 3:
                raise
            logger.warning("source=FinMind attempt=%d error=%s", attempt, error)
            time.sleep(2**attempt)

    payload = json.loads(raw)
    if not isinstance(payload, dict) or payload.get("status") != 200:
        raise ValueError("FinMind returned an unsuccessful response")
    rows = payload.get("data")
    if not isinstance(rows, list) or not rows:
        raise ValueError("FinMind returned no daily price rows")
    dates = set()
    for row in rows:
        if not isinstance(row, dict) or not REQUIRED_FIELDS.issubset(row):
            raise ValueError("FinMind daily price schema changed")
        if row["stock_id"] != params["data_id"] or not isinstance(row["date"], str):
            raise ValueError("Unexpected stock identifier or date")
        day = date.fromisoformat(row["date"])
        if not start <= day <= end or day in dates:
            raise ValueError("FinMind returned a duplicate or out-of-range trading date")
        dates.add(day)

    snapshot = {
        "source": "FinMind",
        "endpoint": API,
        "request": params,
        "ingested_at": datetime.now(ZoneInfo("UTC")).isoformat(),
        "schema_version": 1,
        "raw_response": raw,
    }
    output.mkdir(parents=True, exist_ok=True)
    destination = output / f"{code}_{start}_{end}.json"
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=output, delete=False) as file:
        temporary = Path(file.name)
        try:
            json.dump(snapshot, file, ensure_ascii=False, indent=2)
            file.write("\n")
            file.close()
            os.replace(temporary, destination)
        finally:
            temporary.unlink(missing_ok=True)
    logger.info(
        "source=FinMind rows=%d first=%s last=%s output=%s",
        len(rows), min(dates), max(dates), destination,
    )
    return len(rows)


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch FinMind raw daily prices.")
    parser.add_argument("--code", default="2330")
    parser.add_argument("--start", type=date.fromisoformat, default=date(2016, 1, 1))
    parser.add_argument("--end", type=date.fromisoformat)
    parser.add_argument("--output", type=Path, default=Path("data/bronze/finmind"))
    args = parser.parse_args()
    end = args.end or (datetime.now(ZoneInfo("Asia/Taipei")).date() - timedelta(days=1))
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    try:
        ingest_prices(args.start, end, args.output, args.code)
    except (OSError, ValueError) as error:
        logger.error("source=FinMind error=%s", error)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
