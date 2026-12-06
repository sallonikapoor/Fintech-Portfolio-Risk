"""yfinance download and parquet price cache. The ONLY module that touches the network.

Called from `make data` and POST /api/data/refresh. Request handlers use load_prices() only.
"""

import json
import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class PriceData:
    adj_close: pd.DataFrame  # date x ticker
    close: pd.DataFrame
    volume: pd.DataFrame
    last_refresh: str | None


def _meta_path(path: Path) -> Path:
    return path.with_suffix(".meta.json")


class DownloadFailed(RuntimeError):
    """The download returned nothing usable; the existing cache was left untouched."""


def download(tickers: list[str], years: int, path: Path, require_all: bool = False) -> list[str]:
    """Download daily OHLCV for `tickers` and write the long-format cache. Returns tickers with no data.

    Never overwrites the cache with an empty download. With require_all=True, any missing ticker aborts
    the write too (used by POST /api/data/refresh so a partial outage can't break a working cache).
    """
    import yfinance as yf

    raw = yf.download(
        sorted(set(tickers)), period=f"{years}y", auto_adjust=False, progress=False, group_by="column"
    )
    if raw is None or raw.empty:
        raise DownloadFailed("Download returned no prices; cache left unchanged.")
    frames = []
    for field, col in (("Close", "close"), ("Adj Close", "adj_close"), ("Volume", "volume")):
        s = raw[field].stack(future_stack=True) if hasattr(raw[field], "stack") else raw[field]
        frames.append(s.rename(col))
    long = pd.concat(frames, axis=1).reset_index()
    long.columns = ["date", "ticker", "close", "adj_close", "volume"]
    long = long.dropna(subset=["adj_close"])
    missing = sorted(set(tickers) - set(long["ticker"].unique()))
    if long.empty:
        raise DownloadFailed("Download returned no prices; cache left unchanged.")
    if missing and require_all:
        raise DownloadFailed(f"No price data for {missing}; cache left unchanged.")
    if missing:
        log.warning("No price data for %s", missing)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp.parquet")
    long.to_parquet(tmp, index=False)
    tmp.replace(path)  # atomic swap: readers never see a half-written file
    meta = {"last_refresh": datetime.now(UTC).isoformat(timespec="seconds"), "missing": missing}
    _meta_path(path).write_text(json.dumps(meta))
    return missing


def load_prices(path: Path) -> PriceData:
    """Read the cache into wide frames. Raises FileNotFoundError if the cache is absent."""
    long = pd.read_parquet(path)
    long["date"] = pd.to_datetime(long["date"])
    wide = {
        c: long.pivot(index="date", columns="ticker", values=c).sort_index()
        for c in ("adj_close", "close", "volume")
    }
    meta = _meta_path(path)
    last = json.loads(meta.read_text()).get("last_refresh") if meta.exists() else None
    return PriceData(wide["adj_close"], wide["close"], wide["volume"], last)
