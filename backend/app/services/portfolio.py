"""Editable portfolio: validate, preview, save (with on-demand download for new tickers), reset, search.

Network is used in exactly one place: save() downloads history + metadata for a ticker that is not
in the price cache yet (a deliberate, logged exception to "no network in request handlers").
"""

import re
import threading
from dataclasses import dataclass, field
from typing import Any, Literal

import numpy as np
import pandas as pd

from app import settings
from app.data import market_data, portfolio_store
from app.services import analytics as an

TICKER_RE = re.compile(r"^[A-Z0-9][A-Z0-9.\-]{0,9}$")
MAX_POSITIONS = 100
MIN_COVERAGE = 0.95  # a new ticker must have prices on >= 95% of cached days (else analytics would drop it)
_save_lock = threading.Lock()


class PortfolioInvalid(Exception):
    """Validation failed. The message lists every problem; nothing was saved."""


@dataclass
class Position:
    ticker: str
    side: Literal["long", "short"]
    shares: float | None = None
    weight: float | None = None  # |weight| as a decimal of NAV


@dataclass
class Preview:
    rows: list[dict[str, Any]]
    gross: float
    net: float
    long: float
    short: float
    new_tickers: list[str]
    warnings: list[str] = field(default_factory=list)


def normalize(positions: list[Position]) -> list[Position]:
    """Upper-case tickers and check format, sizes and duplicates. Raises PortfolioInvalid."""
    errors: list[str] = []
    if not positions:
        errors.append("The portfolio must have at least one position.")
    if len(positions) > MAX_POSITIONS:
        errors.append(f"At most {MAX_POSITIONS} positions are supported.")
    seen: set[str] = set()
    out: list[Position] = []
    for i, p in enumerate(positions, start=1):
        t = p.ticker.strip().upper()
        if not TICKER_RE.match(t):
            errors.append(f"Row {i}: '{p.ticker}' is not a valid ticker symbol.")
        if (p.shares is None) == (p.weight is None):
            errors.append(f"Row {i} ({t}): give exactly one of shares or weight.")
        size = p.shares if p.shares is not None else p.weight
        if size is not None and not (np.isfinite(size) and size > 0):
            errors.append(f"Row {i} ({t}): size must be a positive number.")
        if p.weight is not None and p.weight > 2:
            errors.append(f"Row {i} ({t}): weight {p.weight:.0%} of NAV is implausible (max 200%).")
        if t in seen:
            errors.append(f"{t} appears more than once. Combine it into one position.")
        seen.add(t)
        out.append(Position(t, p.side, p.shares, p.weight))
    if errors:
        raise PortfolioInvalid("; ".join(errors))
    return out


def latest_prices(prices: market_data.PriceData) -> pd.Series:
    """Last adjusted close per ticker, forward-filled up to 3 days (the same rule the snapshot uses)."""
    return prices.adj_close.sort_index().ffill(limit=3).iloc[-1]


def preview(
    positions: list[Position], prices: market_data.PriceData, nav: float = settings.FUND_NAV
) -> Preview:
    """Convert sizes to shares/weights at the latest cached close and total them. No network, no save."""
    positions = normalize(positions)
    master = portfolio_store.securities_master()
    last = latest_prices(prices)
    rows, new = [], []
    for p in positions:
        price = float(last[p.ticker]) if p.ticker in last.index and pd.notna(last[p.ticker]) else None
        sign = -1.0 if p.side == "short" else 1.0
        if price is None:
            new.append(p.ticker)
            shares, weight = p.shares, (sign * p.weight if p.weight is not None else None)
        elif p.shares is not None:
            shares, weight = p.shares, sign * p.shares * price / nav
        else:
            shares, weight = p.weight * nav / price, sign * p.weight  # type: ignore[operator]
        meta = master.loc[p.ticker] if p.ticker in master.index else None
        rows.append(
            {
                "ticker": p.ticker,
                "side": p.side,
                "shares": shares,
                "weight": weight,
                "price": price,
                "market_value": None if weight is None else weight * nav,
                "name": None if meta is None else str(meta["name"]),
                "sector": None if meta is None else str(meta["sector"]),
                "asset_class": None if meta is None else str(meta["asset_class"]),
                "in_cache": price is not None,
            }
        )
    known = [r["weight"] for r in rows if r["weight"] is not None]
    gross = float(sum(abs(w) for w in known))
    warnings = []
    if new:
        warnings.append(
            f"Not in the price cache yet: {new}. Their history will be downloaded when you save; "
            "totals exclude any of them sized in shares."
        )
    lim = float(an.load_yaml(settings.LIMITS_PATH)["limits"]["gross_exposure_max"])
    if gross > lim:
        warnings.append(
            f"Gross exposure {gross:.0%} is above the {lim:.0%} limit (allowed, but it will breach)."
        )
    return Preview(
        rows=rows,
        gross=gross,
        net=float(sum(known)),
        long=float(sum(w for w in known if w > 0)),
        short=float(sum(w for w in known if w < 0)),
        new_tickers=new,
        warnings=warnings,
    )


def _add_new_tickers(tickers: list[str], prices: market_data.PriceData) -> list[str]:
    """Download, coverage-check, and append new tickers to the cache; record metadata. Returns warnings."""
    warnings: list[str] = []
    dates = prices.adj_close.index
    fetched: list[pd.DataFrame] = []
    metas: dict[str, dict[str, Any]] = {}
    master = portfolio_store.securities_master()
    for t in tickers:
        try:
            hist = market_data.fetch_ticker(t, settings.HISTORY_YEARS)
        except Exception as e:  # network or empty: reject the add, never invent prices
            raise PortfolioInvalid(f"Couldn't fetch prices for {t}: {e}") from e
        hist["date"] = pd.to_datetime(hist["date"])
        hist = hist[(hist["date"] >= dates[0]) & (hist["date"] <= dates[-1])]  # stay inside the cache window
        coverage = hist["date"].isin(dates).sum() / len(dates)
        if coverage < MIN_COVERAGE:
            raise PortfolioInvalid(
                f"{t} has prices on only {coverage:.0%} of the {len(dates)} cached days; "
                f"analytics need at least {MIN_COVERAGE:.0%} (about {settings.HISTORY_YEARS} years of history)."
            )
        fetched.append(hist)
        if t not in master.index:
            meta = market_data.fetch_metadata(t)
            if meta is None:
                meta = {"name": t, "sector": "Unknown", "asset_class": "Unknown", "duration": None}
                warnings.append(f"No metadata found for {t}: sector and asset class set to Unknown.")
            elif meta["sector"] == "Unknown":
                warnings.append(f"{t}: sector not available from Yahoo, set to Unknown.")
            metas[t] = meta
    for hist in fetched:
        market_data.append_to_cache(settings.PRICES_PATH, hist)
    for t, meta in metas.items():
        portfolio_store.save_extra(t, meta)
    if fetched:
        warnings.append(
            f"Downloaded history for {tickers}. Run `make data-history` to include them in historical stress replays."
        )
    return warnings


def save(positions: list[Position], nav: float = settings.FUND_NAV) -> tuple[str, Preview, list[str]]:
    """Validate, fetch any new tickers, convert to shares, test-build analytics, then persist."""
    with _save_lock:
        prices = market_data.load_prices(settings.PRICES_PATH)
        pv = preview(positions, prices, nav)
        added: list[str] = []
        if pv.new_tickers:
            added = _add_new_tickers(pv.new_tickers, prices)
            prices = market_data.load_prices(settings.PRICES_PATH)
            pv = preview(positions, prices, nav)  # now every ticker has a price
        warnings = pv.warnings + added
        master = portfolio_store.securities_master()
        stored = [
            {
                "ticker": r["ticker"],
                "side": r["side"],
                "shares": float(r["shares"]),
                "name": str(master.loc[r["ticker"], "name"]),
                "sector": str(master.loc[r["ticker"], "sector"]),
                "asset_class": str(master.loc[r["ticker"], "asset_class"]),
            }
            for r in pv.rows
        ]
        # Prove the analytics can run on this portfolio before saving it.
        try:
            snap = an.build_snapshot(
                prices,
                portfolio_store.working_fund({"positions": stored}),
                an.load_yaml(settings.LIMITS_PATH),
                an.load_yaml(settings.FACTORS_PATH),
                nav,
            )
        except an.DataUnavailable as e:
            raise PortfolioInvalid(f"Analytics can't run on this portfolio: {e}") from e
        version = portfolio_store.save_working(stored, nav)
        an.clear_cache()
        return version, pv, warnings + snap.warnings


def reset() -> None:
    with _save_lock:
        portfolio_store.reset()
        an.clear_cache()


def search(q: str, limit: int = 20) -> pd.DataFrame:
    """Search known securities (seed master + UI-added) by ticker prefix or name substring. No network."""
    master = portfolio_store.securities_master().reset_index()
    try:
        cached = set(market_data.load_prices(settings.PRICES_PATH).adj_close.columns)
    except FileNotFoundError:
        cached = set()
    held = set(an.current_fund().index)
    q = q.strip().upper()
    if q:
        hit = master["ticker"].str.upper().str.startswith(q) | master["name"].str.upper().str.contains(
            q, regex=False
        )
        master = master[hit]
    master = master.assign(
        in_cache=master["ticker"].isin(cached),
        in_portfolio=master["ticker"].isin(held),
        exact=master["ticker"].str.upper() == q,
    ).sort_values(["exact", "ticker"], ascending=[False, True])
    return master.head(limit)
