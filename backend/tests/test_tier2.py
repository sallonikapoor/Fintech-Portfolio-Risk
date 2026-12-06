"""Tier 2 endpoints and the refresh path. No network: yfinance is monkeypatched."""

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app import settings
from app.data import market_data
from app.main import app
from app.risk import metrics as mt
from app.services import analytics as an

from .conftest import make_prices

client = TestClient(app)


def get(path: str) -> dict:
    r = client.get(path)
    assert r.status_code == 200, r.text
    return r.json()


def test_concentration():
    j = get("/api/exposures/concentration")
    assert len(j["top"]) == 10 and j["top"][0]["ticker"] == "SPY"
    assert 1 / len(j["liquidity"]) <= j["hhi"] <= 1
    assert j["effective_n"] == pytest.approx(1 / j["hhi"])
    assert j["top10_share"] == pytest.approx(sum(t["share_of_gross"] for t in j["top"]))
    assert len(j["liquidity"]) == 25 and all(r["days_to_liquidate"] is not None for r in j["liquidity"])


def test_volatility():
    j = get("/api/risk/volatility")
    assert len(j["holdings"]) == 25 and j["ewma_lambda"] == 0.94
    assert all(h["vol_ewma"] > 0 for h in j["holdings"])
    assert j["portfolio_rolling"][-1]["vol_63d"] > 0


def test_ewma_vol_matches_ewma_cov_diagonal():
    from app.risk.covariance import ewma_cov

    R = pd.DataFrame(np.random.default_rng(1).normal(0, 0.01, (252, 4)))
    expected = np.sqrt(np.diag(ewma_cov(R.to_numpy(), 0.94)) * 252)
    assert np.allclose(mt.ewma_vol(R, 0.94).to_numpy(), expected, rtol=1e-12)


@pytest.mark.parametrize("window", an.PNL_WINDOWS)
@pytest.mark.parametrize("group_by", ["position", "sector", "asset_class"])
def test_pnl_sums_to_nav_change(window, group_by):
    j = get(f"/api/pnl/contributions?window={window}&group_by={group_by}")
    assert sum(r["pnl_usd"] for r in j["rows"]) == pytest.approx(
        j["nav_end"] - j["nav_start"], rel=1e-9, abs=1e-3
    )
    assert j["total_pnl_usd"] == pytest.approx(j["nav_end"] - j["nav_start"])
    assert sum(r["pnl_pct_nav"] for r in j["rows"]) == pytest.approx(j["total_pnl_pct_nav"], abs=1e-12)
    assert sum(r["pctr"] for r in j["rows"]) == pytest.approx(1, abs=1e-8)
    assert j["nav_end"] == pytest.approx(500_000_000)


def test_pnl_flag_rule():
    j = get("/api/pnl/contributions?window=1Y")
    for r in j["rows"]:
        assert r["risk_without_reward"] == (r["pctr"] > j["high_pctr_flag"] and r["pnl_pct_nav"] < 0)


def _fake_yf(monkeypatch, frame: pd.DataFrame | None):
    import yfinance

    def fake(tickers, **kw):
        if frame is None:
            return pd.DataFrame()
        long = frame[frame["ticker"].isin(tickers)]
        wide = {
            f: long.pivot(index="date", columns="ticker", values=c)
            for f, c in (("Close", "close"), ("Adj Close", "adj_close"), ("Volume", "volume"))
        }
        return pd.concat(wide, axis=1)

    monkeypatch.setattr(yfinance, "download", fake)


def test_refresh_ok(monkeypatch):
    _fake_yf(monkeypatch, make_prices(an.required_tickers()))
    r = client.post("/api/data/refresh")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "ok" and r.json()["tickers"] > 25


def test_refresh_failure_keeps_cache(monkeypatch):
    before = settings.PRICES_PATH.read_bytes()
    _fake_yf(monkeypatch, None)
    r = client.post("/api/data/refresh")
    assert r.status_code == 502 and "cache left unchanged" in r.json()["detail"]
    assert settings.PRICES_PATH.read_bytes() == before
    assert get("/api/health")["status"] == "ok"


def test_refresh_partial_download_keeps_cache(monkeypatch):
    before = settings.PRICES_PATH.read_bytes()
    prices = make_prices(an.required_tickers())
    _fake_yf(monkeypatch, prices[prices["ticker"] != "AAPL"])
    r = client.post("/api/data/refresh")
    assert r.status_code == 502 and "AAPL" in r.json()["detail"]
    assert settings.PRICES_PATH.read_bytes() == before


def test_download_never_writes_empty(tmp_path, monkeypatch):
    _fake_yf(monkeypatch, None)
    with pytest.raises(market_data.DownloadFailed):
        market_data.download(["SPY"], 2, tmp_path / "p.parquet")
    assert not (tmp_path / "p.parquet").exists()
