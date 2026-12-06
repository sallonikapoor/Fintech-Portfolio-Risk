"""Feature A: editable portfolio (validate, preview, save, reset, search). No network: downloads are faked."""

import shutil

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app import settings
from app.data import market_data, portfolio_store
from app.main import app
from app.services import analytics as an
from app.services import portfolio as pf
from tests.conftest import make_prices

client = TestClient(app)
NAV = settings.FUND_NAV


@pytest.fixture(autouse=True)
def clean_store(price_fixture, tmp_path):
    """Each test starts on the seed with its own copy of the price cache; nothing leaks between tests."""
    original = settings.PRICES_PATH
    copy = tmp_path / "prices.parquet"
    shutil.copy(original, copy)
    shutil.copy(original.with_suffix(".meta.json"), copy.with_suffix(".meta.json"))
    settings.PRICES_PATH = copy
    portfolio_store.reset()
    settings.SECURITIES_EXTRA_PATH.unlink(missing_ok=True)
    an.clear_cache()
    yield
    portfolio_store.reset()
    settings.SECURITIES_EXTRA_PATH.unlink(missing_ok=True)
    settings.PRICES_PATH = original
    an.clear_cache()


def put(positions: list[dict]):
    return client.put("/api/portfolio/holdings", json={"positions": positions})


def last_price(ticker: str) -> float:
    return float(pf.latest_prices(market_data.load_prices(settings.PRICES_PATH))[ticker])


# --- validation ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "positions, needle",
    [
        ([], "at least one position"),
        ([{"ticker": "aa pl", "side": "long", "weight": 0.1}], "not a valid ticker"),
        ([{"ticker": "AAPL", "side": "long", "weight": 0}], "positive"),
        ([{"ticker": "AAPL", "side": "long", "shares": -5}], "positive"),
        ([{"ticker": "AAPL", "side": "long"}], "exactly one of shares or weight"),
        ([{"ticker": "AAPL", "side": "long", "shares": 1, "weight": 0.1}], "exactly one of shares or weight"),
        ([{"ticker": "AAPL", "side": "long", "weight": 3}], "implausible"),
        (
            [
                {"ticker": "AAPL", "side": "long", "weight": 0.1},
                {"ticker": "aapl", "side": "short", "weight": 0.1},
            ],
            "more than once",
        ),
    ],
)
def test_invalid_portfolios_are_422_and_save_nothing(positions, needle):
    for path, call in (("preview", client.post), ("holdings", client.put)):
        r = call(f"/api/portfolio/{path}", json={"positions": positions})
        assert r.status_code == 422, r.text
        if positions:  # an empty list is valid JSON for the schema; the message comes from our validator
            assert needle in r.json()["detail"]
    assert not portfolio_store.is_custom()


def test_bad_side_rejected_by_schema():
    assert put([{"ticker": "AAPL", "side": "sideways", "weight": 0.1}]).status_code == 422


# --- preview / sizing ---------------------------------------------------------------------------


def test_weight_converts_to_shares_and_back():
    p = last_price("AAPL")
    r = client.post(
        "/api/portfolio/preview",
        json={
            "positions": [
                {"ticker": "AAPL", "side": "long", "weight": 0.10},
                {"ticker": "MSFT", "side": "short", "shares": 1000},
            ]
        },
    )
    assert r.status_code == 200, r.text
    j = r.json()
    aapl, msft = j["positions"]
    assert aapl["shares"] == pytest.approx(0.10 * NAV / p)
    assert aapl["weight"] == pytest.approx(0.10) and aapl["market_value"] == pytest.approx(0.10 * NAV)
    assert msft["weight"] == pytest.approx(-1000 * last_price("MSFT") / NAV)
    assert j["gross_exposure"] == pytest.approx(abs(aapl["weight"]) + abs(msft["weight"]))
    assert j["net_exposure"] == pytest.approx(aapl["weight"] + msft["weight"])
    assert j["long_exposure"] + j["short_exposure"] == pytest.approx(j["net_exposure"])
    assert not portfolio_store.is_custom()  # preview never saves


def test_gross_above_limit_warns_but_saves():
    r = put(
        [
            {"ticker": "AAPL", "side": "long", "weight": 1.2},
            {"ticker": "MSFT", "side": "short", "weight": 1.0},
        ]
    )
    assert r.status_code == 200, r.text
    assert any("above the" in w and "limit" in w for w in r.json()["warnings"])


# --- save / invalidation / reset ----------------------------------------------------------------


def test_save_invalidates_snapshot_and_changes_version():
    before = client.get("/api/health").json()
    assert before["holdings_version"] == "default" and before["custom_portfolio"] is False
    seed_summary = client.get("/api/portfolio/summary").json()
    assert seed_summary["holdings_count"] == 25

    r = put(
        [{"ticker": "AAPL", "side": "long", "weight": 0.5}, {"ticker": "XOM", "side": "short", "weight": 0.2}]
    )
    assert r.status_code == 200, r.text
    saved = r.json()
    assert saved["custom_portfolio"] is True and saved["holdings_version"] != "default"

    health = client.get("/api/health").json()
    assert health["holdings_version"] == saved["holdings_version"] and health["custom_portfolio"] is True
    s = client.get("/api/portfolio/summary").json()
    assert s["holdings_count"] == 2
    assert s["gross_exposure"] == pytest.approx(0.7) and s["net_exposure"] == pytest.approx(0.3)
    tickers = {h["ticker"] for h in client.get("/api/portfolio/holdings").json()["holdings"]}
    assert tickers == {"AAPL", "XOM"}

    # Saving a different book gives a different version.
    r2 = put([{"ticker": "AAPL", "side": "long", "weight": 0.4}])
    assert r2.json()["holdings_version"] != saved["holdings_version"]


def test_shares_are_stored_as_source_of_truth():
    put([{"ticker": "AAPL", "side": "long", "shares": 12345}])
    doc = portfolio_store.load_working()
    assert doc is not None and doc["positions"][0]["shares"] == 12345
    h = client.get("/api/portfolio/holdings").json()["holdings"][0]
    assert h["weight"] == pytest.approx(12345 * last_price("AAPL") / NAV)


def test_reset_restores_seed_exactly():
    seed = {
        p: client.get(p).json() for p in ("/api/portfolio/summary", "/api/portfolio/holdings", "/api/limits")
    }
    put([{"ticker": "AAPL", "side": "long", "weight": 0.3}])
    assert client.get("/api/portfolio/summary").json()["holdings_count"] == 1
    r = client.post("/api/portfolio/reset")
    assert r.status_code == 200 and r.json() == {"holdings_version": "default", "custom_portfolio": False}
    for path, before in seed.items():
        assert client.get(path).json() == before, path


def test_single_position_portfolio_runs_every_endpoint():
    assert put([{"ticker": "SPY", "side": "short", "weight": 0.25}]).status_code == 200
    for path in (
        "/api/portfolio/summary",
        "/api/portfolio/holdings",
        "/api/portfolio/performance",
        "/api/exposures",
        "/api/risk/contributions",
        "/api/risk/factors",
        "/api/limits",
        "/api/exposures/concentration",
        "/api/risk/volatility",
        "/api/pnl/contributions",
    ):
        assert client.get(path).status_code == 200, path
    rows = client.get("/api/risk/contributions?group_by=position").json()["rows"]
    assert sum(r["pctr"] for r in rows) == pytest.approx(1.0, abs=1e-8)


# --- new tickers (network faked) ----------------------------------------------------------------


def _fake_history(ticker: str, dates: pd.DatetimeIndex) -> pd.DataFrame:
    df = make_prices([ticker], days=len(dates), seed=99)
    df["date"] = dates
    return df


def test_new_ticker_is_downloaded_appended_and_searchable(monkeypatch):
    before = market_data.load_prices(settings.PRICES_PATH)
    dates = before.adj_close.index
    monkeypatch.setattr(market_data, "fetch_ticker", lambda t, years: _fake_history(t, dates))
    monkeypatch.setattr(market_data, "fetch_metadata", lambda t: None)

    r = put(
        [
            {"ticker": "AAPL", "side": "long", "weight": 0.2},
            {"ticker": "zzzt", "side": "long", "weight": 0.05},
        ]
    )
    assert r.status_code == 200, r.text
    j = r.json()
    assert any("No metadata found for ZZZT" in w for w in j["warnings"])
    after = market_data.load_prices(settings.PRICES_PATH)
    assert "ZZZT" in after.adj_close.columns
    pd.testing.assert_frame_equal(
        after.adj_close[before.adj_close.columns], before.adj_close
    )  # others untouched
    h = {x["ticker"]: x for x in client.get("/api/portfolio/holdings").json()["holdings"]}
    assert h["ZZZT"]["sector"] == "Unknown" and h["ZZZT"]["weight"] == pytest.approx(0.05)
    hits = client.get("/api/securities/search?q=ZZZ").json()["results"]
    assert hits[0]["ticker"] == "ZZZT" and hits[0]["in_cache"] and hits[0]["in_portfolio"]


def test_failed_download_rejects_the_save(monkeypatch):
    def boom(t, years):
        raise market_data.DownloadFailed("no data")

    monkeypatch.setattr(market_data, "fetch_ticker", boom)
    r = put([{"ticker": "NOPE", "side": "long", "weight": 0.1}])
    assert r.status_code == 422 and "Couldn't fetch prices for NOPE" in r.json()["detail"]
    assert not portfolio_store.is_custom()
    assert "NOPE" not in market_data.load_prices(settings.PRICES_PATH).adj_close.columns


def test_short_history_rejects_the_save(monkeypatch):
    dates = market_data.load_prices(settings.PRICES_PATH).adj_close.index
    monkeypatch.setattr(market_data, "fetch_ticker", lambda t, years: _fake_history(t, dates[-50:]))
    r = put([{"ticker": "IPOX", "side": "long", "weight": 0.1}])
    assert r.status_code == 422 and "cached days" in r.json()["detail"]
    assert not portfolio_store.is_custom()


# --- search -------------------------------------------------------------------------------------


def test_search_by_prefix_and_name():
    hits = client.get("/api/securities/search?q=aap").json()["results"]
    assert hits[0]["ticker"] == "AAPL" and hits[0]["in_portfolio"] is True
    by_name = {h["ticker"] for h in client.get("/api/securities/search?q=microsoft").json()["results"]}
    assert "MSFT" in by_name
    assert client.get("/api/securities/search?q=qqqqqq").json()["results"] == []


def test_save_during_snapshot_build_is_not_cached_under_the_old_version(monkeypatch):
    """Regression: a PUT landing while a GET builds the snapshot must not poison the 'default' cache entry."""
    real_load = an.load_prices

    def load_then_concurrent_save(path):
        if not portfolio_store.is_custom():
            portfolio_store.save_working(
                [
                    {
                        "ticker": "AAPL",
                        "side": "long",
                        "shares": 1000.0,
                        "name": "Apple",
                        "sector": "IT",
                        "asset_class": "equity",
                    }
                ],
                NAV,
            )
        return real_load(path)

    an.clear_cache()
    monkeypatch.setattr(an, "load_prices", load_then_concurrent_save)
    assert (
        len(an.get_snapshot().holdings) == 25
    )  # built from the seed it read, not the file written mid-build
    monkeypatch.setattr(an, "load_prices", real_load)
    assert len(an.get_snapshot().holdings) == 1  # new version -> rebuilt
    portfolio_store.reset()
    assert len(an.get_snapshot().holdings) == 25  # 'default' entry was never poisoned


def test_editing_the_portfolio_changes_stress_results():
    seed = client.post("/api/stress/run", json={"scenario_id": "equity_crash"}).json()["total_pnl_usd"]
    assert put([{"ticker": "SPY", "side": "short", "weight": 0.5}]).status_code == 200
    j = client.post("/api/stress/run", json={"scenario_id": "equity_crash"}).json()
    assert j["total_pnl_usd"] != seed and j["total_pnl_usd"] > 0  # a pure SPY short gains in a crash
    assert [p["ticker"] for p in j["positions"]] == ["SPY"]
