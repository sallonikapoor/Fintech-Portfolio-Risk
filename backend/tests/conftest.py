"""Synthetic, deterministic price fixture (no network). Written once per session to a temp parquet."""

import json

import numpy as np
import pandas as pd
import pytest

from app import settings
from app.services import analytics as an


def make_prices(
    tickers: list[str], days: int = 320, seed: int = 7, start: str = "2025-01-02"
) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    dates = pd.bdate_range(start, periods=days)
    mkt = rng.normal(0.0004, 0.01, days)
    rows = []
    for i, t in enumerate(tickers):
        beta = 0.5 + (i % 5) * 0.2
        r = beta * mkt + rng.normal(0, 0.012, days)
        px = 50 * (1 + i / 10) * np.cumprod(1 + r)
        rows.append(
            pd.DataFrame({"date": dates, "ticker": t, "close": px, "adj_close": px, "volume": 5e6 + i * 1e5})
        )
    return pd.concat(rows, ignore_index=True)


@pytest.fixture(scope="session", autouse=True)
def price_fixture(tmp_path_factory: pytest.TempPathFactory):
    path = tmp_path_factory.mktemp("cache") / "prices.parquet"
    # Never read or write the developer's real working portfolio / extra securities / history cache.
    settings.PORTFOLIO_STORE_PATH = path.parent / "portfolio.json"
    settings.SECURITIES_EXTRA_PATH = path.parent / "securities_extra.json"
    settings.HISTORY_PATH = path.parent / "prices_history.parquet"
    make_prices(an.required_tickers()).to_parquet(path, index=False)
    path.with_suffix(".meta.json").write_text(json.dumps({"last_refresh": "2026-01-01T00:00:00+00:00"}))
    settings.PRICES_PATH = path
    an.clear_cache()
    yield path
    an.clear_cache()


@pytest.fixture(scope="session")
def snap(price_fixture) -> an.AnalyticsSnapshot:
    return an.get_snapshot()
