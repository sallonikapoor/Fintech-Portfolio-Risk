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


def download(
    tickers: list[str], years: int, path: Path, require_all: bool = False, start: str | None = None
) -> list[str]:
    """Download daily OHLCV for `tickers` and write the long-format cache. Returns tickers with no data.

    Never overwrites the cache with an empty download. With require_all=True, any missing ticker aborts
    the write too (used by POST /api/data/refresh so a partial outage can't break a working cache).
    """
    import yfinance as yf

    span = {"start": start} if start else {"period": f"{years}y"}  # start: full-history cache for replays
    raw = yf.download(sorted(set(tickers)), **span, auto_adjust=False, progress=False, group_by="column")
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


# ── on-demand single-ticker add (the one network call allowed in a request handler) ──
YF_SECTOR_TO_GICS = {
    "Technology": "Information Technology",
    "Financial Services": "Financials",
    "Healthcare": "Health Care",
    "Consumer Cyclical": "Consumer Discretionary",
    "Consumer Defensive": "Consumer Staples",
    "Communication Services": "Communication Services",
    "Industrials": "Industrials",
    "Energy": "Energy",
    "Utilities": "Utilities",
    "Real Estate": "Real Estate",
    "Basic Materials": "Materials",
}


def fetch_ticker(ticker: str, years: int) -> pd.DataFrame:
    """Download one ticker's history in the cache's long format. Raises DownloadFailed if empty."""
    import yfinance as yf

    raw = yf.download([ticker], period=f"{years}y", auto_adjust=False, progress=False, group_by="column")
    if raw is None or raw.empty:
        raise DownloadFailed(f"No price history found for {ticker}.")
    cols = {"Close": "close", "Adj Close": "adj_close", "Volume": "volume"}
    out = pd.DataFrame(
        {c: (raw[f][ticker] if isinstance(raw[f], pd.DataFrame) else raw[f]) for f, c in cols.items()}
    )
    out = out.dropna(subset=["adj_close"]).reset_index().rename(columns={"Date": "date"})
    if out.empty:
        raise DownloadFailed(f"No price history found for {ticker}.")
    out.insert(1, "ticker", ticker)
    return out[["date", "ticker", "close", "adj_close", "volume"]]


def fetch_metadata(ticker: str) -> dict | None:
    """Name / sector / asset class from yfinance. None if unavailable (caller warns; nothing is invented)."""
    import yfinance as yf

    try:
        info = yf.Ticker(ticker).info or {}
    except Exception:  # noqa: BLE001 - yfinance raises many types; missing metadata is reported by the caller
        return None
    qt = str(info.get("quoteType", "")).upper()
    name = info.get("longName") or info.get("shortName")
    if not name and not qt:
        return None
    if qt == "ETF":
        cat = str(info.get("category") or "")
        is_bond = any(k in cat for k in ("Bond", "Treasury", "Government", "Credit"))
        sector = "Fixed Income" if is_bond else "Multi-Sector"
        asset_class = "bond ETF proxy" if is_bond else "equity ETF"
    else:
        sector = YF_SECTOR_TO_GICS.get(str(info.get("sector") or ""), "Unknown")
        asset_class = "equity" if qt == "EQUITY" else "Unknown"
    return {"name": name or ticker, "sector": sector, "asset_class": asset_class, "duration": None}


def append_to_cache(path: Path, new: pd.DataFrame) -> None:
    """Add one ticker's rows to the long-format cache (atomic swap). Existing rows for it are replaced."""
    long = pd.read_parquet(path)
    tickers = set(new["ticker"])
    long = pd.concat([long[~long["ticker"].isin(tickers)], new], ignore_index=True)
    tmp = path.with_suffix(".tmp.parquet")
    long.to_parquet(tmp, index=False)
    tmp.replace(path)
